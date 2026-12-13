import { redirect } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { roleHome } from "@/lib/roleRoutes";
import HRAdminSidebar from "@/components/Sidebars/HRAdminSidebar";

const HR_ADMIN_ROLES = ["hr-admin", "super-admin"];

export default async function HRAdminLayout({ children }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (!HR_ADMIN_ROLES.includes(session.user.role)) redirect(roleHome(session.user.role));

  return (
    <div className="flex min-h-screen bg-gray-50">
      <HRAdminSidebar />
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
}
