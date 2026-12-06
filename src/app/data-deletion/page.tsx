import React from "react";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { loadPublishedLegalState } from "@/lib/legal/legalConfig";
import { LegalDocumentShell } from "@/components/legal/LegalDocumentShell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Data Deletion & Retention — VISRO SLOT",
  description:
    "How account deletion, identity verification, anonymization, and statutory financial retention work on VISRO SLOT.",
  alternates: { canonical: "/data-deletion" },
};

export default async function DataDeletionPage() {
  const { db } = getFirebaseAdmin();
  const { settings, documents } = await loadPublishedLegalState(db);
  return <LegalDocumentShell doc={documents["data-deletion"]} settings={settings} />;
}
