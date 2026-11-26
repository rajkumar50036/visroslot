import React from "react";
import Link from "next/link";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import { VisroContactPhone } from "@/components/brand/VisroSlotLogo";
import { ShieldCheck, ArrowRight } from "lucide-react";

export const metadata = {
  title: "Terms of Service — VISROSLOT",
  description: "Terms and conditions of service for the VISROSLOT digital appointment booking platform.",
};

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-[#FAF9F3] text-[#1B1C19] dark:bg-[#10251D] dark:text-[#FFFFFF] font-sans transition-colors duration-200 selection:bg-[#046A38] selection:text-white">
      <Navbar />

      <main className="pt-32 pb-24">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="border-b border-[#D8DED8] dark:border-[#D8DED8]/20 pb-8 space-y-3">
            <span className="font-mono text-xs uppercase tracking-widest text-[#046A38] dark:text-[#9EF6B6]">
              LEGAL DOCUMENTATION &amp; PLATFORM RULES
            </span>
            <h1 className="font-display text-3xl sm:text-4xl md:text-5xl font-black uppercase text-[#10251D] dark:text-[#FFFFFF]">
              TERMS OF SERVICE
            </h1>
            <p className="text-xs font-mono text-[#707974] dark:text-[#A7B9AA]">
              Effective Date: November 2026 • Platform: VISROSLOT
            </p>
          </div>

          <div className="prose dark:prose-invert max-w-none text-[#404944] dark:text-[#D8DED8] text-sm leading-relaxed space-y-6">
            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[#10251D] dark:text-white uppercase font-display">1. Acceptance &amp; Eligibility</h2>
              <p>
                By accessing or using VISROSLOT (accessible via visroslot.pages.dev and connected applications), you agree to be bound by these Terms of Service. You affirm that you are at least <strong>18 years of age</strong> and have the legal capacity to enter into these terms. If you are registering an enterprise or business account, you represent that you have lawful authority to bind that entity.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[#10251D] dark:text-white uppercase font-display">2. Business Accounts &amp; DPDP Obligations</h2>
              <p>
                Business tenants are responsible for maintaining accurate staff rosters, operating hours, and transparent service prices. When uploading or receiving customer information, business owners acknowledge their responsibility to process such data in compliance with India&apos;s Digital Personal Data Protection Act, 2023 (&ldquo;DPDP Act&rdquo;) and our <Link href="/privacy" className="text-[#046A38] dark:text-[#9EF6B6] underline font-semibold">Privacy Notice</Link>.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[#10251D] dark:text-white uppercase font-display">3. Pricing, Subscriptions &amp; AutoPay</h2>
              <p>
                VISROSLOT offers transparent subscription tiers:
              </p>
              <ul className="list-disc pl-5 space-y-1">
                <li><strong>Starter:</strong> ₹499/month or ₹4,990/year (up to 3 staff members, 300 appointments/month).</li>
                <li><strong>Premium:</strong> ₹999/month or ₹9,990/year (up to 10 staff members, unlimited appointments).</li>
                <li><strong>7-Day Free Trial:</strong> Eligible new businesses receive 7 full days of access with up to 10 trial appointments. A ₹2 token verification is debited and refunded immediately by Razorpay. Recurring billing commences on Day 8 only.</li>
              </ul>
              <p>
                <strong>Cancellation &amp; Data Safety:</strong> You may cancel recurring AutoPay mandates at any time. When a subscription expires or AutoPay is cancelled, the public booking link is paused to prevent new booking intake, but 100% of your business data, appointment logs, and customer records remain safely preserved in the database. Making a repayment immediately unpauses the booking link without data loss.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[#10251D] dark:text-white uppercase font-display">4. Customer Appointment Bookings</h2>
              <p>
                Customers reserving appointments through public booking links must provide accurate contact information. Booking confirmation provides a digital booking reference and QR code. Cancellations are free up to 2 hours prior to the scheduled slot unless specified otherwise by the business.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[#10251D] dark:text-white uppercase font-display">5. Data Privacy &amp; Deletion Rights</h2>
              <p>
                All users and clients retain full statutory rights to access, correct, or request deletion of their personal data pursuant to DPDP Act 2023. Requests can be submitted directly through our <Link href="/privacy/requests" className="text-[#046A38] dark:text-[#9EF6B6] underline font-semibold">DPDP Rights Portal</Link>.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[#10251D] dark:text-white uppercase font-display">6. Grievance Redressal &amp; Inquiries</h2>
              <p>
                For questions regarding these terms, please contact:
              </p>
              <div className="p-4 rounded-lg bg-[#FFFFFF] dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20 space-y-1 text-xs">
                <div><strong>Grievance Officer:</strong> Raj Kumar Sharma</div>
                <div><strong>Email:</strong> privacy@visroslot.com</div>
                <div><strong>Phone:</strong> +91 93913 54003</div>
                <div><strong>Resolution SLA:</strong> 48-hour acknowledgment, 30-day resolution.</div>
              </div>
            </section>
          </div>

          <div className="pt-8 border-t border-[#D8DED8] dark:border-[#D8DED8]/20">
            <VisroContactPhone showIcon={true} />
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
