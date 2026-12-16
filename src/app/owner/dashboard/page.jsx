import LogoutButton from "@/components/LogoutButton";

// Landing page for the owner role until the new panel is built. Access is guarded in src/proxy.js.
export default function OwnerDashboard() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="max-w-sm text-center">
        <h1 className="text-xl font-semibold">Owner panel</h1>
        <p className="mt-2 mb-6 text-sm text-gray-600">The new owner panel is being built.</p>
        <LogoutButton />
      </div>
    </main>
  );
}
