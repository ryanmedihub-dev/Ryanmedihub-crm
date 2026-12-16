// Collab clinic balances and case rows, moved from /api/collab-settlement/{balances,cases} (owner part 08)
// with no output change. Collab clinics are all Ryan's books: callers pass the clinic match already
// narrowed by mergeBranchFilter.
// entity: exempt — the clinic filter comes in from the caller, which applies mergeBranchFilter.
import CollabCase from "@/models/CollabCase";
import Payable from "@/models/Payable";
import Receivable from "@/models/Receivable";
import { buildPayableAggregationStages } from "@/lib/payableAggregation";
import { buildReceivableAggregationStages } from "@/lib/receivableAggregation";
import { COLLAB_BRANCHES } from "@/lib/branches";

// [PAYSYNC-ADJ] — collab sheet sync ka "adjustment" payable/receivable (jab sheet
// ka amount case ke main payable/receivable se zyada tha). Remarks mein case id hai.
const ADJ_REMARK = /^\[PAYSYNC-ADJ\] case ([a-f0-9]{24})/;

async function attachSettlementValues(rows, txCollection) {
  const payableIds = rows.map((r) => r.clinicSharePayable).filter(Boolean);
  const receivableIds = rows.map((r) => r.clinicShareReceivable).filter(Boolean);

  const [payables, receivables, adjPayables, adjReceivables] = await Promise.all([
    payableIds.length
      ? Payable.aggregate([
          { $match: { _id: { $in: payableIds } } },
          ...buildPayableAggregationStages(txCollection),
          { $project: { pending: 1, totalAmount: 1, paid: 1, status: 1, isCancelled: 1 } },
        ])
      : [],
    receivableIds.length
      ? Receivable.aggregate([
          { $match: { _id: { $in: receivableIds } } },
          ...buildReceivableAggregationStages(txCollection),
          { $project: { pending: 1, totalAmount: 1, received: 1, status: 1, isCancelled: 1 } },
        ])
      : [],
    Payable.aggregate([
      { $match: { isCancelled: { $ne: true }, remarks: { $regex: "^\\[PAYSYNC-ADJ\\] case " } } },
      ...buildPayableAggregationStages(txCollection),
      { $project: { pending: 1, totalAmount: 1, remarks: 1 } },
    ]),
    Receivable.aggregate([
      { $match: { isCancelled: { $ne: true }, remarks: { $regex: "^\\[PAYSYNC-ADJ\\] case " } } },
      ...buildReceivableAggregationStages(txCollection),
      { $project: { pending: 1, totalAmount: 1, remarks: 1 } },
    ]),
  ]);

  // Cancelled payable/receivable ka koi bakaya nahi hota — use standing mein mat gino
  const live = (doc) => (doc && doc.isCancelled !== true ? doc : null);
  const payableBy = new Map(payables.map((p) => [String(p._id), p]));
  const receivableBy = new Map(receivables.map((r) => [String(r._id), r]));

  const adjByCase = (list) => {
    const map = new Map();
    for (const d of list) {
      const m = String(d.remarks || "").match(ADJ_REMARK);
      if (!m) continue;
      const cur = map.get(m[1]) || { pending: 0, totalAmount: 0 };
      cur.pending += d.pending || 0;
      cur.totalAmount += d.totalAmount || 0;
      map.set(m[1], cur);
    }
    return map;
  };
  const adjPayBy = adjByCase(adjPayables);
  const adjRecBy = adjByCase(adjReceivables);

  for (const row of rows) {
    const p = live(row.clinicSharePayable ? payableBy.get(String(row.clinicSharePayable)) : null);
    const r = live(row.clinicShareReceivable ? receivableBy.get(String(row.clinicShareReceivable)) : null);
    const ap = adjPayBy.get(String(row._id));
    const ar = adjRecBy.get(String(row._id));

    row.payableValue = p || ap ? (p?.pending || 0) + (ap?.pending || 0) : null;
    row.payableTotal = p || ap ? (p?.totalAmount || 0) + (ap?.totalAmount || 0) : null;
    row.payableStatus = p ? p.status : ap ? (ap.pending > 0 ? "Pending" : "Paid") : null;
    row.receivableValue = r || ar ? (r?.pending || 0) + (ar?.pending || 0) : null;
    row.receivableTotal = r || ar ? (r?.totalAmount || 0) + (ar?.totalAmount || 0) : null;
    row.receivableStatus = r ? r.status : ar ? (ar.pending > 0 ? "Pending" : "Received") : null;
  }
}

