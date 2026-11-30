"use client";

import SurgerySidebar from "@/components/Sidebars/SurgerySidebar";
import usePatientPicker from "@/lib/usePatientPicker";
import IncentiveEntryForm from "@/components/IncentiveEntryForm";

export default function SurgeryIncentivesPage() {
  const picker = usePatientPicker();

  return (
    <div className="flex min-h-screen bg-gray-50">
      <SurgerySidebar />

      <main className="flex-1 min-w-0 flex flex-col">
        <div className="flex-1 overflow-auto">
          <div className="max-w-3xl px-4 sm:px-6 lg:px-8 py-6">
            <div className="mb-6 flex items-center justify-between">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-gray-900">Incentives</h1>
                <p className="mt-1 text-sm text-gray-500">
                  Record a per-patient incentive owed to an employee.
                </p>
              </div>
            </div>

            <IncentiveEntryForm picker={picker} />
          </div>
        </div>
      </main>
    </div>
  );
}
