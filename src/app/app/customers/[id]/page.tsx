"use client";

import React from "react";
import { CustomerProfileView } from "@/components/customers/CustomerProfileView";

export default function CustomerProfilePage({
  params,
}: {
  params: { id: string };
}) {
  return (
    <div className="max-w-5xl mx-auto">
      <CustomerProfileView customerId={params.id} compactDrawer={false} />
    </div>
  );
}
