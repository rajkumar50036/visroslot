import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Help Center",
  description:
    "Step-by-step VisroSlot setup guides for business onboarding, services, booking limits, staff schedules, and customer booking links.",
  alternates: { canonical: "/help" },
};

export default function HelpLayout({ children }: { children: React.ReactNode }) {
  return children;
}
