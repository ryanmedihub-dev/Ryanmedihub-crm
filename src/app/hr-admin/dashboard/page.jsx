import { Page, PageHeader, Panel, EmptyState } from "@/components/ui";

export default function Placeholder() {
  return (
    <Page>
      <PageHeader title="Dashboard" description="Hiring, onboarding and offer letters at a glance." />
      <Panel>
        <EmptyState title="This section is being set up" description="It will be available in an upcoming update." />
      </Panel>
    </Page>
  );
}
