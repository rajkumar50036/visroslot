import React from "react";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { loadPublishedLegalState } from "@/lib/legal/legalConfig";
import { LegalDocumentShell } from "@/components/legal/LegalDocumentShell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Terms & Conditions — VISRO SLOT",
  description:
    "Terms and Conditions covering appointments, subscriptions, 7-day free trial, Rs. 2 verification refund, AutoPay mandates, and DPDP data handling.",
  alternates: { canonical: "/terms" },
};

export default async function TermsPage() {
  const { db } = getFirebaseAdmin();
  const { settings, documents } = await loadPublishedLegalState(db);
  return <LegalDocumentShell doc={documents.terms} settings={settings} />;
}
