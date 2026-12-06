"use client";

import React from "react";
import { Cookie } from "lucide-react";

export function OpenCookieSettingsButton() {
  return (
    <button
      type="button"
      onClick={() => {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("visroslot-open-cookie-settings"));
        }
      }}
      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#03522b] text-white text-xs font-bold transition-colors cursor-pointer"
    >
      <Cookie className="w-4 h-4" />
      <span>Customize Cookie Preferences</span>
    </button>
  );
}
