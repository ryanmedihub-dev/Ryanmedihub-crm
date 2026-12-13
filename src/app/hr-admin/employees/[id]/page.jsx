import { Page, PageHeader } from "@/components/ui";
import OfferLetterPanel from "@/components/hrAdmin/OfferLetterPanel";

// Phase 07 replaces this with the full employee profile; the offer letter panel is live now.
export default async function HRAdminEmployeeProfile({ params }) {
  const { id } = await params;
  return (
    <Page>
      <PageHeader title="Employee profile" description="The full profile (details, documents, activity) is coming in the next update." />
      <OfferLetterPanel employee={{ _id: id }} />
    </Page>
  );
}
