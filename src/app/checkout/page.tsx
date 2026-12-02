"use client";

import React, { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Loader2,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { doc, getDoc, setDoc, collection, query, where, getDocs } from "firebase/firestore";
import { getFirebaseClient } from "@/lib/firebase/client";
import { VisroSlotLogo } from "@/components/brand/VisroSlotLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { getPlatformDisplayHost } from "@/lib/config/domain";

function CheckoutContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawPlan = searchParams.get("plan");
  const rawCycle = searchParams.get("cycle");

  const [selectedPlan, setSelectedPlan] = useState<"professional" | "business">(
    rawPlan === "business" || rawPlan === "premium" ? "business" : "professional"
  );
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">(
    rawCycle === "yearly" ? "yearly" : "monthly"
  );

  const [phase, setPhase] = useState<
    "initializing" | "gateway_ready" | "opening_gateway" | "verification_completed"
  >("initializing");
  const [currentUser, setCurrentUser] = useState<{
    uid: string;
    email: string;
    fullName: string;
    phone: string;
  } | null>(null);
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [isOldUser, setIsOldUser] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const autoOpenedRef = useRef(false);

  // Sync URL params if present
  useEffect(() => {
    if (rawPlan === "business" || rawPlan === "premium") setSelectedPlan("business");
    if (rawPlan === "professional" || rawPlan === "starter") setSelectedPlan("professional");
    if (rawCycle === "yearly") setBillingCycle("yearly");
    if (rawCycle === "monthly") setBillingCycle("monthly");
  }, [rawPlan, rawCycle]);

  // 1. Authenticate & Check User Status
  useEffect(() => {
    let isMounted = true;
    const { auth, db } = getFirebaseClient();
    if (!auth || !db) {
      router.replace("/login");
      return;
    }

    const unsub = auth.onAuthStateChanged(async (firebaseUser) => {
      if (!isMounted) return;
      const cookieUid =
        typeof document !== "undefined"
          ? document.cookie.match(/visroslot_session=([^;]+)/)?.[1] ||
            document.cookie.match(/slotora_session=([^;]+)/)?.[1]
          : null;

      const uid = firebaseUser?.uid || cookieUid;
      if (!uid) {
        router.replace(
          `/login?next=${encodeURIComponent(
            `/checkout?plan=${selectedPlan}&cycle=${billingCycle}`
          )}`
        );
        return;
      }

      try {
        const [userSnap, busSnap] = await Promise.all([
          getDoc(doc(db, "users", uid)),
          getDocs(query(collection(db, "businesses"), where("owner_id", "==", uid))),
        ]);

        if (!isMounted) return;

        const uData = userSnap.exists() ? userSnap.data() : null;
        const userEmail = uData?.email || firebaseUser?.email || "";
        const foundBusId = !busSnap.empty ? busSnap.docs[0].id : null;

        setCurrentUser({
          uid,
          email: userEmail,
          fullName: uData?.fullName || firebaseUser?.displayName || "Business Owner",
          phone: uData?.phone || "",
        });
        setBusinessId(foundBusId);

        const rawSubStatus = String(
          uData?.subscription_status || uData?.subscriptionStatus || ""
        ).toLowerCase();
        const alreadyVerified = Boolean(
          uData?.payment_verified === true ||
            uData?.paymentVerified === true ||
            uData?.lifetime_free === true ||
            ["active", "trialing", "authenticated"].includes(rawSubStatus)
        );

        // If already paid & has business -> dashboard; if paid & no business -> create business link
        if (alreadyVerified && !searchParams.get("repay")) {
          if (foundBusId && uData?.onboarding_complete === true) {
            router.replace("/app/overview");
            return;
          }
          setPhase("verification_completed");
          setTimeout(() => {
            if (isMounted) router.replace("/create-business-profile");
          }, 1200);
          return;
        }

        const priorUsage = Boolean(
          uData?.trial_used === true ||
            (uData?.trial_expires_at && new Date(uData.trial_expires_at) < new Date())
        );
        setIsOldUser(priorUsage);
        setPhase("gateway_ready");
      } catch (e) {
        if (isMounted) setPhase("gateway_ready");
      }
    });

    return () => {
      isMounted = false;
      unsub();
    };
  }, [router, selectedPlan, billingCycle, searchParams]);

  // 2. Automatically open Razorpay Payment Gateway once ready
  useEffect(() => {
    if (phase === "gateway_ready" && currentUser && !autoOpenedRef.current) {
      autoOpenedRef.current = true;
      launchPaymentGateway();
    }
  }, [phase, currentUser]);

  // 3. Background AutoPay mandate status poller
  useEffect(() => {
    if (phase !== "gateway_ready" && phase !== "opening_gateway") return;
    if (!currentUser?.uid) return;

    const timer = setInterval(async () => {
      try {
        const res = await fetch("/api/subscription/sync-mandate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            businessId: businessId || `pending_${currentUser.uid}`,
            userId: currentUser.uid,
          }),
        });
        const data = await res.json();
        if (
          data.verified === true ||
          data.mandateStatus === "AUTHORIZED" ||
          ["active", "trialing", "authenticated"].includes(
            String(data.subscriptionStatus || "").toLowerCase()
          )
        ) {
          clearInterval(timer);
          handleVerificationSuccess();
        }
      } catch {}
    }, 4000);

    return () => clearInterval(timer);
  }, [phase, currentUser?.uid, businessId]);

  const handleVerificationSuccess = () => {
    setPhase("verification_completed");
    setErrorMsg(null);
    setTimeout(() => {
      router.push("/create-business-profile");
    }, 1500);
  };

  const launchPaymentGateway = async () => {
    if (!currentUser) return;
    setErrorMsg(null);
    setPhase("opening_gateway");

    try {
      const res = await fetch("/api/subscription/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: businessId || `pending_${currentUser.uid}`,
          userId: currentUser.uid,
          plan: selectedPlan,
          cycle: billingCycle,
          trial: !isOldUser,
          directPayment: isOldUser,
        }),
      });

      const orderData = await res.json();

      if (
        orderData.alreadySubscribed ||
        (orderData.success && (orderData.isFounder || orderData.isOwner))
      ) {
        handleVerificationSuccess();
        return;
      }

      if (!res.ok || (!orderData.subscriptionId && !orderData.orderId)) {
        throw new Error(
          orderData.error ||
            orderData.details ||
            "Could not start payment gateway. Please try again."
        );
      }

      if (typeof window !== "undefined" && !(window as any).Razorpay) {
        await new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = "https://checkout.razorpay.com/v1/checkout.js";
          script.async = true;
          script.onload = resolve;
          script.onerror = () =>
            reject(new Error("Failed to load Razorpay Checkout SDK."));
          document.body.appendChild(script);
        });
      }

      const RazorpaySDK = (window as any).Razorpay;
      if (!RazorpaySDK) {
        throw new Error("Payment SDK unavailable. Please check your connection.");
      }

      const isTrialFlow = Boolean(orderData.isTrial);
      const callbackUrl =
        typeof window !== "undefined"
          ? `${window.location.origin}/api/subscription/callback?userId=${currentUser.uid}&plan=${selectedPlan}&cycle=${billingCycle}`
          : "https://visroslot.pages.dev/api/subscription/callback";

      const options: any = {
        key: orderData.keyId,
        name: "VISROSLOT",
        image: "/icons/icon-192x192.png",
        callback_url: callbackUrl,
        prefill: {
          name: currentUser.fullName,
          email: currentUser.email,
          contact: currentUser.phone,
        },
        theme: { color: "#046A38" },
        modal: {
          ondismiss: () => {
            setPhase("gateway_ready");
            setErrorMsg(
              "Payment window was closed. Click the button below when you are ready to complete verification."
            );
          },
        },
        handler: async (response: any) => {
          try {
            const verifyRes = await fetch("/api/subscription/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                businessId: businessId || `pending_${currentUser.uid}`,
                userId: currentUser.uid,
                plan: selectedPlan,
                cycle: billingCycle,
                subscriptionId:
                  response.razorpay_subscription_id || orderData.subscriptionId || null,
                orderId: response.razorpay_order_id || orderData.orderId || null,
                paymentId: response.razorpay_payment_id,
                signature: response.razorpay_signature,
                isTrial: isTrialFlow,
              }),
            });

            const verifyData = await verifyRes.json();
            if (!verifyRes.ok) {
              throw new Error(verifyData.error || "Payment verification failed.");
            }

            const { db } = getFirebaseClient();
            if (db) {
              const nowIso = new Date().toISOString();
              const expiresAt = new Date(Date.now() + 365 * 86400000).toISOString();
              await setDoc(
                doc(db, "users", currentUser.uid),
                {
                  plan: selectedPlan,
                  billing_cycle: billingCycle,
                  subscription_status: isTrialFlow ? "trialing" : "active",
                  subscriptionStatus: isTrialFlow ? "TRIALING" : "ACTIVE",
                  payment_verified: true,
                  paymentVerified: true,
                  is_unlimited: selectedPlan === "business",
                  is_trial: isTrialFlow,
                  trial_used: true,
                  subscription_expires_at: expiresAt,
                  updatedAt: nowIso,
                },
                { merge: true }
              );
            }

            handleVerificationSuccess();
          } catch (verErr: any) {
            setPhase("gateway_ready");
            setErrorMsg(verErr.message || "Verification failed. Please retry.");
          }
        },
      };

      if (orderData.subscriptionId) {
        options.subscription_id = orderData.subscriptionId;
      } else if (orderData.orderId) {
        options.order_id = orderData.orderId;
        options.amount = orderData.amount;
      }

      const rzpInstance = new RazorpaySDK(options);
      rzpInstance.on("payment.failed", (resp: any) => {
        const desc = resp.error?.description || "";
        if (desc.toLowerCase().includes("website")) {
          setErrorMsg(
            `Gateway Notice: ${getPlatformDisplayHost()} domain verification pending in Razorpay.`
          );
        } else {
          setErrorMsg(
            desc || "Payment was interrupted. Please retry using UPI or Debit/Credit Card."
          );
        }
        setPhase("gateway_ready");
      });
      rzpInstance.open();
    } catch (err: any) {
      setErrorMsg(err.message || "Could not open payment gateway.");
      setPhase("gateway_ready");
    }
  };

  const planLabel = selectedPlan === "business" ? "Premium Plan" : "Starter Plan";
  const planPrice =
    selectedPlan === "business"
      ? billingCycle === "yearly"
        ? "₹9,990/yr"
        : "₹999/mo"
      : billingCycle === "yearly"
      ? "₹4,990/yr"
      : "₹499/mo";

  return (
    <div className="min-h-screen bg-[#FAF9F3] dark:bg-[#10251D] text-[#10251D] dark:text-[#FFFFFF] flex flex-col justify-between transition-colors duration-200">
      <header className="w-full border-b border-[#D8DED8] dark:border-[#D8DED8]/15 bg-[#F7F6F0]/90 dark:bg-[#10251D]/90 px-4 sm:px-8 py-3.5">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <VisroSlotLogo size="sm" href="/" />
          <ThemeToggle variant="compact" size="sm" />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        {phase === "verification_completed" ? (
          <div className="w-full max-w-lg bg-[#FFFFFF] dark:bg-[#043D2E] border-2 border-[#046A38] rounded-2xl p-8 text-center space-y-5 shadow-xl animate-visro-pop">
            <div className="w-16 h-16 rounded-full bg-[#046A38]/15 dark:bg-[#9EF6B6]/20 text-[#046A38] dark:text-[#9EF6B6] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>

            <div className="space-y-2">
              <span className="inline-block px-3 py-1 rounded-full bg-[#046A38] text-white text-[11px] font-mono font-bold uppercase">
                Verification Completed
              </span>
              <h1 className="font-display text-2xl sm:text-3xl font-black">
                Verification Completed
              </h1>
              <p className="text-xs sm:text-sm text-[#404944] dark:text-[#D8DED8]">
                Your <strong>{planLabel}</strong> is verified. Next step: create your business account and booking link.
              </p>
            </div>

            <Link
              href="/create-business-profile"
              className="w-full py-3.5 px-6 rounded-xl bg-[#046A38] hover:bg-[#03522b] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-md transition-all"
            >
              <span>Create Business Account &amp; Booking Link</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <div className="w-full max-w-lg bg-[#FFFFFF] dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/25 rounded-2xl p-6 sm:p-8 space-y-6 shadow-lg animate-visro-fade-up">
            <div className="flex items-center justify-between border-b border-[#D8DED8] dark:border-[#D8DED8]/15 pb-4">
              <div>
                <span className="text-[11px] font-mono font-bold uppercase text-[#046A38] dark:text-[#9EF6B6]">
                  Payment Gateway
                </span>
                <h1 className="font-display text-xl sm:text-2xl font-black mt-0.5">
                  {planLabel} ({planPrice})
                </h1>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#046A38]/10 text-[#046A38] dark:text-[#9EF6B6] flex items-center justify-center">
                <CreditCard className="w-5 h-5" />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/20 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-[#707974] dark:text-[#A7B9AA]">Account:</span>
                <span className="font-semibold">{currentUser?.email || "Loading..."}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#707974] dark:text-[#A7B9AA]">Selected Plan:</span>
                <span className="font-bold text-[#046A38] dark:text-[#9EF6B6]">
                  {planLabel} • {billingCycle === "yearly" ? "Annual" : "Monthly"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#707974] dark:text-[#A7B9AA]">Activation Mode:</span>
                <span className="font-semibold">
                  {isOldUser ? "Direct Plan Activation" : "7-Day Free Trial + AutoPay"}
                </span>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="button"
              onClick={launchPaymentGateway}
              disabled={phase === "initializing" || phase === "opening_gateway"}
              className="w-full py-3.5 px-6 rounded-xl bg-[#046A38] hover:bg-[#03522b] text-white text-xs sm:text-sm font-bold shadow-md flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer transition-all"
            >
              {phase === "initializing" || phase === "opening_gateway" ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Redirecting to Payment Gateway...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  <span>Open Payment Gateway Now</span>
                </>
              )}
            </button>

            <div className="flex items-center justify-between pt-2 border-t border-[#D8DED8] dark:border-[#D8DED8]/15 text-xs">
              <Link
                href="/#pricing"
                className="text-[#707974] dark:text-[#A7B9AA] hover:text-[#10251D] dark:hover:text-white inline-flex items-center gap-1 font-mono"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Change Plan</span>
              </Link>
              <span className="inline-flex items-center gap-1 text-[11px] text-[#046A38] dark:text-[#9EF6B6] font-mono">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Secured by Razorpay</span>
              </span>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF9F3] dark:bg-[#10251D] flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-[#046A38]" />
        </div>
      }
    >
      <CheckoutContent />
    </Suspense>
  );
}
