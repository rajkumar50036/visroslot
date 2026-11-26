import React from "react";
import Link from "next/link";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import { VisroContactPhone } from "@/components/brand/VisroSlotLogo";
import { ShieldCheck, Lock, UserCheck, FileText, AlertCircle, ArrowRight, CheckCircle2 } from "lucide-react";

export const metadata = {
  title: "Privacy Notice (DPDP Act 2023) — VISROSLOT",
  description: "Comprehensive statutory privacy notice in compliance with India's Digital Personal Data Protection Act, 2023 and DPDP Rules, 2025.",
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[#FAF9F3] text-[#1B1C19] dark:bg-[#10251D] dark:text-[#FFFFFF] font-sans transition-colors duration-200 selection:bg-[#046A38] selection:text-white">
      <Navbar />

      <main className="pt-32 pb-24">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          {/* Header */}
          <div className="border-b border-[#D8DED8] dark:border-[#D8DED8]/20 pb-8 space-y-3">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#046A38]/10 text-[#046A38] dark:bg-[#9EF6B6]/15 dark:text-[#9EF6B6] text-xs font-mono font-bold uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4" />
              <span>DPDP ACT 2023 &amp; DPDP RULES 2025 COMPLIANT NOTICE</span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl md:text-5xl font-black uppercase text-[#10251D] dark:text-[#FFFFFF]">
              STATUTORY PRIVACY NOTICE
            </h1>
            <p className="text-xs font-mono text-[#707974] dark:text-[#A7B9AA]">
              Last Updated &amp; Effective Date: November 2026 • Platform: VISROSLOT (Data Fiduciary)
            </p>
          </div>

          {/* Quick Action Banner for User Rights */}
          <div className="p-4 sm:p-5 rounded-xl bg-[#046A38]/10 border border-[#046A38]/30 dark:border-[#9EF6B6]/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <div className="font-bold text-sm text-[#046A38] dark:text-[#9EF6B6] flex items-center gap-2">
                <UserCheck className="w-4 h-4" />
                <span>Exercise Your Data Principal Rights Online</span>
              </div>
              <p className="text-xs text-[#404944] dark:text-[#D8DED8] mt-1">
                Access your personal records, correct details, withdraw consent, or request account erasure under DPDP Section 11–13.
              </p>
            </div>
            <Link
              href="/privacy/requests"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#046A38] hover:bg-[#03522b] text-white text-xs font-bold transition-all shrink-0 shadow-xs"
            >
              <span>DPDP Rights Portal</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Detailed Legal Sections */}
          <div className="prose dark:prose-invert max-w-none text-[#404944] dark:text-[#D8DED8] text-sm leading-relaxed space-y-8">
            {/* Section 1: Data Fiduciary */}
            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[#10251D] dark:text-white uppercase font-display flex items-center gap-2">
                <span>1. Data Fiduciary Identity</span>
              </h2>
              <p>
                This Statutory Privacy Notice is issued by <strong>VISROSLOT</strong> (&ldquo;we&rdquo;, &ldquo;us&rdquo;, or &ldquo;our&rdquo;), acting as a Data Fiduciary under Section 2(i) of the Digital Personal Data Protection Act, 2023 (&ldquo;DPDP Act&rdquo;) and applicable DPDP Rules, 2025. VISROSLOT provides automated appointment scheduling infrastructure, multi-staff booking calendars, and customer relationship software for businesses and service enterprises across India.
              </p>
            </section>

            {/* Section 2: Personal Data We Collect */}
            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[#10251D] dark:text-white uppercase font-display">
                2. Categories of Personal Data Collected
              </h2>
              <p>
                We collect and process only the minimal digital personal data required to deliver scheduling and booking services:
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm">
                <li>
                  <strong>Business Owner &amp; Staff Data:</strong> Name, business title, official email address, mobile number, business location coordinates, working shift schedules, and operational preferences.
                </li>
                <li>
                  <strong>Client &amp; Customer Data:</strong> Full name, contact telephone number, optional email address, requested appointment services, preferred time slot, and voluntary service instructions or notes provided at the time of booking.
                </li>
                <li>
                  <strong>Financial &amp; Transaction References:</strong> Subscription plan type, billing cycle, Razorpay subscription identifiers, and payment status. <em>We do not store complete bank account details, UPI PINs, or debit/credit card numbers on our servers.</em>
                </li>
                <li>
                  <strong>Technical &amp; Telemetry Data:</strong> IP address, device browser type, push notification tokens, and session cookies strictly required for session integrity, authentication, and security.
                </li>
              </ul>
            </section>

            {/* Section 3: Specified Purposes of Processing */}
            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[#10251D] dark:text-white uppercase font-display">
                3. Specified Purposes of Processing (Section 5 &amp; 6)
              </h2>
              <p>
                Your personal data is collected and processed exclusively for lawful, specified purposes:
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm">
                <li>To atomically confirm and reserve appointment slots without double-booking collisions;</li>
                <li>To generate QR codes and digital appointment receipts for client verification;</li>
                <li>To send transactional booking alerts, reminder chimes, and rescheduling tokens to clients and business owners;</li>
                <li>To provide business owners with customer history records for repeat appointment fulfillment;</li>
                <li>To process SaaS recurring subscription renewals and tax invoicing in compliance with Indian tax legislation;</li>
                <li>To defend against denial-of-service attacks, fraudulent bookings, and security threats.</li>
              </ul>
            </section>

            {/* Section 4: Consent Management */}
            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[#10251D] dark:text-white uppercase font-display">
                4. Consent Management &amp; Withdrawal (Section 6)
              </h2>
              <p>
                In accordance with Section 6 of the DPDP Act 2023:
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm">
                <li>Consent requested from Data Principals is free, specific, informed, unconditional, and unambiguous.</li>
                <li>We do not employ pre-selected check boxes, bundled consents, or dark patterns.</li>
                <li>Essential service consent (necessary to reserve and confirm an appointment) is kept strictly separated from optional marketing communications.</li>
                <li>You have the right to withdraw your consent at any time through our <Link href="/privacy/requests" className="text-[#046A38] dark:text-[#9EF6B6] font-semibold underline">Privacy Rights Portal</Link>. Withdrawal of consent does not affect the lawfulness of processing undertaken prior to withdrawal.</li>
              </ul>
            </section>

            {/* Section 5: Authorized Third-Party Data Processors */}
            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[#10251D] dark:text-white uppercase font-display">
                5. Third-Party Data Processors &amp; Transfers (Section 8)
              </h2>
              <p>
                We engage trusted third-party Data Processors bound by statutory data protection and confidentiality agreements:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div className="p-3 rounded-lg bg-[#FFFFFF] dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20">
                  <div className="font-bold text-xs text-[#10251D] dark:text-white">Google Cloud / Firebase</div>
                  <div className="text-[11px] text-[#707974] dark:text-[#A7B9AA] mt-0.5">Primary Database &amp; Authentication</div>
                  <div className="text-[10px] text-[#046A38] dark:text-[#9EF6B6] font-mono mt-1">Region: Mumbai (asia-south1)</div>
                </div>
                <div className="p-3 rounded-lg bg-[#FFFFFF] dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20">
                  <div className="font-bold text-xs text-[#10251D] dark:text-white">Razorpay Software Pvt. Ltd.</div>
                  <div className="text-[11px] text-[#707974] dark:text-[#A7B9AA] mt-0.5">Payment Gateway &amp; AutoPay Mandates</div>
                  <div className="text-[10px] text-[#046A38] dark:text-[#9EF6B6] font-mono mt-1">PCI-DSS Level 1 • RBI Authorized</div>
                </div>
                <div className="p-3 rounded-lg bg-[#FFFFFF] dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20">
                  <div className="font-bold text-xs text-[#10251D] dark:text-white">Cloudflare, Inc.</div>
                  <div className="text-[11px] text-[#707974] dark:text-[#A7B9AA] mt-0.5">Edge Compute, TLS Encryption &amp; Push</div>
                  <div className="text-[10px] text-[#046A38] dark:text-[#9EF6B6] font-mono mt-1">Global Anycast • TLS 1.3 Strict</div>
                </div>
              </div>
              <p className="text-xs text-[#707974] dark:text-[#A7B9AA] mt-2">
                Personal data transfers conform strictly to Section 16 of the DPDP Act and Central Government blacklists/whitelists.
              </p>
            </section>

            {/* Section 6: Data Retention & Erasure */}
            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[#10251D] dark:text-white uppercase font-display">
                6. Data Retention &amp; Lawful Storage (Section 8(7))
              </h2>
              <p>
                Personal data is retained only for as long as necessary to fulfill the specified purpose for which it was collected:
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm">
                <li>
                  <strong>Appointment Histories:</strong> Maintained while the tenant business account remains active. Customers may request individual record erasure at any time.
                </li>
                <li>
                  <strong>Account Deletion:</strong> Upon receiving a verified account deletion request, user profiles are deactivated immediately and personal identifiers are purged or irreversibly anonymized within 30 days.
                </li>
                <li>
                  <strong>Statutory Tax Exceptions:</strong> As expressly permitted under Section 8(7) of the DPDP Act, financial transaction records and invoice receipts must be preserved for 7 years under Indian Income Tax and Goods and Services Tax (GST) enactments.
                </li>
              </ul>
            </section>

            {/* Section 7: Data Protection of Children */}
            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[#10251D] dark:text-white uppercase font-display">
                7. Protection of Children&apos;s Data (Section 9)
              </h2>
              <p>
                VISROSLOT is strictly intended for individuals who are at least 18 years of age. We do not knowingly solicit or collect personal data from minors. If you are under the age of 18, appointment bookings must be made with the verifiable consent and accompaniment of a parent or lawful guardian. We do not engage in behavioral monitoring, targeted tracking, or profiling directed at children.
              </p>
            </section>

            {/* Section 8: Rights of Data Principals */}
            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[#10251D] dark:text-white uppercase font-display">
                8. Your Rights under the DPDP Act 2023
              </h2>
              <p>
                As a Data Principal, you are entitled to exercise the following statutory rights under Chapter III of the Act:
              </p>
              <div className="space-y-2 pt-1">
                <div className="p-3 rounded-lg bg-[#FFFFFF] dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20 flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-[#046A38] dark:text-[#9EF6B6] shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-xs text-[#10251D] dark:text-white">Right to Access (Section 11):</strong>
                    <span className="text-xs text-[#404944] dark:text-[#D8DED8] ml-1">
                      Request a summary of your personal data processed by us and the identities of third-party processors.
                    </span>
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#FFFFFF] dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20 flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-[#046A38] dark:text-[#9EF6B6] shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-xs text-[#10251D] dark:text-white">Right to Correction &amp; Updating (Section 12):</strong>
                    <span className="text-xs text-[#404944] dark:text-[#D8DED8] ml-1">
                      Request the rectification of inaccurate, incomplete, or out-of-date personal data.
                    </span>
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#FFFFFF] dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20 flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-[#046A38] dark:text-[#9EF6B6] shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-xs text-[#10251D] dark:text-white">Right to Erasure (Section 12):</strong>
                    <span className="text-xs text-[#404944] dark:text-[#D8DED8] ml-1">
                      Request complete erasure of your personal data where retention is no longer necessary.
                    </span>
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#FFFFFF] dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20 flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-[#046A38] dark:text-[#9EF6B6] shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-xs text-[#10251D] dark:text-white">Right of Grievance Redressal (Section 13):</strong>
                    <span className="text-xs text-[#404944] dark:text-[#D8DED8] ml-1">
                      Submit complaints directly to our designated Grievance Officer with statutory acknowledgment and response timelines.
                    </span>
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#FFFFFF] dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20 flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-[#046A38] dark:text-[#9EF6B6] shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-xs text-[#10251D] dark:text-white">Right to Nominate (Section 14):</strong>
                    <span className="text-xs text-[#404944] dark:text-[#D8DED8] ml-1">
                      Nominate any other individual to exercise your rights in the event of death or incapacity.
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* Section 9: Security Safeguards & Breach Response */}
            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[#10251D] dark:text-white uppercase font-display">
                9. Security Safeguards &amp; Incident Response (Section 8(5) &amp; 8(6))
              </h2>
              <p>
                We employ reasonable security safeguards to prevent personal data breach:
              </p>
              <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm">
                <li>End-to-end HTTPS encryption with TLS 1.3 protocols;</li>
                <li>Multi-tenant Firestore security rules ensuring strict business-to-business tenant isolation;</li>
                <li>Role-based access control (RBAC) ensuring staff and clients only access authorized records;</li>
                <li>Continuous error logging and intrusion detection.</li>
              </ul>
              <p className="text-xs text-[#707974] dark:text-[#A7B9AA] mt-1">
                In the unlikely event of a personal data breach, VISROSLOT will intimate the Data Protection Board of India and affected Data Principals in accordance with Section 8(6) and prescribed DPDP Rules timelines.
              </p>
            </section>

            {/* Section 10: Grievance Redressal Mechanism */}
            <section className="space-y-3 pt-4 border-t border-[#D8DED8] dark:border-[#D8DED8]/20">
              <h2 className="text-lg font-bold text-[#10251D] dark:text-white uppercase font-display">
                10. Grievance Redressal Officer (Section 13)
              </h2>
              <p>
                If you have any questions, wish to exercise your data rights, or wish to report a privacy concern, please contact our designated Grievance Officer:
              </p>
              <div className="p-4 sm:p-5 rounded-xl bg-[#FFFFFF] dark:bg-[#10251D] border-2 border-[#046A38] space-y-2 text-xs sm:text-sm">
                <div>
                  <span className="font-semibold text-[#10251D] dark:text-white">Officer Name:</span> Raj Kumar Sharma
                </div>
                <div>
                  <span className="font-semibold text-[#10251D] dark:text-white">Designation:</span> Grievance Redressal Officer &amp; Data Protection Lead
                </div>
                <div>
                  <span className="font-semibold text-[#10251D] dark:text-white">Official Email:</span>{" "}
                  <a href="mailto:privacy@visroslot.com" className="text-[#046A38] dark:text-[#9EF6B6] font-mono underline font-bold">
                    privacy@visroslot.com
                  </a>
                </div>
                <div>
                  <span className="font-semibold text-[#10251D] dark:text-white">Direct Telephone:</span>{" "}
                  <a href="tel:+919391354003" className="text-[#046A38] dark:text-[#9EF6B6] font-mono underline font-bold">
                    +91 93913 54003
                  </a>
                </div>
                <div>
                  <span className="font-semibold text-[#10251D] dark:text-white">Mailing Address:</span> VISROSLOT Data Protection Operations, India
                </div>
                <div>
                  <span className="font-semibold text-[#10251D] dark:text-white">Response Timelines:</span>
                  <ul className="list-disc pl-5 mt-1 space-y-0.5 text-xs text-[#707974] dark:text-[#A7B9AA]">
                    <li>Formal acknowledgment within <strong>48 hours</strong>.</li>
                    <li>Substantive investigation and redressal within <strong>30 calendar days</strong>.</li>
                  </ul>
                </div>
              </div>
              <p className="text-xs text-[#707974] dark:text-[#A7B9AA]">
                If your grievance remains unaddressed within the statutory timeline, you retain the legal right to escalate the matter to the <strong>Data Protection Board of India</strong>.
              </p>
            </section>
          </div>

          {/* Contact Bar */}
          <div className="pt-8 border-t border-[#D8DED8] dark:border-[#D8DED8]/20">
            <VisroContactPhone showIcon={true} />
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
