import type { Metadata } from "next";
import React from "react";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import Link from "next/link";

export const metadata: Metadata = {
  title: {
    absolute: "Refund Policy | VISROSLOT",
  },
  description:
    "Read VISROSLOT's refund and subscription cancellation policy for 7-day free trials, monthly AutoPay plans, and Razorpay billing.",
  alternates: {
    canonical: "https://visroslot.com/refund-policy",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RefundPolicyPage() {
  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#161B18] dark:bg-[#0E1513] dark:text-[#F2F4F2] font-sans transition-colors duration-200">
      <Navbar />

      <main className="pt-28 pb-24 sm:pt-36">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <header className="space-y-3 border-b border-[#E8EDE9] dark:border-[#22322D] pb-6">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#046A38] dark:text-[#C6A15B]">
              Legal &amp; Billing
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-[#202923] dark:text-[#F2F4F2]">
              Refund Policy
            </h1>
            <p className="text-sm text-[#66736A] dark:text-[#A6B5AD]">
              Last updated: December 9, 2026
            </p>
          </header>

          <section className="space-y-6 text-[15px] text-[#3D4741] dark:text-[#D5DFD9] leading-[1.75]">
            <div className="space-y-2">
              <h2 className="font-display text-xl font-semibold text-[#202923] dark:text-[#F2F4F2]">
                1. 7-Day Free Trial
              </h2>
              <p>
                New business accounts on VISROSLOT receive a 7-day free trial before recurring subscription charges begin. You can cancel your subscription from your dashboard before the trial ends to avoid being billed.
              </p>
            </div>

            <div className="space-y-2">
              <h2 className="font-display text-xl font-semibold text-[#202923] dark:text-[#F2F4F2]">
                2. Subscription Renewals &amp; AutoPay
              </h2>
              <p>
                Paid plans (Starter ₹499/month and Premium ₹999/month) renew automatically via Razorpay AutoPay unless cancelled prior to the next billing date. Cancelling stops future renewals while keeping access active through the end of your current paid billing period.
              </p>
            </div>

            <div className="space-y-2">
              <h2 className="font-display text-xl font-semibold text-[#202923] dark:text-[#F2F4F2]">
                3. Duplicate or Erroneous Charges
              </h2>
              <p>
                If you were charged twice for the same billing cycle or experienced a verified technical billing error, contact support within 7 days of the transaction with your payment ID so we can review and process a refund to the original payment method.
              </p>
            </div>

            <div className="space-y-2">
              <h2 className="font-display text-xl font-semibold text-[#202923] dark:text-[#F2F4F2]">
                4. Contact for Billing &amp; Refunds
              </h2>
              <p>
                For refund or cancellation assistance, reach us via our{" "}
                <Link href="/contact" className="text-[#046A38] dark:text-[#C6A15B] font-medium hover:underline">
                  Contact Support
                </Link>{" "}
                page, call <span className="tabular-nums font-medium">+91 93913 54003</span>, or review our{" "}
                <Link href="/cancellation-policy" className="text-[#046A38] dark:text-[#C6A15B] font-medium hover:underline">
                  Cancellation Policy
                </Link>.
              </p>
            </div>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