export async function computeBalances(clinicMatch, txCollection) {
    const [receivableRows, payableRows, caseRows] = await Promise.all([
      Receivable.aggregate([
        {
          $match: {
            "payer.kind": "COLLAB_CLINIC",
            "payer.label": clinicMatch,
            branch: { $in: COLLAB_BRANCHES },
            isCancelled: { $ne: true },
          },
        },
        ...buildReceivableAggregationStages(txCollection),
        {
          $group: {
            _id: "$payer.label",
            totalReceivable: { $sum: "$totalAmount" },
            outstandingReceivable: { $sum: "$pending" },
            receivableCount: { $sum: 1 },
          },
        },
      ]),
      Payable.aggregate([
        {
          $match: {
            "payee.kind": "COLLAB_CLINIC",
            "payee.label": clinicMatch,
            branch: { $in: COLLAB_BRANCHES },
            isCancelled: { $ne: true },
          },
        },
        ...buildPayableAggregationStages(txCollection),
        {
          $group: {
            _id: "$payee.label",
            totalPayable: { $sum: "$totalAmount" },
            outstandingPayable: { $sum: "$pending" },
            payableCount: { $sum: 1 },
          },
        },
      ]),
      CollabCase.aggregate([
        { $match: { clinic: clinicMatch, status: { $ne: "CANCELLED" } } },
        {
          $group: {
            _id: "$clinic",
            openCaseCount: { $sum: { $cond: [{ $eq: ["$status", "OPEN"] }, 1, 0] } },
            caseCount: { $sum: 1 },
          },
        },
      ]),
    ]);

    const leaked = [...receivableRows, ...payableRows, ...caseRows].filter(
      (r) => !COLLAB_BRANCHES.includes(r._id),
    );
    if (leaked.length > 0) {
      console.error("Collab balance query returned non-collab-branch rows:", leaked);
    }

    const receivableBy = new Map(receivableRows.map((r) => [r._id, r]));
    const payableBy = new Map(payableRows.map((r) => [r._id, r]));
    const caseBy = new Map(caseRows.map((r) => [r._id, r]));

    const clinicsInvolved = new Set([
      ...receivableRows.map((r) => r._id),
      ...payableRows.map((r) => r._id),
      ...caseRows.map((r) => r._id),
    ]);

    const balances = [...clinicsInvolved]
      .filter((clinic) => COLLAB_BRANCHES.includes(clinic))
      .map((clinic) => {
        const r = receivableBy.get(clinic);
        const p = payableBy.get(clinic);
        const c = caseBy.get(clinic);
        const outstandingReceivable = r?.outstandingReceivable || 0;
        const outstandingPayable = p?.outstandingPayable || 0;
        return {
          clinic,
          outstandingReceivable,
          outstandingPayable,
          totalReceivable: r?.totalReceivable || 0,
          totalPayable: p?.totalPayable || 0,
          receivableCount: r?.receivableCount || 0,
          payableCount: p?.payableCount || 0,
          netPosition: outstandingReceivable - outstandingPayable,
          openCaseCount: c?.openCaseCount || 0,
          caseCount: c?.caseCount || 0,
        };
      });

    balances.sort((a, b) => a.clinic.localeCompare(b.clinic));

    const totals = balances.reduce(
      (acc, b) => {
        acc.totalReceivable += b.outstandingReceivable;
        acc.totalPayable += b.outstandingPayable;
        return acc;
      },
      { totalReceivable: 0, totalPayable: 0 },
    );

    return { balances, totals };
}

