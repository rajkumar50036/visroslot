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
import {
  doc,
  getDoc,
  setDoc,
  collection,
  query,
  where,
  getDocs,
} from "firebase/firestore";
import { getFirebaseClient } from "@/lib/firebase/client";
import { VisroSlotLogo } from "@/components/brand/VisroSlotLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import JourneyStepIndicator from "@/components/onboarding/JourneyStepIndicator";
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

  useEffect(() => {
    if (rawPlan === "business" || rawPlan === "premium") setSelectedPlan("business");
    if (rawPlan === "professional" || rawPlan === "starter") setSelectedPlan("professional");
    if (rawCycle === "yearly") setBillingCycle("yearly");
    if (rawCycle === "monthly") setBillingCycle("monthly");
  }, [rawPlan, rawCycle]);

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
          fullName:
            uData?.fullName || firebaseUser?.displayName || "Business Owner",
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
            (uData?.trial_expires_at &&
              new Date(uData.trial_expires_at) < new Date())
        );
        setIsOldUser(priorUsage);
        setPhase("gateway_ready");
      } catch {
        if (isMounted) setPhase("gateway_ready");
      }
    });

    return () => {
      isMounted = false;
      unsub();
    };
  }, [router, selectedPlan, billingCycle, searchParams]);

  useEffect(() => {
    if (phase === "gateway_ready" && currentUser && !autoOpenedRef.current) {
      autoOpenedRef.current = true;
      launchPaymentGateway();
    }
  }, [phase, currentUser]);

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
        theme: { color: "#123C30" },
        modal: {
          ondismiss: () => {
            setPhase("gateway_ready");
            setErrorMsg(
              "Payment window was closed. Click below when you are ready to complete confirmation."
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
                  response.razorpay_subscription_id ||
                  orderData.subscriptionId ||
                  null,
                orderId: response.razorpay_order_id || orderData.orderId || null,
                paymentId: response.razorpay_payment_id,
                signature: response.razorpay_signature,
                isTrial: isTrialFlow,
              }),
            });

            const verifyData = await verifyRes.json();
            if (!verifyRes.ok) {
              throw new Error(
                verifyData.error || "Payment verification failed."
              );
            }

            const { db } = getFirebaseClient();
            if (db) {
              const nowIso = new Date().toISOString();
              const expiresAt = new Date(
                Date.now() + 365 * 86400000
              ).toISOString();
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
            desc ||
              "Payment was interrupted. Please retry using UPI or Debit/Credit Card."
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
    <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0E1513] text-[#161B18] dark:text-[#F2F4F2] flex flex-col transition-colors duration-200">
      <header className="w-full border-b border-[#E6EBE5] dark:border-[#22322D] bg-[#FFFFFF] dark:bg-[#0E1513] px-4 sm:px-8 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <VisroSlotLogo size="sm" href="/" />
          <ThemeToggle variant="compact" size="sm" />
        </div>
      </header>

      <JourneyStepIndicator activeStep={3} />

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        {phase === "verification_completed" ? (
          <div className="w-full max-w-lg bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#123C30] dark:border-[#C6A15B] rounded-[12px] p-8 text-center space-y-5 shadow-sm animate-visro-pop">
            <div className="w-14 h-14 rounded-lg bg-[#123C30]/10 dark:bg-[#C6A15B]/15 text-[#123C30] dark:text-[#C6A15B] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                Verification completed
              </h1>
              <p className="text-sm text-[#4B5751] dark:text-[#A6B5AD]">
                Your <strong>{planLabel}</strong> is active. Proceeding to create your business profile and booking page.
              </p>
            </div>

            <Link
              href="/create-business-profile"
              className="w-full py-3 px-5 rounded-[10px] bg-[#123C30] hover:bg-[#0D2E25] text-[#FFFFFF] text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors duration-150"
            >
              <span>Continue to Booking Page Setup</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <div className="w-full max-w-lg bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] rounded-[12px] p-6 sm:p-8 space-y-6 animate-visro-fade-up">
            <div className="flex items-center justify-between border-b border-[#E6EBE5] dark:border-[#22322D] pb-4">
              <div>
                <p className="text-xs font-medium text-[#123C30] dark:text-[#C6A15B]">
                  Confirm payment
                </p>
                <h1 className="font-display text-2xl font-semibold mt-0.5 tabular-nums">
                  {planLabel} ({planPrice})
                </h1>
              </div>
              <div className="w-10 h-10 rounded-lg bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] text-[#123C30] dark:text-[#C6A15B] flex items-center justify-center">
                <CreditCard className="w-5 h-5" />
              </div>
            </div>

            <div className="p-4 rounded-[10px] bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] text-sm space-y-2.5">
              <div className="flex justify-between gap-2">
                <span className="text-[#4B5751] dark:text-[#A6B5AD]">Account</span>
                <span className="font-medium truncate">
                  {currentUser?.email || "Loading..."}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#4B5751] dark:text-[#A6B5AD]">Plan</span>
                <span className="font-semibold text-[#123C30] dark:text-[#C6A15B]">
                  {planLabel} · {billingCycle === "yearly" ? "Annual" : "Monthly"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#4B5751] dark:text-[#A6B5AD]">Billing</span>
                <span className="font-medium">
                  {isOldUser ? "Direct plan activation" : "7-day trial with AutoPay"}
                </span>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3.5 rounded-[10px] bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="button"
              onClick={launchPaymentGateway}
              disabled={phase === "initializing" || phase === "opening_gateway"}
              className="w-full py-3.5 px-5 rounded-[10px] bg-[#123C30] hover:bg-[#0D2E25] dark:bg-[#FFFFFF] dark:hover:bg-[#FAF9F6] text-[#FFFFFF] dark:text-[#161B18] text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer transition-colors duration-150"
            >
              {phase === "initializing" || phase === "opening_gateway" ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Opening Razorpay Checkout...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  <span>Open Payment Gateway</span>
                </>
              )}
            </button>

            <div className="flex items-center justify-between pt-3 border-t border-[#E6EBE5] dark:border-[#22322D] text-xs">
              <Link
                href="/#pricing"
                className="text-[#4B5751] dark:text-[#A6B5AD] hover:text-[#161B18] dark:hover:text-[#F2F4F2] inline-flex items-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Change plan</span>
              </Link>
              <span className="inline-flex items-center gap-1.5 text-[#123C30] dark:text-[#C6A15B] font-medium">
                <ShieldCheck className="w-4 h-4" />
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
        <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0E1513] flex items-center justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-[#123C30]" />
        </div>
      }
    >
      <CheckoutContent />
    </Suspense>
  );
}
