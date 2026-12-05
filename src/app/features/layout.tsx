import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Features",
  description:
    "Explore VisroSlot features: 24/7 QR online booking, real-time slot capacity locking, staff dispatch, automated reminders, and customer CRM.",
  alternates: { canonical: "/features" },
};

export default function FeaturesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
