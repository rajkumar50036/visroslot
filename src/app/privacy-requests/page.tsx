import React from "react";
import { PrivacyRequestsCentre } from "@/components/legal/PrivacyRequestsCentre";

export const metadata = {
  title: "Privacy Rights Request Center",
  description:
    "Submit DPDP Act access, correction, erasure, and privacy grievance requests on VISROSLOT.",
  alternates: { canonical: "/privacy-requests" },
};

export default function PrivacyRequestsAliasPage() {
  return <PrivacyRequestsCentre />;
}
