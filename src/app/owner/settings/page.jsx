"use client";

import OwnerPage from "@/components/owner/OwnerPage";
import OwnerTabs from "@/components/owner/OwnerTabs";
import AlertRules from "@/components/owner/settings/AlertRules";
import AssistantSettings from "@/components/owner/settings/AssistantSettings";
import TargetsEditor from "@/components/owner/settings/TargetsEditor";

const TABS = [{ value: "targets", label: "Targets" }, { value: "alerts", label: "Alert rules" }, { value: "whatsapp", label: "WhatsApp" }, { value: "assistant", label: "Assistant" }];

export default function SettingsPage() {
  return (
    <OwnerPage title="Settings" description="Monthly targets, the limits the alerts use, and your floating AI assistant." filterBar={false}>
      {({ setFilters, params }) => {
        const tab = TABS.some((t) => t.value === params.get("tab")) ? params.get("tab") : "targets";
        return (
          <>
            <OwnerTabs label="Settings" tabs={TABS} value={tab} onChange={(v) => setFilters({ tab: v === "targets" ? "" : v })} className="mb-5" />
            {tab === "targets" && <TargetsEditor />}
            {tab === "alerts" && <AlertRules />}
            {tab === "assistant" && <AssistantSettings />}
            {tab === "whatsapp" && (
              <div className="max-w-xl rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-700">
                <p className="font-medium text-gray-900">WhatsApp assistant</p>
                <p className="mt-1">The numbers allowed to ask the assistant on WhatsApp are set on the server (environment settings), not here, so a lost login can&apos;t add a number. Ask your developer to change them.</p>
              </div>
            )}
          </>
        );
      }}
    </OwnerPage>
  );
}
