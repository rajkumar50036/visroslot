import React from "react";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { loadPublishedLegalState } from "@/lib/legal/legalConfig";
import { LegalDocumentShell } from "@/components/legal/LegalDocumentShell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Privacy Policy (DPDP Act 2023)",
  description:
    "Privacy Policy explaining data collected, purposes, security safeguards, retention, and Data Principal rights on VISROSLOT.",
  alternates: { canonical: "/privacy-policy" },
};

export default async function PrivacyPolicyPage() {
  const { db } = getFirebaseAdmin();
  const { settings, documents } = await loadPublishedLegalState(db);
  return <LegalDocumentShell doc={documents["privacy-policy"]} settings={settings} />;
}
