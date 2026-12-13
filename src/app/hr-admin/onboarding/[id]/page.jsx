import { Page, PageHeader, Panel, EmptyState } from "@/components/ui";

export default function Placeholder() {
  return (
    <Page>
      <PageHeader title="Onboarding profile" description="Documents, personal details and employee creation." />
      <Panel>
        <EmptyState title="This section is being set up" description="It will be available in an upcoming update." />
      </Panel>
    </Page>
  );
}
