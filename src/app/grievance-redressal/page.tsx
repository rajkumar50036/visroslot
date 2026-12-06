import React from "react";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { loadPublishedLegalState } from "@/lib/legal/legalConfig";
import { LegalDocumentShell } from "@/components/legal/LegalDocumentShell";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Grievance Redressal — VISRO SLOT",
  description:
    "Privacy and Data Protection Grievance Redressal Officer contact and request resolution process on VISRO SLOT.",
  alternates: { canonical: "/grievance-redressal" },
};

export default async function GrievanceRedressalPage() {
  const { db } = getFirebaseAdmin();
  const { settings, documents } = await loadPublishedLegalState(db);
  return <LegalDocumentShell doc={documents["grievance-redressal"]} settings={settings} />;
}
