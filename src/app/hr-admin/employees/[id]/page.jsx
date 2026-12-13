import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import EmployeeProfilePage from "@/components/hrAdmin/EmployeeProfilePage";

export const metadata = { title: "Employee" };

export default async function HRAdminEmployeeProfile({ params }) {
  const { id } = await params;
  return (
    <Suspense fallback={<Spinner />}>
      <EmployeeProfilePage id={id} />
    </Suspense>
  );
}
