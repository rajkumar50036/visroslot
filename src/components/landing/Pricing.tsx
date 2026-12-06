"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronDown,
  Loader2,
  AlertCircle,
  CheckCircle2,
  X,
} from "lucide-react";
import { formatFailedTransactionMessage } from "@/lib/subscription/failureNotice";
import { authFetch } from "@/lib/auth/clientAuthFetch";

declare global {
  interface Window {
    Razorpay?: any;
  }
}

export default function Pricing() {
  const router = useRouter();
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">(
    "monthly"
  );
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [isOldUser, setIsOldUser] = useState(false);
  const [hasActivePlan, setHasActivePlan] = useState(false);
  const [userUid, setUserUid] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string>("");
  const [userPhone, setUserPhone] = useState<string>("");
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [businessName, setBusinessName] = useState<string>("");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // Direct Razorpay Checkout State
  const [activeLoadingPlan, setActiveLoadingPlan] = useState<"professional" | "business" | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [verifiedNotice, setVerifiedNotice] = useState<{
    message: string;
    refundStatusLabel?: string | null;
    isTrial?: boolean;
  } | null>(null);
  const [subSettings, setSubSettings] = useState<any>({
    trialEnabled: true,
    trialDurationDays: 7,
    autoPayEnabled: true,
    starterMonthlyRupees: 499,
    premiumMonthlyRupees: 999,
    starterYearlyRupees: 4990,
    premiumYearlyRupees: 9990,
  });
  const [serverClassification, setServerClassification] = useState<any>(null);
  const autoTriggeredRef = useRef(false);

  useEffect(() => {
    fetch("/api/subscription/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.success && d?.settings) {
          setSubSettings(d.settings);
        }
      })
      .catch(() => {});
  }, []);

  const normalizeContact = (raw?: string | null) => {
    const digits = String(raw || "").replace(/\D/g, "");
    return digits.length >= 10 ? `+91${digits.slice(-10)}` : "";
  };

  useEffect(() => {
    const hasCookie =
      typeof document !== "undefined" &&
      (document.cookie.includes("visroslot_session=") ||
        document.cookie.includes("slotora_session="));

    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const qCycle = sp.get("cycle");
      if (qCycle === "yearly") setBillingCycle("yearly");
    }

    if (!hasCookie) {
      setIsLoggedIn(false);
      setProfileLoaded(true);
      return;
    }

    setIsLoggedIn(true);
    let cookieUid: string | null = null;
    if (typeof document !== "undefined") {
      const m =
        document.cookie.match(/visroslot_session=([^;]+)/) ||
        document.cookie.match(/slotora_session=([^;]+)/);
      if (m) cookieUid = decodeURIComponent(m[1]);
      if (cookieUid) setUserUid(cookieUid);
    }

    let unsub = () => {};
    Promise.all([
      import("@/lib/firebase/client"),
      import("firebase/firestore"),
    ])
      .then(([{ getFirebaseClient }, { doc, getDoc, collection, query, where, getDocs }]) => {
        const { auth, db, isConfigured } = getFirebaseClient();
        if (isConfigured && auth) {
          unsub = auth.onAuthStateChanged(async (user) => {
            if (user) {
              setIsLoggedIn(true);
              setUserUid(user.uid);
              setUserEmail(user.email || "");
              let foundPhone = normalizeContact(user.phoneNumber);
              if (db) {
                try {
                  const uSnap = await getDoc(doc(db, "users", user.uid));
                  if (uSnap.exists()) {
                    const u = uSnap.data();
                    foundPhone =
                      foundPhone ||
                      normalizeContact(u.phone || u.mobile || u.phoneNumber || u.whatsapp);
                    if (
                      u.trial_used ||
                      u.hasUsedTrial ||
                      u.trialClaimedAt ||
                      u.isOldUser ||
                      u.payment_verified ||
                      u.paymentVerified ||
                      u.subscription_status ||
                      u.subscriptionStatus
                    ) {
                      setIsOldUser(true);
                    }
                    const uSubSt = String(
                      u.subscription_status || u.subscriptionStatus || ""
                    ).toLowerCase();
                    if (
                      u.lifetime_free === true ||
                      ["active", "trialing", "authenticated"].includes(uSubSt)
                    ) {
                      setHasActivePlan(true);
                    }
                  }
                  const bSnap = await getDocs(
                    query(collection(db, "businesses"), where("owner_id", "==", user.uid))
                  );
                  if (!bSnap.empty) {
                    const bDoc = bSnap.docs[0];
                    setBusinessId(bDoc.id);
                    const bData = bDoc.data();
                    setBusinessName(bData.name || "");
                    foundPhone =
                      foundPhone ||
                      normalizeContact(bData.phone || bData.whatsapp || bData.owner_phone);
                    if (
                      bData.trial_used ||
                      bData.payment_verified ||
                      bData.lifetime_free ||
                      bData.onboarding_complete ||
                      bData.subscription_status ||
                      bData.subscriptionStatus
                    ) {
                      setIsOldUser(true);
                    }
                  }
                  const sSnap = await getDocs(
                    query(collection(db, "subscriptions"), where("user_id", "==", user.uid))
                  );
                  if (
                    sSnap.docs.some((sd) => {
                      const st = String(sd.data()?.status || sd.data()?.subscriptionStatus || "").toUpperCase();
                      return st && st !== "CREATED" && st !== "PENDING_AUTHORIZATION";
                    })
                  ) {
                    setIsOldUser(true);
                  }
                  if (
                    sSnap.docs.some((sd) => {
                      const d = sd.data();
                      const st = String(d.status || d.subscriptionStatus || "").toLowerCase();
                      if (!["active", "trialing", "authenticated"].includes(st)) return false;
                      return !d.expires_at || new Date(d.expires_at) >= new Date();
                    })
                  ) {
                    setHasActivePlan(true);
                  }
                } catch {}
              }
              if (foundPhone) setUserPhone(foundPhone);
            }
            setProfileLoaded(true);
          });
        } else {
          setProfileLoaded(true);
        }
      })
      .catch(() => setProfileLoaded(true));

    return () => unsub();
  }, []);

  const launchRazorpayFlow = async (
    canonicalPlan: "professional" | "business",
    cycleToUse: "monthly" | "yearly",
    trialMode: boolean
  ) => {
    setActiveLoadingPlan(canonicalPlan);
    setCheckoutError(null);

    const recurringAmt =
      canonicalPlan === "business"
        ? cycleToUse === "yearly"
          ? 9990
          : 999
        : cycleToUse === "yearly"
        ? 4990
        : 499;
    const periodWord = cycleToUse === "yearly" ? "yearly" : "monthly";
    const consentText = `I authorize recurring ${periodWord} payments of ₹${recurringAmt.toLocaleString(
      "en-IN"
    )} after my seven-day free trial. I can cancel AutoPay anytime through my subscription settings.`;

    try {
      if (typeof window !== "undefined" && !window.Razorpay) {
        await new Promise<void>((resolve, reject) => {
          const existing = document.getElementById("razorpay-checkout-js");
          if (existing) existing.remove();
          const script = document.createElement("script");
          script.id = "razorpay-checkout-js";
          script.src = "https://checkout.razorpay.com/v1/checkout.js";
          script.async = true;
          script.onload = () => resolve();
          script.onerror = () => reject(new Error("Could not load Razorpay Checkout SDK."));
          document.body.appendChild(script);
        });
      }

      const activeUid =
        userUid ||
        (typeof document !== "undefined"
          ? decodeURIComponent(
              document.cookie.match(/visroslot_session=([^;]+)/)?.[1] ||
                document.cookie.match(/slotora_session=([^;]+)/)?.[1] ||
                ""
            )
          : "");

      const res = await authFetch("/api/subscription/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: businessId || (activeUid ? `pending_${activeUid}` : undefined),
          userId: activeUid || undefined,
          plan: canonicalPlan,
          cycle: cycleToUse,
          trial: trialMode,
          directPayment: !trialMode,
          allowPlanSwitch: true,
          reauthorizeMandate: true,
          consentAccepted: true,
          consentText,
          customerEmail: userEmail || undefined,
          customerPhone: userPhone || undefined,
        }),
      });

      const orderData = await res.json();
      if (!res.ok) {
        throw new Error(orderData.error || "Failed to initialize Razorpay checkout.");
      }

      if (orderData.alreadySubscribed) {
        setActiveLoadingPlan(null);
        router.push("/app/overview");
        return;
      }

      const RazorpaySDK = window.Razorpay;
      if (!RazorpaySDK) {
        throw new Error("Razorpay Checkout SDK is unavailable.");
      }

      const planLabel =
        canonicalPlan === "business" ? "Premium Business Suite" : "Starter Plan";

      const resolvedPrefillEmail = orderData.prefill?.email || userEmail || "";
      const resolvedPrefillContact =
        normalizeContact(orderData.prefill?.contact) || normalizeContact(userPhone) || "";
      const resolvedPrefillName =
        orderData.prefill?.name || businessName || "VISROSLOT Business Owner";

      const rzpOptions: any = {
        key: orderData.keyId,
        name: "VISROSLOT",
        description: orderData.isTrial
          ? `${planLabel} • 7-Day Free Trial`
          : `${planLabel} (${cycleToUse})`,
        image: "/assets/visroslot-circle-logo.png",
        prefill: {
          name: resolvedPrefillName,
          email: resolvedPrefillEmail,
          contact: resolvedPrefillContact,
          ...(resolvedPrefillEmail && resolvedPrefillContact ? { method: "upi" } : {}),
        },
        config: {
          display: {
            blocks: {
              upi_qr: {
                name: "Pay via UPI QR / AutoPay",
                instruments: [{ method: "upi" }],
              },
            },
            sequence: ["block.upi_qr"],
            preferences: {
              show_default_blocks: true,
            },
          },
        },
        theme: { color: "#046A38" },
        modal: {
          ondismiss: () => setActiveLoadingPlan(null),
        },
        handler: async (response: any) => {
          try {
            setActiveLoadingPlan(canonicalPlan);
            const verifyRes = await authFetch("/api/subscription/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                businessId: businessId || (activeUid ? `pending_${activeUid}` : undefined),
                userId: activeUid || undefined,
                plan: canonicalPlan,
                cycle: cycleToUse,
                isTrial: Boolean(orderData.isTrial),
                subscriptionId:
                  response.razorpay_subscription_id || orderData.subscriptionId || null,
                orderId: response.razorpay_order_id || orderData.orderId || null,
                paymentId: response.razorpay_payment_id,
                signature: response.razorpay_signature,
                consentAccepted: Boolean(orderData.isTrial),
                consentText: orderData.isTrial ? consentText : undefined,
              }),
            });

            const verifyData = await verifyRes.json();
            if (!verifyRes.ok) {
              throw new Error(verifyData.error || "Payment verification failed on server.");
            }

            setVerifiedNotice({
              message: verifyData.message || "Subscription verified and active.",
              refundStatusLabel: verifyData.refundStatusLabel || null,
              isTrial: Boolean(verifyData.isTrial),
            });

            setTimeout(() => {
              router.push(businessId ? "/app/overview" : "/onboarding");
            }, 1400);
          } catch (vErr: any) {
            const isTrialSetup = Boolean(orderData.isTrial) && !isOldUser;
            if (isTrialSetup && response?.razorpay_payment_id) {
              authFetch("/api/subscription/refund-token", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  paymentId: response.razorpay_payment_id,
                  businessId: businessId || undefined,
                  userId: activeUid || undefined,
                  subscriptionId:
                    response.razorpay_subscription_id || orderData.subscriptionId || undefined,
                }),
              }).catch(() => {});
            }
            setCheckoutError(
              formatFailedTransactionMessage({
                baseReason: vErr?.message || "Could not verify Razorpay payment.",
                isNewUserAutoPayTrial: isTrialSetup,
              })
            );
          } finally {
            setActiveLoadingPlan(null);
          }
        },
      };

      if (orderData.subscriptionId && orderData.isTrial) {
        rzpOptions.subscription_id = orderData.subscriptionId;
      } else if (orderData.orderId) {
        rzpOptions.order_id = orderData.orderId;
        rzpOptions.amount = orderData.amount;
        rzpOptions.currency = "INR";
      }

      const instance = new RazorpaySDK(rzpOptions);
      instance.on("payment.failed", (resp: any) => {
        const isTrialSetup = Boolean(orderData.isTrial) && !isOldUser;
        const failedPaymentId = resp?.error?.metadata?.payment_id;
        if (isTrialSetup && failedPaymentId) {
          authFetch("/api/subscription/refund-token", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              paymentId: failedPaymentId,
              businessId: businessId || undefined,
              userId: activeUid || undefined,
              subscriptionId: orderData.subscriptionId || undefined,
            }),
          }).catch(() => {});
        }
        setCheckoutError(
          formatFailedTransactionMessage({
            baseReason:
              resp?.error?.description ||
              "Transaction could not be completed.",
            isNewUserAutoPayTrial: isTrialSetup,
          })
        );
        setActiveLoadingPlan(null);
      });
      instance.open();
    } catch (err: any) {
      setCheckoutError(err.message || "Unable to open Razorpay Checkout.");
      setActiveLoadingPlan(null);
    }
  };

  const handleGetStarted = (
    plan: "starter" | "premium" | "professional" | "business"
  ) => {
    const canonicalPlan: "professional" | "business" =
      plan === "premium" || plan === "business" ? "business" : "professional";

    const hasSession =
      typeof document !== "undefined" &&
      (document.cookie.includes("visroslot_session=") ||
        document.cookie.includes("slotora_session="));

      if (!hasSession && !isLoggedIn) {
      router.push(
        `/login?next=${encodeURIComponent(
          `/pricing?plan=${canonicalPlan}&cycle=${billingCycle}`
        )}`
      );
      return;
    }

    openTwoStepOrDirectModal(canonicalPlan, billingCycle);
  };

  const openTwoStepOrDirectModal = async (
    canonicalPlan: "professional" | "business",
    cycleToUse: "monthly" | "yearly"
  ) => {
    setCheckoutError(null);
    setActiveLoadingPlan(canonicalPlan);
    let cls = serverClassification;
    try {
      const cRes = await authFetch(
        `/api/subscription/classify?plan=${encodeURIComponent(canonicalPlan)}&cycle=${encodeURIComponent(cycleToUse)}`
      );
      if (cRes.ok) {
        cls = await cRes.json();
        setServerClassification(cls);
        if (cls?.isExistingCustomer) setIsOldUser(true);
        if (cls?.settings) setSubSettings(cls.settings);
      }
    } catch {
      // Fall back to client state if classify call drops cleanly
    }

    const eligibleTrial =
      !isOldUser &&
      (cls?.trialEligible ?? true) &&
      (cls?.settings?.trialEnabled ?? subSettings?.trialEnabled ?? true);

    // Go straight to Razorpay payment gateway with zero intermediate form step
    await launchRazorpayFlow(canonicalPlan, cycleToUse, eligibleTrial);
  };

  // Auto-launch Razorpay directly when returning from /login?next=/pricing?plan=...
  useEffect(() => {
    if (
      autoTriggeredRef.current ||
      !isLoggedIn ||
      !profileLoaded ||
      typeof window === "undefined"
    ) {
      return;
    }

    const sp = new URLSearchParams(window.location.search);
    const p = sp.get("plan");
    if (p) {
      autoTriggeredRef.current = true;
      const c = sp.get("cycle") === "yearly" ? "yearly" : "monthly";
      setBillingCycle(c);
      const canonicalPlan: "professional" | "business" =
        p === "business" || p === "premium" ? "business" : "professional";
      openTwoStepOrDirectModal(canonicalPlan, c);
    }
  }, [isLoggedIn, profileLoaded, hasActivePlan]);

  const comparisonFeatures = [
    {
      name: "Plan focus",
      starter: "Book & manage appointments",
      premium: "Manage the entire business",
    },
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
      name: "Appointment calendar & break setup",
      starter: "Included",
      premium: "Included",
    },
    {
      name: "Customer directory & visit history",
      starter: "Included",
      premium: "Included",
    },
    {
      name: "Advanced CRM (private notes, tags & merge)",
      starter: "—",
      premium: "Included",
    },
    {
      name: "Analytics & revenue reports",
      starter: "Basic summary",
      premium: "Revenue, no-show & CSV / PDF export",
    },
    {
      name: "Staff-wise performance dashboard",
      starter: "—",
      premium: "Included",
    },
    {
      name: "Automated appointment reminders & follow-ups",
      starter: "—",
      premium: "Included",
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
      className="py-20 sm:py-28 bg-[#F8FAF8] dark:bg-[#0E1513] text-[#202923] dark:text-[#F2F4F2] border-b border-[#E8EDE9] dark:border-[#22322D] transition-colors duration-200"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
        {/* Header & Billing Cycle */}
        <div className="text-center space-y-4 max-w-2xl mx-auto">
          <p className="text-sm font-medium text-[#046A38] dark:text-[#C6A15B]">
            Pricing
          </p>
          <h2 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-semibold tracking-[-0.02em] leading-[1.12] text-[#202923] dark:text-[#F2F4F2]">
            Clear plans built for growing teams.
          </h2>
          <p className="text-[15px] sm:text-[17px] text-[#66736A] dark:text-[#A6B5AD] leading-[1.6]">
            {isOldUser || !(subSettings?.trialEnabled ?? true)
              ? "Select a monthly subscription plan tailored to your business."
              : `Start with a ${subSettings?.trialDurationDays || 7}-day free trial for eligible new customers. Monthly AutoPay billing begins on Day ${(subSettings?.trialDurationDays || 7) + 1}.`}
          </p>

          <div className="pt-2 flex items-center justify-center">
            <div className="inline-flex items-center p-1 rounded-lg bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E8EDE9] dark:border-[#22322D]">
              <button
                type="button"
                onClick={() => setBillingCycle("monthly")}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors duration-150 cursor-pointer ${
                  billingCycle === "monthly"
                    ? "bg-[#046A38] text-[#FFFFFF]"
                    : "text-[#66736A] dark:text-[#A6B5AD] hover:text-[#202923] dark:hover:text-[#F2F4F2]"
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle("yearly")}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors duration-150 inline-flex items-center gap-2 cursor-pointer ${
                  billingCycle === "yearly"
                    ? "bg-[#046A38] text-[#FFFFFF]"
                    : "text-[#66736A] dark:text-[#A6B5AD] hover:text-[#202923] dark:hover:text-[#F2F4F2]"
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
          <div className="bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E8EDE9] dark:border-[#22322D] rounded-[12px] p-6 sm:p-8 flex flex-col justify-between">
            <div className="space-y-6">
              <div className="flex items-center justify-between pb-4 border-b border-[#E8EDE9] dark:border-[#22322D]">
                <h3 className="font-display text-2xl font-semibold text-[#202923] dark:text-[#F2F4F2]">
                  Starter
                </h3>
                <span className="text-xs font-medium text-[#66736A] dark:text-[#A6B5AD]">
                  {isOldUser || !(subSettings?.trialEnabled ?? true) ? "Monthly AutoPay" : `${subSettings?.trialDurationDays || 7}-day free trial`}
                </span>
              </div>

              <div className="space-y-1">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-display text-4xl font-semibold text-[#202923] dark:text-[#F2F4F2] tabular-nums">
                    ₹{billingCycle === "monthly" ? (Number(subSettings?.starterMonthlyRupees) || 499).toLocaleString("en-IN") : (Number(subSettings?.starterYearlyRupees) || 4990).toLocaleString("en-IN")}
                  </span>
                  <span className="text-sm text-[#66736A] dark:text-[#A6B5AD]">
                    /{billingCycle === "monthly" ? "month" : "year"}
                  </span>
                </div>
                <p className="text-sm text-[#66736A] dark:text-[#A6B5AD]">
                  {billingCycle === "yearly"
                    ? "₹415/mo equivalent · Save ₹1,000 annually"
                    : "Book & manage appointments · Solo operators & small teams"}
                </p>
              </div>

              <ul className="space-y-3 text-sm text-[#66736A] dark:text-[#A6B5AD] pt-2">
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>Up to 3 staff members</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>300 bookings per month</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>Public booking link &amp; QR code</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>Appointment calendar &amp; break management</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>Customer directory &amp; visit history</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>Basic analytics summary &amp; email/phone support</span>
                </li>
              </ul>
            </div>

            <div className="pt-8 space-y-2.5">
              <button
                type="button"
                disabled={activeLoadingPlan !== null}
                onClick={() => handleGetStarted("starter")}
                className="w-full py-3 px-5 rounded-[10px] bg-[#F8FAF8] dark:bg-[#0E1513] hover:bg-[#046A38] hover:text-[#FFFFFF] dark:hover:bg-[#046A38] border border-[#E8EDE9] dark:border-[#22322D] text-[#202923] dark:text-[#F2F4F2] text-sm font-medium transition-colors duration-150 cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {activeLoadingPlan === "professional" ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Opening Razorpay...</span>
                  </>
                ) : isOldUser || !(subSettings?.trialEnabled ?? true) ? (
                  `Continue with Starter — ₹${billingCycle === "monthly" ? (Number(subSettings?.starterMonthlyRupees) || 499).toLocaleString("en-IN") : (Number(subSettings?.starterYearlyRupees) || 4990).toLocaleString("en-IN")}`
                ) : (
                  `Start ${subSettings?.trialDurationDays || 7}-Day Free Trial`
                )}
              </button>
            </div>
          </div>

          {/* PREMIUM (RECOMMENDED) */}
          <div className="bg-[#FFFFFF] dark:bg-[#141F1C] border-2 border-[#046A38] dark:border-[#C6A15B] rounded-[12px] p-6 sm:p-8 flex flex-col justify-between relative shadow-[0_12px_32px_-16px_rgba(4,106,56,0.14)]">
            <div className="space-y-6">
              <div className="flex items-center justify-between pb-4 border-b border-[#E8EDE9] dark:border-[#22322D]">
                <h3 className="font-display text-2xl font-semibold text-[#202923] dark:text-[#F2F4F2]">
                  Premium
                </h3>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-[#F8FAF8] dark:bg-[#0E1513] border border-[#C6A15B]/50 text-[#046A38] dark:text-[#C6A15B]">
                  Recommended
                </span>
              </div>

              <div className="space-y-1">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-display text-4xl font-semibold text-[#202923] dark:text-[#F2F4F2] tabular-nums">
                    ₹{billingCycle === "monthly" ? (Number(subSettings?.premiumMonthlyRupees) || 999).toLocaleString("en-IN") : (Number(subSettings?.premiumYearlyRupees) || 9990).toLocaleString("en-IN")}
                  </span>
                  <span className="text-sm text-[#66736A] dark:text-[#A6B5AD]">
                    /{billingCycle === "monthly" ? "month" : "year"}
                  </span>
                </div>
                <p className="text-sm text-[#66736A] dark:text-[#A6B5AD]">
                  {billingCycle === "yearly"
                    ? "₹832/mo equivalent · Save ₹2,000 annually"
                    : "Manage the entire business · Salons, clinics & multi-staff teams"}
                </p>
              </div>

              <ul className="space-y-3 text-sm text-[#66736A] dark:text-[#A6B5AD] pt-2">
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span className="font-medium text-[#202923] dark:text-[#F2F4F2]">
                    Up to 10 staff members &amp; unlimited bookings
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>Everything in Starter included</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>Staff-wise performance &amp; workload dashboard</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>Advanced CRM (private staff notes, tags &amp; merge)</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>Revenue, cancellation &amp; no-show reports + CSV/PDF export</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>Automated appointment reminders, follow-ups &amp; priority support</span>
                </li>
              </ul>
            </div>

            <div className="pt-8 space-y-2.5">
              <button
                type="button"
                disabled={activeLoadingPlan !== null}
                onClick={() => handleGetStarted("premium")}
                className="w-full py-3 px-5 rounded-[10px] bg-[#046A38] hover:bg-[#034D2B] dark:bg-[#FFFFFF] dark:hover:bg-[#F8FAF8] text-[#FFFFFF] dark:text-[#202923] text-sm font-medium transition-colors duration-150 cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {activeLoadingPlan === "business" ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Opening Razorpay...</span>
                  </>
                ) : isOldUser || !(subSettings?.trialEnabled ?? true) ? (
                  `Continue with Premium — ₹${billingCycle === "monthly" ? (Number(subSettings?.premiumMonthlyRupees) || 999).toLocaleString("en-IN") : (Number(subSettings?.premiumYearlyRupees) || 9990).toLocaleString("en-IN")}`
                ) : (
                  `Start ${subSettings?.trialDurationDays || 7}-Day Free Trial`
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Comparison Table */}
        <div className="max-w-4xl mx-auto pt-4 space-y-6">
          <h3 className="font-display text-xl sm:text-2xl font-semibold text-center text-[#202923] dark:text-[#F2F4F2]">
            Compare plan features
          </h3>

          <div className="overflow-x-auto rounded-[12px] border border-[#E8EDE9] dark:border-[#22322D] bg-[#FFFFFF] dark:bg-[#141F1C]">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#F8FAF8] dark:bg-[#0E1513] border-b border-[#E8EDE9] dark:border-[#22322D]">
                  <th className="py-3.5 px-5 font-semibold text-[#202923] dark:text-[#F2F4F2]">
                    Capability
                  </th>
                  <th className="py-3.5 px-5 font-semibold text-[#202923] dark:text-[#F2F4F2] text-center">
                    Starter
                  </th>
                  <th className="py-3.5 px-5 font-semibold text-[#046A38] dark:text-[#C6A15B] text-center">
                    Premium
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EDE9] dark:divide-[#22322D]">
                {comparisonFeatures.map((row) => (
                  <tr key={row.name}>
                    <td className="py-3.5 px-5 text-[#202923] dark:text-[#F2F4F2] font-medium">
                      {row.name}
                    </td>
                    <td className="py-3.5 px-5 text-center text-[#66736A] dark:text-[#A6B5AD]">
                      {row.starter}
                    </td>
                    <td className="py-3.5 px-5 text-center text-[#046A38] dark:text-[#C6A15B] font-medium">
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
              className="rounded-[10px] border border-[#E8EDE9] dark:border-[#22322D] bg-[#FFFFFF] dark:bg-[#141F1C] overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={openFaq === idx}
                onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 text-sm font-semibold text-[#202923] dark:text-[#F2F4F2] cursor-pointer"
              >
                <span>{item.q}</span>
                <ChevronDown
                  className={`w-4 h-4 text-[#66736A] dark:text-[#A6B5AD] shrink-0 transition-transform duration-150 ${
                    openFaq === idx ? "rotate-180" : ""
                  }`}
                />
              </button>
              <div
                className={
                  openFaq === idx
                    ? "px-5 pb-4 text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed border-t border-[#E8EDE9] dark:border-[#22322D] pt-3"
                    : "hidden"
                }
              >
                {item.a}
              </div>
            </div>
          ))}
        </div>
      </div>

      {checkoutError && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs leading-relaxed shadow-lg flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="flex-1">{checkoutError}</span>
          <button
            type="button"
            onClick={() => setCheckoutError(null)}
            className="text-rose-700 hover:text-rose-950 cursor-pointer shrink-0"
            aria-label="Dismiss payment message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {verifiedNotice && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#141F1C] border border-[#E8EDE9] rounded-xl p-6 max-w-sm w-full space-y-3 shadow-xl">
            <div className="flex items-center gap-2 text-[#046A38] dark:text-[#C6A15B] font-semibold">
              <CheckCircle2 className="w-5 h-5" />
              <span>{verifiedNotice.isTrial ? "7-Day Trial Activated" : "Plan Activated"}</span>
            </div>
            <p className="text-sm text-[#66736A] dark:text-[#A6B5AD]">{verifiedNotice.message}</p>
            <div className="text-xs text-[#66736A] dark:text-[#A6B5AD]">
              Redirecting to your workspace setup...
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
