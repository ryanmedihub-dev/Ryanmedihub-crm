import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import connectDB from "@/lib/db";
import User from "@/models/User";
import { MAIN_BRANCHES } from "@/lib/branches";

export async function POST(req) {
  try {
    const session = await getServerSession(authOptions);

    const callerRole = session?.user?.role;
    if (!session || callerRole !== 'super-admin') {
      return NextResponse.json(
        { success: false, message: "Unauthorized. Super-admin access required." },
        { status: 403 }
      );
    }

    await connectDB();

    const { userId, name, email, role, branch, password, entity } = await req.json();

    if (!userId) {
      return NextResponse.json(
        { success: false, message: "User ID is required" },
        { status: 400 }
      );
    }

    const user = await User.findById(userId).select('+password +sessionVersion');

    if (!user) {
      return NextResponse.json(
        { success: false, message: "User not found" },
        { status: 404 }
      );
    }



    if (name) {
      user.name = name;
    }

    if (email) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return NextResponse.json(
          { success: false, message: "Invalid email format" },
          { status: 400 }
        );
      }

      const existingUser = await User.findOne({
        email: email.toLowerCase(),
        _id: { $ne: userId }
      });

      if (existingUser) {
        return NextResponse.json(
          { success: false, message: "Email already in use by another user" },
          { status: 400 }
        );
      }

      user.email = email.toLowerCase();
    }

    if (role) {
      const validRoles = ['super-admin', 'admin', 'sales', 'reception', 'collab', 'surgery', 'counsellor', 'stock', 'hr', 'hr-admin'];
      if (!validRoles.includes(role)) {
        return NextResponse.json(
          { success: false, message: "Invalid role" },
          { status: 400 }
        );
      }
      user.role = role;
    }

    if (branch) {
      const validBranches = [...MAIN_BRANCHES, 'Collab', 'All'];
      if (!validBranches.includes(branch)) {
        return NextResponse.json(
          { success: false, message: "Invalid branch" },
          { status: 400 }
        );
      }
      user.branch = branch;
    }

    // Books (RYAN / LADOLCE); validated by the model. Takes effect within the 5-minute session
    // revalidation, no re-login needed.
    if (entity !== undefined) {
      user.entity = entity || null;
    }

    if (password) {
      if (password.length < 6) {
        return NextResponse.json(
          { success: false, message: "Password must be at least 6 characters" },
          { status: 400 }
        );
      }
      user.password = password;
    }

    await user.save();


    return NextResponse.json({
      success: true,
      message: `User ${user.name} updated successfully${password ? '. User will be logged out from all devices.' : ''}`,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        branch: user.branch,
        entity: user.entity,
        sessionVersion: user.sessionVersion,
      }
    });

  } catch (error) {
    if (error?.name === "ValidationError") {
      // Model rules (User pre-validate): books vs role / branch — shown in the modal as-is.
      const first = Object.values(error.errors || {})[0];
      return NextResponse.json({ success: false, message: first?.message || error.message, field: first?.path }, { status: 400 });
    }
    console.error("Update user error:", error);
    return NextResponse.json(
      { success: false, message: "An error occurred while updating user" },
      { status: 500 }
    );
  }
}