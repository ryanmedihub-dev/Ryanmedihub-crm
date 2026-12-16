import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { roleHome } from "@/lib/roleRoutes";
import OwnerSidebar from "@/components/owner/OwnerSidebar";

const OWNER_ROLES = ["owner", "super-admin"];

export const metadata = { title: "Owner panel" };

export default async function OwnerLayout({ children }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (!OWNER_ROLES.includes(session.user.role)) redirect(roleHome(session.user.role));

  return (
    <div className="flex min-h-screen bg-gray-50">
      <OwnerSidebar />
      <div className="flex-1 min-w-0">
        <Suspense>{children}</Suspense>
      </div>
    </div>
  );
}
