import React from "react";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { loadPublishedLegalState } from "@/lib/legal/legalConfig";
import { LegalDocumentShell } from "@/components/legal/LegalDocumentShell";
import { OpenCookieSettingsButton } from "@/components/legal/OpenCookieSettingsButton";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Cookie Policy",
  description:
    "Details of strictly essential cookies, browser local storage, retention periods, and optional first-party analytics on VISROSLOT.",
  alternates: { canonical: "/cookie-policy" },
};

export default async function CookiePolicyPage() {
  const { db } = getFirebaseAdmin();
  const { settings, documents } = await loadPublishedLegalState(db);
  return (
    <LegalDocumentShell
      doc={documents["cookie-policy"]}
      settings={settings}
      extraAction={<OpenCookieSettingsButton />}
    />
  );
}
