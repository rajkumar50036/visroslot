import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Cancellation & Refund Policy",
  description:
    "VisroSlot subscription cancellation, trial terms, and Razorpay refund policy details.",
  alternates: { canonical: "/cancellation-policy" },
};

export default function CancellationPolicyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
