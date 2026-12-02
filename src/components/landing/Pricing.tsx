"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown } from "lucide-react";

export default function Pricing() {
  const router = useRouter();
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">(
    "monthly"
  );
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isOldUser, setIsOldUser] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    const hasCookie =
      typeof document !== "undefined" &&
      (document.cookie.includes("visroslot_session=") ||
        document.cookie.includes("slotora_session="));

    if (!hasCookie) {
      setIsLoggedIn(false);
      return;
    }

    setIsLoggedIn(true);
    let unsub = () => {};
    Promise.all([
      import("@/lib/firebase/client"),
      import("firebase/firestore"),
    ])
      .then(([{ getFirebaseClient }, { doc, getDoc }]) => {
        const { auth, db, isConfigured } = getFirebaseClient();
        if (isConfigured && auth) {
          unsub = auth.onAuthStateChanged(async (user) => {
            if (user) {
              setIsLoggedIn(true);
              if (db) {
                try {
                  const uSnap = await getDoc(doc(db, "users", user.uid));
                  if (uSnap.exists()) {
                    const u = uSnap.data();
                    if (
                      u.trial_used ||
                      u.payment_verified ||
                      u.paymentVerified ||
                      u.subscription_status
                    ) {
                      setIsOldUser(true);
                    }
                  }
                } catch {}
              }
            }
          });
        }
      })
      .catch(() => {});

    return () => unsub();
  }, []);

  const handleGetStarted = (
    plan: "starter" | "premium" | "professional" | "business"
  ) => {
    const canonicalPlan =
      plan === "premium" || plan === "business" ? "business" : "professional";

    const hasSession =
      typeof document !== "undefined" &&
      (document.cookie.includes("visroslot_session=") ||
        document.cookie.includes("slotora_session="));

    if (!hasSession && !isLoggedIn) {
      router.push(
        `/login?next=${encodeURIComponent(
          `/checkout?plan=${canonicalPlan}&cycle=${billingCycle}`
        )}`
      );
      return;
    }

    router.push(`/checkout?plan=${canonicalPlan}&cycle=${billingCycle}`);
  };

  const comparisonFeatures = [
    {
      name: "Staff members",
      starter: "Up to 3 staff",
      premium: "Up to 10 staff",
    },
    {
      name: "Monthly bookings",
      starter: "300 per month",
      premium: "Unlimited",
    },
    {
      name: "Public booking link & QR code",
      starter: "Included",
      premium: "Included",
    },
    {
      name: "Calendar & schedule matrix",
      starter: "Included",
      premium: "Included",
    },
    {
      name: "Customer directory & history",
      starter: "Standard",
      premium: "Advanced with private notes",
    },
    {
      name: "Working hours & break setup",
      starter: "Included",
      premium: "Included",
    },
    {
      name: "Analytics & reports",
      starter: "Standard",
      premium: "Advanced",
    },
    {
      name: "Support",
      starter: "Email & Phone",
      premium: "Priority support",
    },
  ];

  const pricingFaqs = [
    {
      q: "What is included in the 7-day free trial?",
      a: "Eligible new businesses receive 7 days of platform access with up to 10 real trial appointments to test client bookings, staff rosters, and the owner dashboard. Recurring billing starts on Day 8 according to your chosen plan unless cancelled before Day 8.",
    },
    {
      q: "Can I upgrade my plan later?",
      a: "Yes. You can upgrade from Starter to Premium anytime from your business dashboard to increase your staff limit from 3 to 10 and remove the monthly booking cap.",
    },
    {
      q: "Are there any per-booking fees?",
      a: "No. VISROSLOT charges a flat monthly or annual subscription fee with 0% booking commission.",
    },
  ];

  return (
    <section
      id="pricing"
      className="py-20 sm:py-28 bg-[#FAF9F6] dark:bg-[#0E1513] text-[#161B18] dark:text-[#F2F4F2] border-b border-[#E6EBE5] dark:border-[#22322D] transition-colors duration-200"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
        {/* Header & Billing Cycle */}
        <div className="text-center space-y-4 max-w-2xl mx-auto">
          <p className="text-sm font-medium text-[#123C30] dark:text-[#C6A15B]">
            Pricing
          </p>
          <h2 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-semibold tracking-[-0.02em] leading-[1.12] text-[#161B18] dark:text-[#F2F4F2]">
            Clear plans built for growing teams.
          </h2>
          <p className="text-[15px] sm:text-[17px] text-[#4B5751] dark:text-[#A6B5AD] leading-[1.6]">
            {isOldUser
              ? "Select a plan to reactivate your account and unpause your public booking link."
              : "Start with a 7-day free trial (up to 10 trial bookings). Recurring billing begins on Day 8."}
          </p>

          <div className="pt-2 flex items-center justify-center">
            <div className="inline-flex items-center p-1 rounded-lg bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D]">
              <button
                type="button"
                onClick={() => setBillingCycle("monthly")}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors duration-150 cursor-pointer ${
                  billingCycle === "monthly"
                    ? "bg-[#123C30] text-[#FFFFFF]"
                    : "text-[#4B5751] dark:text-[#A6B5AD] hover:text-[#161B18] dark:hover:text-[#F2F4F2]"
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle("yearly")}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors duration-150 inline-flex items-center gap-2 cursor-pointer ${
                  billingCycle === "yearly"
                    ? "bg-[#123C30] text-[#FFFFFF]"
                    : "text-[#4B5751] dark:text-[#A6B5AD] hover:text-[#161B18] dark:hover:text-[#F2F4F2]"
                }`}
              >
                <span>Annual</span>
                <span className="text-xs font-semibold text-[#7A5C22] dark:text-[#C6A15B]">
                  2 months free
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Two Plan Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8 max-w-4xl mx-auto items-stretch">
          {/* STARTER */}
          <div className="bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] rounded-[12px] p-6 sm:p-8 flex flex-col justify-between">
            <div className="space-y-6">
              <div className="flex items-center justify-between pb-4 border-b border-[#E6EBE5] dark:border-[#22322D]">
                <h3 className="font-display text-2xl font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                  Starter
                </h3>
                <span className="text-xs font-medium text-[#4B5751] dark:text-[#A6B5AD]">
                  {isOldUser ? "Direct activation" : "7-day free trial"}
                </span>
              </div>

              <div className="space-y-1">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-display text-4xl font-semibold text-[#161B18] dark:text-[#F2F4F2] tabular-nums">
                    ₹{billingCycle === "monthly" ? "499" : "4,990"}
                  </span>
                  <span className="text-sm text-[#4B5751] dark:text-[#A6B5AD]">
                    /{billingCycle === "monthly" ? "month" : "year"}
                  </span>
                </div>
                <p className="text-sm text-[#4B5751] dark:text-[#A6B5AD]">
                  {billingCycle === "yearly"
                    ? "₹415/mo equivalent · Save ₹1,000 annually"
                    : "For solo operators and small teams"}
                </p>
              </div>

              <ul className="space-y-3 text-sm text-[#4B5751] dark:text-[#A6B5AD] pt-2">
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B] shrink-0" />
                  <span>Up to 3 staff members</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B] shrink-0" />
                  <span>Up to 300 appointments per month</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B] shrink-0" />
                  <span>Dedicated booking link and QR code</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B] shrink-0" />
                  <span>Calendar conflict protection</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B] shrink-0" />
                  <span>Customer directory and booking history</span>
                </li>
              </ul>
            </div>

            <div className="pt-8 space-y-2.5">
              <button
                type="button"
                onClick={() => handleGetStarted("starter")}
                className="w-full py-3 px-5 rounded-[10px] bg-[#FAF9F6] dark:bg-[#0E1513] hover:bg-[#123C30] hover:text-[#FFFFFF] dark:hover:bg-[#123C30] border border-[#E6EBE5] dark:border-[#22322D] text-[#161B18] dark:text-[#F2F4F2] text-sm font-medium transition-colors duration-150 cursor-pointer"
              >
                {isOldUser
                  ? `Pay ₹${billingCycle === "monthly" ? "499" : "4,990"} & Activate Starter`
                  : "Start 7-Day Free Trial"}
              </button>
              <p className="text-xs text-center text-[#4B5751] dark:text-[#A6B5AD] tabular-nums">
                {isOldUser
                  ? "Unpauses public booking link immediately"
                  : `Auto-renews at ₹${billingCycle === "monthly" ? "499/mo" : "4,990/yr"} after Day 7`}
              </p>
            </div>
          </div>

          {/* PREMIUM (RECOMMENDED) */}
          <div className="bg-[#FFFFFF] dark:bg-[#141F1C] border-2 border-[#123C30] dark:border-[#C6A15B] rounded-[12px] p-6 sm:p-8 flex flex-col justify-between relative shadow-[0_12px_32px_-16px_rgba(18,60,48,0.14)]">
            <div className="space-y-6">
              <div className="flex items-center justify-between pb-4 border-b border-[#E6EBE5] dark:border-[#22322D]">
                <h3 className="font-display text-2xl font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                  Premium
                </h3>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#C6A15B]/50 text-[#123C30] dark:text-[#C6A15B]">
                  Recommended
                </span>
              </div>

              <div className="space-y-1">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-display text-4xl font-semibold text-[#161B18] dark:text-[#F2F4F2] tabular-nums">
                    ₹{billingCycle === "monthly" ? "999" : "9,990"}
                  </span>
                  <span className="text-sm text-[#4B5751] dark:text-[#A6B5AD]">
                    /{billingCycle === "monthly" ? "month" : "year"}
                  </span>
                </div>
                <p className="text-sm text-[#4B5751] dark:text-[#A6B5AD]">
                  {billingCycle === "yearly"
                    ? "₹832/mo equivalent · Save ₹2,000 annually"
                    : "For established salons, clinics, and multi-staff studios"}
                </p>
              </div>

              <ul className="space-y-3 text-sm text-[#4B5751] dark:text-[#A6B5AD] pt-2">
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B] shrink-0" />
                  <span>Up to 10 staff members with independent hours</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B] shrink-0" />
                  <span className="font-medium text-[#161B18] dark:text-[#F2F4F2]">
                    Unlimited monthly bookings
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B] shrink-0" />
                  <span>Everything in Starter included</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B] shrink-0" />
                  <span>Advanced customer directory with private staff notes</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B] shrink-0" />
                  <span>Priority phone and email support</span>
                </li>
              </ul>
            </div>

            <div className="pt-8 space-y-2.5">
              <button
                type="button"
                onClick={() => handleGetStarted("premium")}
                className="w-full py-3 px-5 rounded-[10px] bg-[#123C30] hover:bg-[#0D2E25] dark:bg-[#FFFFFF] dark:hover:bg-[#FAF9F6] text-[#FFFFFF] dark:text-[#161B18] text-sm font-medium transition-colors duration-150 cursor-pointer"
              >
                {isOldUser
                  ? `Pay ₹${billingCycle === "monthly" ? "999" : "9,990"} & Activate Premium`
                  : "Start 7-Day Free Trial"}
              </button>
              <p className="text-xs text-center text-[#4B5751] dark:text-[#A6B5AD] tabular-nums">
                {isOldUser
                  ? "Unpauses public booking link immediately"
                  : `Auto-renews at ₹${billingCycle === "monthly" ? "999/mo" : "9,990/yr"} after Day 7`}
              </p>
            </div>
          </div>
        </div>

        {/* Comparison Table */}
        <div className="max-w-4xl mx-auto pt-4 space-y-6">
          <h3 className="font-display text-xl sm:text-2xl font-semibold text-center text-[#161B18] dark:text-[#F2F4F2]">
            Compare plan features
          </h3>

          <div className="overflow-x-auto rounded-[12px] border border-[#E6EBE5] dark:border-[#22322D] bg-[#FFFFFF] dark:bg-[#141F1C]">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#FAF9F6] dark:bg-[#0E1513] border-b border-[#E6EBE5] dark:border-[#22322D]">
                  <th className="py-3.5 px-5 font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                    Capability
                  </th>
                  <th className="py-3.5 px-5 font-semibold text-[#161B18] dark:text-[#F2F4F2] text-center">
                    Starter
                  </th>
                  <th className="py-3.5 px-5 font-semibold text-[#123C30] dark:text-[#C6A15B] text-center">
                    Premium
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EBE5] dark:divide-[#22322D]">
                {comparisonFeatures.map((row) => (
                  <tr key={row.name}>
                    <td className="py-3.5 px-5 text-[#161B18] dark:text-[#F2F4F2] font-medium">
                      {row.name}
                    </td>
                    <td className="py-3.5 px-5 text-center text-[#4B5751] dark:text-[#A6B5AD]">
                      {row.starter}
                    </td>
                    <td className="py-3.5 px-5 text-center text-[#123C30] dark:text-[#C6A15B] font-medium">
                      {row.premium}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Trial & Billing Questions */}
        <div className="max-w-3xl mx-auto pt-4 space-y-3">
          {pricingFaqs.map((item, idx) => (
            <div
              key={item.q}
              className="rounded-[10px] border border-[#E6EBE5] dark:border-[#22322D] bg-[#FFFFFF] dark:bg-[#141F1C] overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 text-sm font-semibold text-[#161B18] dark:text-[#F2F4F2] cursor-pointer"
              >
                <span>{item.q}</span>
                <ChevronDown
                  className={`w-4 h-4 text-[#4B5751] dark:text-[#A6B5AD] shrink-0 transition-transform duration-150 ${
                    openFaq === idx ? "rotate-180" : ""
                  }`}
                />
              </button>
              {openFaq === idx && (
                <div className="px-5 pb-4 text-sm text-[#4B5751] dark:text-[#A6B5AD] leading-relaxed border-t border-[#E6EBE5] dark:border-[#22322D] pt-3">
                  {item.a}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
