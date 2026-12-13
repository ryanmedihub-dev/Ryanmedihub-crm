export const metadata = {
  title: "Ryan Medihub — Joining documents",
  robots: { index: false, follow: false },
  referrer: "no-referrer", // the token is in the URL
};

export const viewport = { width: "device-width", initialScale: 1 };

export default function OnboardingLayout({ children }) {
  return <div className="min-h-dvh bg-gray-50 text-gray-900">{children}</div>;
}
