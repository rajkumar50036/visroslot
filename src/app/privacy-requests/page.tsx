import React from "react";
import { PrivacyRequestsCentre } from "@/components/legal/PrivacyRequestsCentre";

export const metadata = {
  title: "Privacy Rights Request Centre — VISRO SLOT",
  description:
    "Submit DPDP Act access, correction, erasure, consent withdrawal, and privacy grievance requests.",
  alternates: { canonical: "/privacy-requests" },
};

export default function PrivacyRequestsAliasPage() {
  return <PrivacyRequestsCentre />;
}
