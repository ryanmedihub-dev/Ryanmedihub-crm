import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { roleHome } from "@/lib/roleRoutes";
import OwnerShell from "@/components/owner/OwnerNav";
import { aiEnabled } from "@/lib/owner/ai/limits";
import "./owner.css";
import "@/components/owner/mascot/mascot.css";

const OWNER_ROLES = ["owner", "super-admin"];

export const metadata = { title: "Owner panel" };

export default async function OwnerLayout({ children }) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/login");
  if (!OWNER_ROLES.includes(session.user.role)) redirect(roleHome(session.user.role));

  return (
    <OwnerShell aiEnabled={aiEnabled()}>
      <Suspense>{children}</Suspense>
    </OwnerShell>
  );
}
