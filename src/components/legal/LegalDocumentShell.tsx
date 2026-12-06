import React from "react";
import Link from "next/link";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import { ArrowRight, FileText, ShieldCheck, AlertCircle } from "lucide-react";
import {
  formatLegalDisplayDetails,
  LegalDocumentData,
  LegalDocumentKey,
  LegalSettingsData,
} from "@/lib/legal/legalConfig";

const RELATED_LINKS: Array<{ key: LegalDocumentKey; href: string; label: string }> = [
  { key: "terms", href: "/terms", label: "Terms & Conditions" },
  { key: "privacy-policy", href: "/privacy-policy", label: "Privacy Policy (DPDP)" },
  { key: "cookie-policy", href: "/cookie-policy", label: "Cookie Policy" },
  { key: "data-deletion", href: "/data-deletion", label: "Data Deletion" },
  { key: "grievance-redressal", href: "/grievance-redressal", label: "Grievance Redressal" },
];

export function LegalDocumentShell({
  doc,
  settings,
  extraAction,
}: {
  doc: LegalDocumentData;
  settings: LegalSettingsData;
  extraAction?: React.ReactNode;
}) {
  const details = formatLegalDisplayDetails(settings);

  return (
    <div className="min-h-screen bg-[#FAF9F3] text-[#1B1C19] dark:bg-[#10251D] dark:text-[#FFFFFF] font-sans transition-colors duration-200 selection:bg-[#046A38] selection:text-white">
      <Navbar />

      <main className="pt-28 sm:pt-32 pb-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          {/* Header */}
          <div className="border-b border-[#D8DED8] dark:border-[#D8DED8]/20 pb-7 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#046A38]/10 text-[#046A38] dark:bg-[#9EF6B6]/15 dark:text-[#9EF6B6] text-xs font-mono font-bold uppercase tracking-wider">
                <ShieldCheck className="w-3.5 h-3.5" />
                DPDP-Ready Documentation
              </span>
              <span className="px-2.5 py-1 rounded-full bg-white dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20 text-[11px] font-mono font-bold text-[#404944] dark:text-[#D8DED8]">
                Version {doc.version}
              </span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-black uppercase text-[#10251D] dark:text-white">
              {doc.title}
            </h1>
            <p className="text-sm text-[#404944] dark:text-[#D8DED8]">{doc.subtitle}</p>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs font-mono text-[#707974] dark:text-[#A7B9AA]">
              <span>Effective Date: {doc.effectiveDate}</span>
              <span>Last Updated: {doc.lastUpdatedDate}</span>
              <span>Platform: {details.brandName}</span>
            </div>
          </div>

          {/* Pending Entity Info Advisory if Admin hasn't populated full entity registration */}
          {!details.isEntityComplete && (
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">Notice Regarding Legal Entity Review</p>
                <p>
                  Official corporate entity name, registered business address, and named grievance officer fields are pending administrator entry in{" "}
                  <code className="px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60">/admin/legal</code>. Final legal text must be reviewed by qualified Indian privacy counsel before commercial reliance.
                </p>
              </div>
            </div>
          )}

          {/* Quick Privacy Rights & Extra CTA Banner */}
          <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-bold text-[#10251D] dark:text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#046A38] dark:text-[#9EF6B6]" />
                <span>Manage Your Privacy Rights &amp; Consents</span>
              </div>
              <p className="text-xs text-[#404944] dark:text-[#D8DED8]">
                Request data access, correction, erasure, consent withdrawal, or file a grievance online.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {extraAction}
              <Link
                href="/privacy-requests"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#03522b] text-white text-xs font-bold transition-colors"
              >
                <span>Privacy Requests Portal</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* Legal Sections */}
          <div className="space-y-6">
            {doc.sections.map((sec, idx) => (
              <section
                key={idx}
                className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20 space-y-3"
              >
                <h2 className="font-display text-base sm:text-lg font-bold text-[#10251D] dark:text-white">
                  {sec.heading}
                </h2>
                {sec.body.map((paragraph, pIdx) => (
                  <p
                    key={pIdx}
                    className="text-xs sm:text-sm text-[#404944] dark:text-[#D8DED8] leading-relaxed"
                  >
                    {paragraph}
                  </p>
                ))}
                {Array.isArray(sec.bullets) && sec.bullets.length > 0 && (
                  <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-[#404944] dark:text-[#D8DED8]">
                    {sec.bullets.map((b, bIdx) => (
                      <li key={bIdx} className="leading-relaxed">
                        {b}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>

          {/* Registered Legal Contact Card */}
          <div className="p-5 rounded-2xl bg-white dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20 text-xs text-[#404944] dark:text-[#D8DED8] grid sm:grid-cols-2 gap-3">
            <div>
              <span className="font-semibold text-[#10251D] dark:text-white">Entity / Operator:</span>{" "}
              {details.displayEntity}
            </div>
            <div>
              <span className="font-semibold text-[#10251D] dark:text-white">Website:</span>{" "}
              {details.websiteUrl}
            </div>
            <div>
              <span className="font-semibold text-[#10251D] dark:text-white">Support &amp; Privacy Email:</span>{" "}
              {details.privacyEmail}
            </div>
            <div>
              <span className="font-semibold text-[#10251D] dark:text-white">Phone:</span>{" "}
              {details.contactPhone}
            </div>
            <div className="sm:col-span-2">
              <span className="font-semibold text-[#10251D] dark:text-white">Registered Address:</span>{" "}
              {details.displayAddress}
            </div>
          </div>

          {/* Related Legal Pages Navigation */}
          <div className="pt-4 border-t border-[#D8DED8] dark:border-[#D8DED8]/20">
            <p className="text-xs font-mono font-bold uppercase text-[#707974] dark:text-[#A7B9AA] mb-3">
              Related Legal &amp; Privacy Documents
            </p>
            <div className="flex flex-wrap gap-2">
              {RELATED_LINKS.map((item) => (
                <Link
                  key={item.key}
                  href={item.href}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                    doc.key === item.key
                      ? "bg-[#046A38] text-white border-[#046A38]"
                      : "bg-white dark:bg-[#043D2E] border-[#D8DED8] dark:border-[#D8DED8]/20 text-[#10251D] dark:text-[#D8DED8] hover:border-[#046A38]"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
              <Link
                href="/privacy-requests"
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20 text-[#046A38] dark:text-[#9EF6B6] hover:border-[#046A38]"
              >
                Privacy Rights Centre
              </Link>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
