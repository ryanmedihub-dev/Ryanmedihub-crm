import OnboardingProfilePage from "@/components/hrAdmin/OnboardingProfilePage";

export default async function HRAdminOnboardingProfile({ params }) {
  const { id } = await params;
  return <OnboardingProfilePage id={id} />;
}
