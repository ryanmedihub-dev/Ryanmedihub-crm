import Employee from "@/models/Employee";
import Patient from "@/models/Patient";
import Interviewer from "@/models/Interviewer";
import { withDB } from "@/lib/withDB";
import { canonicalEmployeeRole, employeeRoleBucket } from "@/constants/employeeRoles";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/apiGuard";
import { cacheKey, cached } from "@/lib/cache";

const ALLOWED_ROLES = ["super-admin", "admin", "hr", "hr-admin", "owner"];

const handler = async (req) => {
  const { session, error: authError } = await requireSession(ALLOWED_ROLES);
  if (authError) return authError;

  try {
    const { searchParams } = new URL(req.url);
    const dateFrom  = searchParams.get("dateFrom");
    const dateTo    = searchParams.get("dateTo");
    const technique = searchParams.get("technique");

    const patientMatch = {};
    if (dateFrom || dateTo) {
      patientMatch["personal.visitDate"] = {};
      if (dateFrom) patientMatch["personal.visitDate"].$gte = new Date(dateFrom);
      if (dateTo) {
        const to = new Date(dateTo);
        to.setHours(23, 59, 59, 999);
        patientMatch["personal.visitDate"].$lte = to;
      }
    }
    if (technique) {
      patientMatch.$or = [
        { "surgery.technique": technique },
        { "counselling.techniqueSuggested": technique },
      ];
    }

    const meta = {};
    const key = cacheKey("patients", { route: "employees-get-patients", dateFrom, dateTo, technique }, session);
    const employeesByRole = await cached(key, 120, () => computeEmployeesByRole(patientMatch), meta);
    const res = NextResponse.json(employeesByRole);
    res.headers.set("X-Cache", meta.status);
    return res;
  } catch (error) {
    console.error("Error fetching employees:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch employees" },
      { status: 500 }
    );
  }
};

async function computeEmployeesByRole(patientMatch) {
    // Only the three figures the table sums, joined here: populating each employee's patients
    // took ~1.5s over 12k patients.
    const [data, figures] = await Promise.all([
      Employee.find({ mergedInto: null }).select("name role isactive employeeId patient").sort({ name: 1 }).lean(),
      Patient.aggregate([
        { $match: patientMatch },
        { $project: { a: "$payments.amountReceived", r: "$counselling.readyForSurgery", g: "$surgery.graftsImplanted" } },
      ]),
    ]);
    const figuresById = new Map(figures.map((p) => [String(p._id), p]));

    const hrEmployeeIds = data
      .filter((e) => canonicalEmployeeRole(e.role) === "Hr")
      .map((e) => e._id);

    const interviewerCounts = hrEmployeeIds.length
      ? await Interviewer.aggregate([
          { $match: { assignedHr: { $in: hrEmployeeIds } } },
          { $group: { _id: { hr: "$assignedHr", status: "$status" }, count: { $sum: 1 } } },
        ])
      : [];

    const hrStatsById = {};
    for (const id of hrEmployeeIds) hrStatsById[id.toString()] = { total: 0, selected: 0, rejected: 0, scheduled: 0, onHold: 0 };
    for (const row of interviewerCounts) {
      const stats = hrStatsById[row._id.hr.toString()];
      if (!stats) continue;
      stats.total += row.count;
      if (row._id.status === "Selected") stats.selected += row.count;
      else if (row._id.status === "Rejected") stats.rejected += row.count;
      else if (row._id.status === "Interview Scheduled") stats.scheduled += row.count;
      else if (row._id.status === "On Hold") stats.onHold += row.count;
    }

    const employeesByRole = {};

    for (const employee of data) {
      
      
      const role = employeeRoleBucket(employee.role);
      if (!employeesByRole[role]) employeesByRole[role] = [];

      const normalizedRole = role.toLowerCase();

      if (normalizedRole === "hr") {
        const stats = hrStatsById[employee._id.toString()] || { total: 0, selected: 0, rejected: 0, scheduled: 0, onHold: 0 };
        const selectionRate = stats.total > 0
          ? parseFloat(((stats.selected / stats.total) * 100).toFixed(1))
          : 0;

        employeesByRole[role].push({
          _id: employee._id,
          employeeId: employee.employeeId || "",
          name: employee.name,
          isactive: employee.isactive,
          totalCandidates: stats.total,
          selected: stats.selected,
          rejected: stats.rejected,
          scheduled: stats.scheduled,
          onHold: stats.onHold,
          selectionRate,
        });
      } else {
        const patients = (employee.patient || []).map((id) => figuresById.get(String(id))).filter(Boolean);

        const patientCount = patients.length;
        const amountReceived = patients.reduce(
          (total, patient) => total + (parseInt(patient.a) || 0),
          0
        );

        if (normalizedRole === "agent" || normalizedRole === "counsellor") {
          const readyForSurgery = patients.filter(
            (p) => p.r === true
          ).length;
          employeesByRole[role].push({
            _id: employee._id,
            employeeId: employee.employeeId || "",
            isactive: employee.isactive,
            name: employee.name,
            totalPatient: patientCount,
            readyForSurgery,
            amountReceived,
          });
        } else {
          const graftsImplanted = patients.reduce(
            (total, patient) => total + (parseInt(patient.g) || 0),
            0
          );
          employeesByRole[role].push({
            _id: employee._id,
            employeeId: employee.employeeId || "",
            isactive: employee.isactive,
            name: employee.name,
            totalPatient: patientCount,
            graftsImplanted,
            amountReceived,
          });
        }
      }
    }

    return employeesByRole;
}

export const GET = withDB(handler);
