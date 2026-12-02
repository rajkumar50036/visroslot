"use client";

import React, { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  CreditCard,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  AlertCircle,
  Smartphone,
  Phone,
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
import { VisroSlotLogo, VISRO_PHONE, VISRO_PHONE_TEL } from "@/components/brand/VisroSlotLogo";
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
    "loading_qr" | "qr_ready" | "opening_modal" | "verification_completed"
  >("loading_qr");
  const [currentUser, setCurrentUser] = useState<{
    uid: string;
    email: string;
    fullName: string;
    phone: string;
  } | null>(null);
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [isOldUser, setIsOldUser] = useState(false);

  const [orderInfo, setOrderInfo] = useState<{
    keyId: string;
    subscriptionId: string | null;
    orderId: string | null;
    amount: number;
    isTrial: boolean;
    qrCodeId: string | null;
    qrImageUrl: string | null;
    qrPaymentAmount: number;
    shortUrl: string | null;
  } | null>(null);

  const [contactInput, setContactInput] = useState("");
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const initCalledRef = useRef(false);

  useEffect(() => {
    if (rawPlan === "business" || rawPlan === "premium") setSelectedPlan("business");
    if (rawPlan === "professional" || rawPlan === "starter") setSelectedPlan("professional");
    if (rawCycle === "yearly") setBillingCycle("yearly");
    if (rawCycle === "monthly") setBillingCycle("monthly");
  }, [rawPlan, rawCycle]);

  // 1. Authenticate user & inspect subscription status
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
        const savedPhone = String(uData?.phone || "").replace(/\D/g, "").slice(-10);

        setCurrentUser({
          uid,
          email: userEmail,
          fullName: uData?.fullName || firebaseUser?.displayName || "Business Owner",
          phone: savedPhone,
        });
        if (savedPhone.length === 10) {
          setContactInput(savedPhone);
        }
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
            (uData?.trial_expires_at && new Date(uData.trial_expires_at) < new Date())
        );
        setIsOldUser(priorUsage);

        if (!initCalledRef.current) {
          initCalledRef.current = true;
          initializeDirectQR(uid, foundBusId, priorUsage);
        }
      } catch {
        if (isMounted) setPhase("qr_ready");
      }
    });

    return () => {
      isMounted = false;
      unsub();
    };
  }, [router, selectedPlan, billingCycle, searchParams]);

  // 2. Initialize Order + Direct Razorpay UPI QR Code on Server (NO popup blocker!)
  const initializeDirectQR = async (
    uid: string,
    busId: string | null,
    oldUserFlag: boolean
  ) => {
    setErrorMsg(null);
    setPhase("loading_qr");
    try {
      const res = await fetch("/api/subscription/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: busId || `pending_${uid}`,
          userId: uid,
          plan: selectedPlan,
          cycle: billingCycle,
          trial: !oldUserFlag,
          directPayment: oldUserFlag,
        }),
      });

      const data = await res.json();
      if (
        data.alreadySubscribed ||
        (data.success && (data.isFounder || data.isOwner))
      ) {
        handleVerificationSuccess();
        return;
      }

      if (!res.ok) {
        throw new Error(
          data.error || data.details || "Could not generate payment QR."
        );
      }

      setOrderInfo({
        keyId: data.keyId,
        subscriptionId: data.subscriptionId || null,
        orderId: data.orderId || null,
        amount: Number(data.amount || 0),
        isTrial: Boolean(data.isTrial),
        qrCodeId: data.qrCodeId || null,
        qrImageUrl: data.qrImageUrl || null,
        qrPaymentAmount: Number(data.qrPaymentAmount || 200),
        shortUrl: data.shortUrl || null,
      });
      setPhase("qr_ready");
    } catch (err: any) {
      setErrorMsg(err.message || "Could not initialize UPI QR scanner.");
      setPhase("qr_ready");
    }
  };

  // 3. Poll every 3.5s for UPI QR Scan completion or AutoPay Mandate verification
  useEffect(() => {
    if (phase !== "qr_ready" && phase !== "opening_modal") return;
    if (!currentUser?.uid) return;

    const timer = setInterval(async () => {
      try {
        const res = await fetch("/api/subscription/sync-mandate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            businessId: businessId || `pending_${currentUser.uid}`,
            userId: currentUser.uid,
            qrCodeId: orderInfo?.qrCodeId || undefined,
            plan: selectedPlan,
            cycle: billingCycle,
            isTrial: orderInfo ? orderInfo.isTrial : !isOldUser,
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
    }, 3500);

    return () => clearInterval(timer);
  }, [phase, currentUser?.uid, businessId, orderInfo, selectedPlan, billingCycle, isOldUser]);

  const handleManualCheck = async () => {
    if (!currentUser?.uid) return;
    setCheckingStatus(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/subscription/sync-mandate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: businessId || `pending_${currentUser.uid}`,
          userId: currentUser.uid,
          qrCodeId: orderInfo?.qrCodeId || undefined,
          plan: selectedPlan,
          cycle: billingCycle,
          isTrial: orderInfo ? orderInfo.isTrial : !isOldUser,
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
        handleVerificationSuccess();
      } else {
        setErrorMsg(
          "Payment has not been received yet. Scan the QR code with any UPI app and click verify again."
        );
      }
    } catch {
      setErrorMsg("Unable to check payment status right now. Please try again.");
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleVerificationSuccess = () => {
    setPhase("verification_completed");
    setErrorMsg(null);
    setTimeout(() => {
      router.push("/create-business-profile?verified=true");
    }, 1400);
  };

  // Optional Razorpay Standard Checkout (Forced direct UPI QR view when mobile is present)
  const openRazorpayUpiModal = async () => {
    if (!currentUser || !orderInfo) return;
    const digits = (contactInput || currentUser.phone).replace(/\D/g, "").slice(-10);
    if (digits.length !== 10) {
      setErrorMsg("Enter your 10-digit mobile number first to open Razorpay card/UPI modal, or scan the QR code above directly.");
      return;
    }

    setErrorMsg(null);
    setPhase("opening_modal");

    try {
      const { db } = getFirebaseClient();
      if (db && digits !== currentUser.phone) {
        setDoc(doc(db, "users", currentUser.uid), { phone: digits }, { merge: true }).catch(() => {});
      }

      if (typeof window !== "undefined" && !(window as any).Razorpay) {
        await new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = "https://checkout.razorpay.com/v1/checkout.js";
          script.async = true;
          script.onload = resolve;
          script.onerror = () => reject(new Error("Failed to load Razorpay SDK."));
          document.body.appendChild(script);
        });
      }

      const RazorpaySDK = (window as any).Razorpay;
      if (!RazorpaySDK) throw new Error("Payment SDK unavailable.");

      const callbackUrl =
        typeof window !== "undefined"
          ? `${window.location.origin}/api/subscription/callback?userId=${currentUser.uid}&plan=${selectedPlan}&cycle=${billingCycle}`
          : "https://visroslot.pages.dev/api/subscription/callback";

      const options: any = {
        key: orderInfo.keyId,
        name: "VISROSLOT",
        image: "/icons/icon-192x192.png",
        callback_url: callbackUrl,
        prefill: {
          name: currentUser.fullName,
          email: currentUser.email,
          contact: digits,
          method: "upi",
        },
        readonly: {
          contact: true,
          email: true,
        },
        config: {
          display: {
            blocks: {
              upi_qr: {
                name: "Scan & Pay with UPI QR",
                instruments: [
                  {
                    method: "upi",
                    flows: ["qr", "intent", "collect"],
                  },
                ],
              },
            },
            sequence: ["block.upi_qr"],
            preferences: {
              show_default_blocks: true,
            },
          },
        },
        theme: { color: "#123C30" },
        modal: {
          ondismiss: () => {
            setPhase("qr_ready");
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
                  response.razorpay_subscription_id || orderInfo.subscriptionId || null,
                orderId: response.razorpay_order_id || orderInfo.orderId || null,
                paymentId: response.razorpay_payment_id,
                signature: response.razorpay_signature,
                isTrial: orderInfo.isTrial,
              }),
            });
            const verifyData = await verifyRes.json();
            if (!verifyRes.ok) throw new Error(verifyData.error || "Verification failed.");
            handleVerificationSuccess();
          } catch (verErr: any) {
            setPhase("qr_ready");
            setErrorMsg(verErr.message || "Verification failed.");
          }
        },
      };

      if (orderInfo.subscriptionId) {
        options.subscription_id = orderInfo.subscriptionId;
      } else if (orderInfo.orderId) {
        options.order_id = orderInfo.orderId;
        options.amount = orderInfo.amount || orderInfo.qrPaymentAmount;
      }

      const rzp = new RazorpaySDK(options);
      rzp.on("payment.failed", (resp: any) => {
        const desc = resp.error?.description || "";
        setErrorMsg(
          desc.toLowerCase().includes("website")
            ? `Gateway Notice: ${getPlatformDisplayHost()} verification pending.`
            : desc || "Payment interrupted. Please scan the UPI QR or retry."
        );
        setPhase("qr_ready");
      });
      rzp.open();
    } catch (err: any) {
      setErrorMsg(err.message || "Unable to open Razorpay modal.");
      setPhase("qr_ready");
    }
  };

  const planLabel = selectedPlan === "business" ? "Premium Plan" : "Starter Plan";
  const recurringPrice =
    selectedPlan === "business"
      ? billingCycle === "yearly"
        ? "₹9,990/year"
        : "₹999/month"
      : billingCycle === "yearly"
      ? "₹4,990/year"
      : "₹499/month";

  const payTodayRupees = orderInfo
    ? Math.round((orderInfo.qrPaymentAmount || 200) / 100)
    : isOldUser
    ? selectedPlan === "business"
      ? billingCycle === "yearly"
        ? 9990
        : 999
      : billingCycle === "yearly"
      ? 4990
      : 499
    : 2;

  const planFeatures =
    selectedPlan === "business"
      ? [
          "Up to 10 staff members with independent schedules",
          "Unlimited monthly client appointments",
          "Dedicated public booking URL and printable QR code",
          "Customer directory with private staff notes",
          "Priority phone and email support",
        ]
      : [
          "Up to 3 staff members with independent schedules",
          "Up to 300 appointments per month",
          "Dedicated public booking URL and printable QR code",
          "Real-time conflict protection",
          "Customer directory and appointment history",
        ];

  return (
    <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0E1513] text-[#161B18] dark:text-[#F2F4F2] flex flex-col transition-colors duration-200">
      <header className="w-full border-b border-[#E6EBE5] dark:border-[#22322D] bg-[#FFFFFF] dark:bg-[#0E1513] px-4 sm:px-8 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <VisroSlotLogo size="sm" href="/" />
          <ThemeToggle variant="compact" size="sm" />
        </div>
      </header>

      <JourneyStepIndicator activeStep={3} />

      <main className="flex-1 py-8 sm:py-12 px-4 sm:px-6 lg:px-8">
        {phase === "verification_completed" ? (
          <div className="max-w-lg mx-auto bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#123C30] dark:border-[#C6A15B] rounded-[12px] p-8 text-center space-y-5 shadow-sm animate-visro-pop my-12">
            <div className="w-14 h-14 rounded-lg bg-[#123C30]/10 dark:bg-[#C6A15B]/15 text-[#123C30] dark:text-[#C6A15B] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <h1 className="font-display text-2xl sm:text-3xl font-semibold">
                Verification completed
              </h1>
              <p className="text-sm text-[#4B5751] dark:text-[#A6B5AD]">
                Your <strong>{planLabel}</strong> is active. Proceeding to create your business profile and booking link.
              </p>
            </div>

            <Link
              href="/create-business-profile?verified=true"
              className="w-full py-3 px-5 rounded-[10px] bg-[#123C30] hover:bg-[#0D2E25] text-[#FFFFFF] text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors duration-150"
            >
              <span>Create Business Account &amp; Booking Link</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* LEFT COLUMN: Direct UPI QR Scanner */}
            <div className="lg:col-span-6 bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] rounded-[12px] p-6 sm:p-8 space-y-6">
              <div className="flex items-center justify-between border-b border-[#E6EBE5] dark:border-[#22322D] pb-4">
                <div>
                  <p className="text-xs font-semibold text-[#123C30] dark:text-[#C6A15B]">
                    Direct UPI QR Payment
                  </p>
                  <h1 className="font-display text-2xl font-semibold mt-0.5 tabular-nums">
                    Scan &amp; Pay ₹{payTodayRupees}
                  </h1>
                </div>
                <div className="w-10 h-10 rounded-lg bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] text-[#123C30] dark:text-[#C6A15B] flex items-center justify-center">
                  <QrCode className="w-5 h-5" />
                </div>
              </div>

              {phase === "loading_qr" ? (
                <div className="py-14 flex flex-col items-center justify-center gap-3 text-center">
                  <Loader2 className="w-7 h-7 animate-spin text-[#123C30] dark:text-[#C6A15B]" />
                  <span className="text-sm text-[#4B5751] dark:text-[#A6B5AD]">
                    Generating live Razorpay UPI QR scanner...
                  </span>
                </div>
              ) : orderInfo?.qrImageUrl ? (
                <div className="space-y-5 text-center">
                  {/* Live Razorpay Official UPI QR Image */}
                  <div className="inline-block p-3 rounded-[12px] bg-[#FFFFFF] border border-[#E6EBE5] shadow-sm">
                    <img
                      src={orderInfo.qrImageUrl}
                      alt="VISROSLOT UPI QR Code Scanner"
                      className="w-60 h-60 sm:w-64 sm:h-64 object-contain mx-auto rounded-lg"
                    />
                  </div>

                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                      Scan with Google Pay, PhonePe, Paytm, or BHIM
                    </p>
                    <p className="text-xs text-[#4B5751] dark:text-[#A6B5AD]">
                      Checking payment status automatically every 3 seconds...
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleManualCheck}
                    disabled={checkingStatus}
                    className="w-full py-3 px-5 rounded-[10px] bg-[#123C30] hover:bg-[#0D2E25] dark:bg-[#FFFFFF] dark:hover:bg-[#FAF9F6] text-[#FFFFFF] dark:text-[#161B18] text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer transition-colors duration-150"
                  >
                    {checkingStatus ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Checking payment...</span>
                      </>
                    ) : (
                      <>
                        <RefreshCw className="w-4 h-4" />
                        <span>I&apos;ve Paid — Verify Now</span>
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 rounded-[10px] bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] text-sm space-y-3">
                    <p className="font-medium text-[#161B18] dark:text-[#F2F4F2]">
                      Enter your 10-digit mobile number to open the direct UPI QR scanner:
                    </p>
                    <p className="text-xs text-[#4B5751] dark:text-[#A6B5AD]">
                      Saved automatically to your account so future renewals go straight to UPI QR without asking again.
                    </p>
                    <div className="relative">
                      <Phone className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#4B5751]" />
                      <input
                        type="tel"
                        maxLength={10}
                        placeholder="10-digit mobile number"
                        value={contactInput}
                        onChange={(e) =>
                          setContactInput(e.target.value.replace(/\D/g, ""))
                        }
                        className="w-full pl-10 pr-4 py-2.5 text-sm tabular-nums bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] rounded-lg focus:outline-none focus:border-[#123C30]"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={openRazorpayUpiModal}
                    disabled={phase === "opening_modal"}
                    className="w-full py-3.5 px-5 rounded-[10px] bg-[#123C30] hover:bg-[#0D2E25] text-[#FFFFFF] text-sm font-medium flex items-center justify-center gap-2 cursor-pointer transition-colors duration-150"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>Open UPI QR Scanner</span>
                  </button>
                </div>
              )}

              {errorMsg && (
                <div className="p-3.5 rounded-[10px] bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {orderInfo?.qrImageUrl && (
                <div className="pt-3 border-t border-[#E6EBE5] dark:border-[#22322D] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <Link
                    href="/#pricing"
                    className="text-[#4B5751] dark:text-[#A6B5AD] hover:text-[#161B18] dark:hover:text-[#F2F4F2] inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Change plan</span>
                  </Link>

                  <button
                    type="button"
                    onClick={openRazorpayUpiModal}
                    className="text-[#123C30] dark:text-[#C6A15B] font-medium hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Pay with Card / NetBanking instead</span>
                  </button>
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: Useful Plan, Billing & Security Information */}
            <div className="lg:col-span-6 space-y-5">
              {/* Plan Summary Card */}
              <div className="bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] rounded-[12px] p-6 space-y-5">
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E6EBE5] dark:border-[#22322D]">
                  <div>
                    <span className="text-xs font-semibold text-[#123C30] dark:text-[#C6A15B]">
                      Selected subscription
                    </span>
                    <h2 className="font-display text-xl font-semibold mt-0.5">
                      {planLabel}
                    </h2>
                    <p className="text-xs text-[#4B5751] dark:text-[#A6B5AD] mt-0.5">
                      Account: {currentUser?.email || "Verified Owner"}
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="font-display text-2xl font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                      {recurringPrice}
                    </div>
                    <div className="text-xs text-[#4B5751] dark:text-[#A6B5AD]">
                      {isOldUser ? "Direct plan activation" : "After 7-day trial"}
                    </div>
                  </div>
                </div>

                {/* Included Capabilities */}
                <div className="space-y-3">
                  <div className="text-xs font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                    What is included in your plan
                  </div>
                  <ul className="space-y-2.5 text-sm text-[#4B5751] dark:text-[#A6B5AD]">
                    {planFeatures.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B] shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Clear Billing Terms */}
                <div className="p-4 rounded-[10px] bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] space-y-2 text-xs text-[#4B5751] dark:text-[#A6B5AD]">
                  <div className="font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                    Billing &amp; Verification Summary
                  </div>
                  {isOldUser ? (
                    <p>
                      Paying ₹{payTodayRupees} activates your {planLabel} immediately and unpauses your public booking link with all existing client and appointment data intact.
                    </p>
                  ) : (
                    <p>
                      A ₹2 verification charge confirms your UPI payment today and unlocks your 7-day free trial (with automatic ₹2 reversal). Regular plan billing ({recurringPrice}) begins on Day 8 unless cancelled beforehand.
                    </p>
                  )}
                </div>
              </div>

              {/* How to Complete Setup + Support */}
              <div className="bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] rounded-[12px] p-6 space-y-4">
                <div className="text-sm font-semibold text-[#161B18] dark:text-[#F2F4F2] flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B]" />
                  <span>What happens next</span>
                </div>

                <ol className="space-y-2.5 text-sm text-[#4B5751] dark:text-[#A6B5AD] list-decimal list-inside">
                  <li>Scan the UPI QR code using Google Pay, PhonePe, Paytm, or BHIM.</li>
                  <li>This page automatically verifies payment within a few seconds.</li>
                  <li>Enter your business name to receive your live booking link and QR code immediately.</li>
                </ol>

                <div className="pt-3 border-t border-[#E6EBE5] dark:border-[#22322D] flex flex-wrap items-center justify-between gap-2 text-xs text-[#4B5751] dark:text-[#A6B5AD]">
                  <span className="inline-flex items-center gap-1.5 text-[#123C30] dark:text-[#C6A15B] font-medium">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Processed securely by Razorpay</span>
                  </span>
                  <a
                    href={VISRO_PHONE_TEL}
                    className="hover:underline font-medium text-[#161B18] dark:text-[#F2F4F2] tabular-nums"
                  >
                    Need help? Call {VISRO_PHONE}
                  </a>
                </div>
              </div>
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
