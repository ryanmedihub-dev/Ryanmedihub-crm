import { NextResponse } from "next/server";
import { writeDenied } from "@/lib/entityContext";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import connectDB from "@/lib/db";
import Patient from "@/models/Patient";
import { createCollabCaseAtomic } from "@/lib/collabDerivation";
import { deriveCaseSplit } from "@/lib/collabFormula";
import { COLLAB_BRANCHES } from "@/lib/branches";
import { cacheInvalidate } from "@/lib/cache";

const ALLOWED_ROLES = ["collab", "admin", "super-admin"];

export async function POST(req) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!ALLOWED_ROLES.includes(session.user.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    // Collab cities are all Ryan Medihub books — La Dolce accounts can't write here.
    const entityError = writeDenied(session, COLLAB_BRANCHES[0]);
    if (entityError) return NextResponse.json({ error: entityError }, { status: 403 });

    await connectDB();

    const {
      patient,
      clinic,
      clinicShare,
      discount,
      ourReceived,
      clinicReceived,
      procedure,
      method,
      paymentId,
      receiptMode,
      furtherMode,
      date,
      remarks,
    } = await req.json();

    if (!patient || !clinic || !procedure) {
      return NextResponse.json(
        { error: "Patient, clinic and procedure are required" },
        { status: 400 },
      );
    }

    if (!COLLAB_BRANCHES.includes(clinic)) {
      return NextResponse.json(
        { error: "Invalid clinic — collab cases can only be created for partner clinics" },
        { status: 400 },
      );
    }

    const patientDoc = await Patient.findById(patient)
      .select("personal.name payments.totalAmount")
      .lean();
    if (!patientDoc) {
      return NextResponse.json({ error: "Patient not found" }, { status: 404 });
    }

    const grossPackage = patientDoc.payments?.totalAmount || 0;
    if (grossPackage <= 0) {
      return NextResponse.json(
        {
          error:
            "This patient has no final package set. Set the patient's package (counselling → final package) before creating a collab case.",
        },
        { status: 400 },
      );
    }

    const discountNum = Number(discount) || 0;
    if (!Number.isFinite(discountNum) || discountNum < 0 || discountNum > grossPackage) {
      return NextResponse.json(
        { error: `Discount must be between 0 and the package total (${grossPackage})` },
        { status: 400 },
      );
    }


    const { netChargeable } = deriveCaseSplit({ grossPackage, discount: discountNum });
    if (netChargeable <= 0) {
      return NextResponse.json(
        { error: "Net chargeable amount after discount must be greater than zero" },
        { status: 400 },
      );
    }

    const clinicShareNum = Number(clinicShare);
    const ourReceivedNum = Number(ourReceived) || 0;
    const clinicReceivedNum = Number(clinicReceived) || 0;
    if (!Number.isFinite(clinicShareNum) || clinicShareNum < 0) {
      return NextResponse.json({ error: "Clinic share must be a non-negative number" }, { status: 400 });
    }
    const { ourShare: ourShareNum } = deriveCaseSplit({
      grossPackage,
      discount: discountNum,
      clinicShare: clinicShareNum,
    });
    if (ourShareNum < 0) {
      return NextResponse.json(
        { error: `Clinic share (${clinicShareNum}) cannot exceed the chargeable amount (${netChargeable})` },
        { status: 400 },
      );
    }
    if (ourReceivedNum < 0 || clinicReceivedNum < 0) {
      return NextResponse.json({ error: "Collected amounts cannot be negative" }, { status: 400 });
    }
    if (ourReceivedNum + clinicReceivedNum - netChargeable > 0.01) {
      return NextResponse.json(
        {
          error: `Collected amount exceeds the package: ${ourReceivedNum} + ${clinicReceivedNum} = ${ourReceivedNum + clinicReceivedNum}, chargeable is ${netChargeable}`,
        },
        { status: 400 },
      );
    }

    const result = await createCollabCaseAtomic({
      patientId: patient,
      patientName: patientDoc.personal?.name,
      clinic,
      procedure,
      totalPackage: grossPackage,
      discount: discountNum,
      ourShare: ourShareNum,
      clinicShare: clinicShareNum,
      ourReceived: ourReceivedNum,
      clinicReceived: clinicReceivedNum,
      method,
      paymentId,
      receiptMode,
      furtherMode,
      date,
      remarks,
      actor: {
        name: session.user.name,
        email: session.user.email,
        branch: session.user.branch,
      },
    });

    await cacheInvalidate("finance", "owner", "patients");
    return NextResponse.json(
      {
        message: "Collab case created",
        ...result.summary,
        collabCase: result.collabCase,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Error creating collab case:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to create collab case" },
      { status: 400 },
    );
  }
}