export async function computeCases({ match, search, page, limit, txCollection, patientCollection }) {
    const basePipeline = [
      { $match: match },
      {
        $lookup: {
          from: txCollection,
          let: { caseId: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$collabRef.caseId", "$$caseId"] },
                    { $eq: ["$costType", "Revenue"] },
                    { $not: [{ $in: ["$approvalStatus", ["PENDING", "REJECTED"]] }] },
                    { $eq: [{ $ifNull: ["$receivableId", null] }, null] },
                  ],
                },
              },
            },
            {
              $group: {
                _id: null,
                ourReceived: {
                  $sum: { $cond: [{ $ne: ["$method", "paid_to_external"] }, "$amount", 0] },
                },
                clinicReceived: {
                  $sum: { $cond: [{ $eq: ["$method", "paid_to_external"] }, "$amount", 0] },
                },
                totalDiscount: { $sum: { $ifNull: ["$discount", 0] } },
              },
            },
          ],
          as: "revenueAgg",
        },
      },
      {
        $lookup: {
          from: patientCollection,
          localField: "patient",
          foreignField: "_id",
          as: "patientDoc",
        },
      },
      {
        $addFields: {
          collectedByUs: { $ifNull: [{ $arrayElemAt: ["$revenueAgg.ourReceived", 0] }, 0] },
          collectedByClinic: { $ifNull: [{ $arrayElemAt: ["$revenueAgg.clinicReceived", 0] }, 0] },
          totalDiscount: { $ifNull: [{ $arrayElemAt: ["$revenueAgg.totalDiscount", 0] }, 0] },
          patientInfo: { $arrayElemAt: ["$patientDoc", 0] },
        },
      },
      {
        $addFields: {
          
          caseOutstanding: {
            $subtract: [
              "$packageAmount",
              { $add: ["$collectedByUs", "$collectedByClinic", "$totalDiscount"] },
            ],
          },
          caseNet: { $subtract: ["$collectedByClinic", "$clinicShare"] },
          patientName: "$patientInfo.personal.name",
          patientPhone: "$patientInfo.personal.phone",
          paidToClinic: "$collectedByClinic",
          
          
          patientPackage: { $ifNull: ["$patientInfo.payments.totalAmount", 0] },
          patientOutstanding: { $ifNull: ["$patientInfo.payments.pendingAmount", 0] },
          patientReceived: { $ifNull: ["$patientInfo.payments.amountReceived", 0] },
          patientDiscount: { $ifNull: ["$patientInfo.payments.discount", 0] },
        },
      },
      { $project: { revenueAgg: 0, patientDoc: 0, patientInfo: 0 } },
    ];

    if (search) {
      const searchRegex = { $regex: search, $options: "i" };
      basePipeline.push({
        $match: {
          $or: [
            { patientName: searchRegex },
            { patientPhone: searchRegex },
            { remarks: searchRegex },
          ],
        },
      });
    }

    basePipeline.push({ $sort: { createdAt: -1 } });

    const [rows, totalAgg] = await Promise.all([
      CollabCase.aggregate([...basePipeline, { $skip: (page - 1) * limit }, { $limit: limit }]),
      CollabCase.aggregate([...basePipeline, { $count: "total" }]),
    ]);

    const leaked = rows.filter((r) => !COLLAB_BRANCHES.includes(r.clinic));
    if (leaked.length > 0) {
      console.error("Collab case query returned non-collab-branch rows:", leaked.map((r) => r._id));
    }

    
    
    
    await attachSettlementValues(rows, txCollection);

    
    
    const seenPatients = new Set();
    for (const r of rows) {
      const pid = String(r.patient || "");
      r.patientFigureRepeated = pid ? seenPatients.has(pid) : false;
      if (pid) seenPatients.add(pid);
    }

    return { rows, total: totalAgg[0]?.total || 0 };
}
