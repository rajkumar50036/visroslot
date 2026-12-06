"use client";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  CreditCard,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Crown,
  Clock,
  Check,
  Users,
  CalendarCheck2,
  Zap,
  Receipt,
  ShieldCheck,
  Info,
  RefreshCw,
  Download,
  ExternalLink,
  Copy,
  Unlock,
} from "lucide-react";
import { getFirebaseClient } from "@/lib/firebase/client";
import { authFetch } from "@/lib/auth/clientAuthFetch";
import { collection, query, where, getDocs } from "firebase/firestore";
import { Business } from "@/types/database";
import { getUserPersonalBusiness, OWNER_EMAIL } from "@/lib/auth/userBusiness";
import type { PlanEntitlements } from "@/lib/subscription/planEntitlements";
import { formatFailedTransactionMessage } from "@/lib/subscription/failureNotice";

function SubscriptionContent() {
  const searchParams = useSearchParams();
  const autoPlan = searchParams.get("plan");
  const urlCycle = searchParams.get("cycle");

  const [loading, setLoading] = useState(true);
  const [business, setBusiness] = useState<Business | null>(null);
  const [subscription, setSubscription] = useState<any>(null);
  const [autopayVerification, setAutopayVerification] = useState<any>(null);
  const [paymentHistory, setPaymentHistory] = useState<any[]>([]);
  const [isFounder, setIsFounder] = useState(false);

  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">(
    urlCycle === "yearly" ? "yearly" : "monthly"
  );
  const [checkoutLoading, setCheckoutLoading] = useState<string | null>(null);
  const [paymentSuccessMessage, setPaymentSuccessMessage] = useState<string | null>(null);
  const [paymentErrorMessage, setPaymentErrorMessage] = useState<string | null>(null);

  const [syncingMandate, setSyncingMandate] = useState(false);
  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const [bookingLinkCopied, setBookingLinkCopied] = useState(false);
  const [entitlements, setEntitlements] = useState<PlanEntitlements | null>(null);
  const [mandateSyncMsg, setMandateSyncMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [classificationData, setClassificationData] = useState<any>(null);
  const [changingPlanLoading, setChangingPlanLoading] = useState(false);
  const [confirmPlanModal, setConfirmPlanModal] = useState<{
    targetPlan: "professional" | "business";
  } | null>(null);

  const loadBillingWorkspace = async () => {
    const { db, auth } = getFirebaseClient();
    let uid: string | null = null;
    let userEmail: string | null = null;

    if (auth) {
      await new Promise<void>((resolve) => {
        const unsubscribe = auth.onAuthStateChanged((user) => {
          unsubscribe();
          if (user) {
            uid = user.uid;
            userEmail = user.email;
          }
          resolve();
        });
      });
    }

    if (!uid && typeof document !== "undefined") {
      const match =
        document.cookie.match(/visroslot_session=([^;]+)/) ||
        document.cookie.match(/slotora_session=([^;]+)/);
      if (match) uid = decodeURIComponent(match[1]);
    }

    if (userEmail && String(userEmail).toLowerCase() === OWNER_EMAIL.toLowerCase()) {
      setIsFounder(true);
    }

    if (!uid || !db) {
      setLoading(false);
      return;
    }

    const ctx = await getUserPersonalBusiness(db, uid, userEmail);
    const activeBusiness = ctx.business;
    setBusiness(activeBusiness);
    if (ctx.isFounder) setIsFounder(true);
    if (ctx.subscription) setSubscription(ctx.subscription);
    if (ctx.entitlements) setEntitlements(ctx.entitlements);

    if (activeBusiness) {
      try {
        if (!ctx.subscription) {
          const subSnap = await getDocs(
            query(collection(db, "subscriptions"), where("business_id", "==", activeBusiness.id))
          );
          if (!subSnap.empty) {
            setSubscription({ id: subSnap.docs[0].id, ...subSnap.docs[0].data() });
          }
        }

        const paySnap = await getDocs(
          query(collection(db, "payments"), where("business_id", "==", activeBusiness.id))
        );
        const list = paySnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort(
          (a: any, b: any) =>
            new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
        );
        setPaymentHistory(list);

        const rfRes = await fetch(
          `/api/subscription/refund-token?businessId=${encodeURIComponent(activeBusiness.id)}`
        );
        if (rfRes.ok) {
          const rfJson = await rfRes.json();
          if (rfJson.autopayVerification) {
            setAutopayVerification(rfJson.autopayVerification);
          }
        }

        const clsRes = await authFetch(
          `/api/subscription/classify?businessId=${encodeURIComponent(activeBusiness.id)}`
        ).catch(() => null);
        if (clsRes?.ok) {
          const clsJson = await clsRes.json().catch(() => null);
          if (clsJson?.success) {
            setClassificationData(clsJson);
          }
        }

        // Sync live Razorpay UPI AutoPay state (auto-cut ON vs OFF in UPI app)
        const syncRes = await authFetch("/api/subscription/sync-mandate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ businessId: activeBusiness.id }),
        }).catch(() => null);
        if (syncRes?.ok) {
          const syncJson = await syncRes.json().catch(() => null);
          if (syncJson?.success && syncJson?.subscriptionStatus) {
            const mandateIsOff =
              syncJson.mandateStatus === "REVOKED_VIA_UPI_APP" ||
              syncJson.mandateStatus === "REVOKED_OR_UNPAID" ||
              syncJson.mandateStatus === "HALTED" ||
              syncJson.paused === true;
            setBusiness((prev: any) =>
              prev
                ? {
                    ...prev,
                    publicBookingStatus: syncJson.paused ? "PAUSED" : "ACTIVE",
                    publicBookingPauseReason: syncJson.paused ? (syncJson.pauseReason || null) : null,
                    auto_debit_enabled: !mandateIsOff,
                    mandateStatus: syncJson.mandateStatus || prev.mandateStatus,
                    subscription_status: String(syncJson.subscriptionStatus || prev.subscription_status).toLowerCase(),
                  }
                : prev
            );
            setSubscription((prev: any) =>
              prev
                ? {
                    ...prev,
                    status: String(syncJson.subscriptionStatus || prev.status).toLowerCase(),
                    subscriptionStatus: syncJson.subscriptionStatus || prev.subscriptionStatus,
                    auto_debit_enabled: !mandateIsOff,
                    mandateStatus: syncJson.mandateStatus || prev.mandateStatus,
                  }
                : prev
            );
          }
        }
      } catch (err) {
        console.warn("Billing history fetch notice:", err);
      }
    }

    setLoading(false);
  };

  useEffect(() => {
    loadBillingWorkspace();
  }, []);

  const currentPlan = subscription?.plan || business?.plan || "professional";
  const isBusinessPlan = isFounder || currentPlan === "business" || (business as any)?.is_unlimited;
  const isProfessionalPlan = !isFounder && currentPlan === "professional";

  const isTrial = Boolean(
    subscription?.status === "TRIALING" ||
      subscription?.status === "trialing" ||
      subscription?.subscriptionStatus === "TRIALING" ||
      subscription?.is_trial === true ||
      (business as any)?.is_trial === true ||
      (business as any)?.subscription_status === "TRIALING" ||
      (business as any)?.subscription_status === "trialing"
  );

  const trialAppointmentsUsed =
    subscription?.trialAppointmentsUsed ??
    subscription?.trial_appointments_used ??
    (business as any)?.trial_appointments_used ??
    0;

  const trialEndIso =
    subscription?.trialEndAt ||
    subscription?.trial_end_at ||
    subscription?.firstPaymentScheduledAt ||
    subscription?.expires_at ||
    (business as any)?.trial_ends_at;

  const trialEndDate = trialEndIso ? new Date(trialEndIso) : null;
  const trialEndMs =
    trialEndDate && Number.isFinite(trialEndDate.getTime()) ? trialEndDate.getTime() : null;

  useEffect(() => {
    if (!trialEndMs || trialEndMs <= Date.now()) {
      return;
    }
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= trialEndMs) {
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [trialEndMs]);

  const trialRemainingMs = trialEndMs !== null ? Math.max(0, trialEndMs - nowMs) : 0;
  const trialDaysRemaining = Math.floor(trialRemainingMs / 86400000);
  const trialHoursRemaining = Math.floor((trialRemainingMs % 86400000) / 3600000);
  const trialMinutesRemaining = Math.floor((trialRemainingMs % 3600000) / 60000);
  const trialSecondsRemaining = Math.floor((trialRemainingMs % 60000) / 1000);
  const trialCountdownLabel = `${trialDaysRemaining}d ${String(trialHoursRemaining).padStart(2, "0")}h ${String(trialMinutesRemaining).padStart(2, "0")}m ${String(trialSecondsRemaining).padStart(2, "0")}s`;

  const now = new Date(nowMs);
  const subStatusStr = String(
    subscription?.subscriptionStatus ||
      subscription?.status ||
      (business as any)?.subscriptionStatus ||
      (business as any)?.subscription_status ||
      ""
  ).toUpperCase();
  const isPaidActiveStatus =
    subStatusStr === "ACTIVE" ||
    subStatusStr === "AUTHENTICATED" ||
    (business as any)?.payment_verified === true ||
    (business as any)?.paymentVerified === true;

  const isWithinActiveTrial = Boolean(
    !isFounder &&
      !(business as any)?.lifetime_free &&
      !subscription?.lifetime_free &&
      isTrial &&
      trialEndDate &&
      trialRemainingMs > 0 &&
      subStatusStr !== "ACTIVE"
  );

  const isPlanExpired = entitlements
    ? entitlements.isExpired
    : !isFounder &&
      !(business as any)?.lifetime_free &&
      !subscription?.lifetime_free &&
      !isWithinActiveTrial &&
      !isPaidActiveStatus &&
      ((subscription?.expires_at && new Date(subscription.expires_at) < now) ||
        ((business as any)?.subscription_expires_at &&
          new Date((business as any).subscription_expires_at) < now) ||
        (subscription?.status || "").toLowerCase() === "expired" ||
        ((business as any)?.subscription_status || "").toLowerCase() === "expired");

  const isCancelled = entitlements
    ? entitlements.isCancelled
    : !isWithinActiveTrial &&
      !isPaidActiveStatus &&
      (subscription?.status === "cancelled" ||
        subscription?.subscriptionStatus === "CANCELLED" ||
        subscription?.cancellation_status === "CANCELLED" ||
        subscription?.cancel_at_cycle_end === true ||
        (business as any)?.subscription_status === "cancelled");

  const isManuallyPaused = Boolean(
    entitlements?.isManuallyPaused ||
      (String((business as any)?.publicBookingStatus || "").toUpperCase() === "PAUSED" &&
        String((business as any)?.publicBookingPauseReason || "").toUpperCase() === "MANUALLY_PAUSED")
  );

  const isBookingLinkPaused = Boolean(
    !isFounder &&
      !(business as any)?.lifetime_free &&
      !subscription?.lifetime_free &&
      !isWithinActiveTrial &&
      (isManuallyPaused || isPlanExpired || isCancelled)
  );

  const isPaymentVerifiedActive = Boolean(
    isFounder ||
      (business as any)?.lifetime_free ||
      subscription?.lifetime_free ||
      (!isWithinActiveTrial &&
        !isPlanExpired &&
        !isCancelled &&
        (entitlements?.publicBookingUnlocked ||
          entitlements?.isActive ||
          isPaidActiveStatus ||
          subscription?.payment_verification_status === "verified"))
  );

  const isPublicLinkUnlocked = Boolean(
    isFounder ||
      entitlements?.publicBookingUnlocked ||
      (!isManuallyPaused && (isWithinActiveTrial || isPaymentVerifiedActive))
  );

  const eligibleForUpgradeCredit = isProfessionalPlan && !isTrial && !isBookingLinkPaused;

  const mandateExplicitlyOff = Boolean(
    String(subscription?.mandateStatus || (business as any)?.mandateStatus || "").toUpperCase() === "REVOKED_VIA_UPI_APP" ||
      subscription?.auto_debit_enabled === false ||
      (business as any)?.auto_debit_enabled === false
  );

  const isAutoPayActive = Boolean(
    !isPlanExpired &&
      !isCancelled &&
      !isBookingLinkPaused &&
      !mandateExplicitlyOff &&
      (isTrial ||
        subscription?.auto_pay === true ||
        subscription?.auto_debit_enabled === true ||
        (business as any)?.auto_debit_enabled === true ||
        String(subscription?.mandateStatus || (business as any)?.mandateStatus || "").toUpperCase() === "AUTHORIZED" ||
        String(subscription?.razorpay_subscription_id || "").startsWith("sub_"))
  );

  const subExpiryDateStr =
    subscription?.expires_at ||
    subscription?.paid_through_date ||
    (business as any)?.subscription_expires_at;
  const subDaysRemaining = subExpiryDateStr
    ? Math.ceil((new Date(subExpiryDateStr).getTime() - now.getTime()) / 86400000)
    : null;
  const isOldUserExpiringIn2Days = Boolean(
    !isFounder &&
      !(business as any)?.lifetime_free &&
      !subscription?.lifetime_free &&
      !isBookingLinkPaused &&
      !isTrial &&
      !isAutoPayActive &&
      subDaysRemaining !== null &&
      subDaysRemaining <= 2 &&
      subDaysRemaining > 0
  );

  const planName = isFounder
    ? "Founder Lifetime Unlimited"
    : isWithinActiveTrial
    ? `${isBusinessPlan ? "Premium Business Suite" : "Starter Plan"} (7-Day Trial)`
    : isBusinessPlan
    ? "Premium Business Suite (Unlimited)"
    : "Starter Plan (300 Bookings)";

  const executeCheckout = async (targetPlan: "professional" | "business") => {
    setCheckoutLoading(targetPlan);
    setPaymentErrorMessage(null);
    setPaymentSuccessMessage(null);

    try {
      const { auth } = getFirebaseClient();
      const activeBusId = business?.id;
      const uid =
        auth?.currentUser?.uid ||
        (typeof document !== "undefined" &&
          (document.cookie.match(/visroslot_session=([^;]+)/)?.[1] ||
            document.cookie.match(/slotora_session=([^;]+)/)?.[1]));

      const res = await authFetch("/api/subscription/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: activeBusId,
          userId: uid,
          plan: targetPlan,
          cycle: billingCycle,
          trial: false,
          directPayment: true,
        }),
      });

      const orderData = await res.json();
      if (!res.ok) {
        throw new Error(orderData.error || "Failed to initialize payment gateway.");
      }

      if (orderData.alreadySubscribed) {
        setPaymentSuccessMessage(
          orderData.message || "Your subscription is already active."
        );
        setCheckoutLoading(null);
        return;
      }

      if (typeof window !== "undefined" && !(window as any).Razorpay) {
        await new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = "https://checkout.razorpay.com/v1/checkout.js";
          script.async = true;
          script.onload = resolve;
          script.onerror = () => reject(new Error("Failed to load Razorpay Checkout SDK."));
          document.body.appendChild(script);
        });
      }

      const RazorpaySDK = (window as any).Razorpay;
      if (!RazorpaySDK) {
        throw new Error("Razorpay Checkout SDK is not available.");
      }

      const options: any = {
        key: orderData.keyId,
        name: "VISROSLOT",
        description: `${targetPlan === "business" ? "Premium Business Suite" : "Starter Plan"} (${billingCycle})`,
        image: "/assets/visroslot-circle-logo.png",
        prefill: {
          name: business?.name || "Business Owner",
          email: business?.owner_email || auth?.currentUser?.email || "",
          contact: business?.phone || "",
        },
        theme: { color: "#123C30" },
        modal: {
          ondismiss: () => setCheckoutLoading(null),
        },
        handler: async (response: any) => {
          try {
            setCheckoutLoading(targetPlan);
            const verifyRes = await authFetch("/api/subscription/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                businessId: activeBusId,
                userId: uid,
                plan: targetPlan,
                cycle: billingCycle,
                subscriptionId: response.razorpay_subscription_id || orderData.subscriptionId,
                orderId: response.razorpay_order_id || orderData.orderId,
                paymentId: response.razorpay_payment_id,
                signature: response.razorpay_signature,
                isTrial: false,
              }),
            });

            const verifyData = await verifyRes.json();
            if (!verifyRes.ok) {
              throw new Error(verifyData.error || "Payment verification failed.");
            }

            setPaymentSuccessMessage(
              "Payment verified successfully! Your VISRO plan is now active. All included features have been unlocked."
            );
            await loadBillingWorkspace();
          } catch (verErr: any) {
            setPaymentErrorMessage(
              formatFailedTransactionMessage({
                baseReason: verErr?.message || "Failed to verify payment.",
                isNewUserAutoPayTrial: false,
              })
            );
          } finally {
            setCheckoutLoading(null);
          }
        },
      };

      if (orderData.orderId) {
        options.order_id = orderData.orderId;
        options.amount = orderData.amount;
        options.currency = orderData.currency || "INR";
      } else if (orderData.subscriptionId) {
        options.subscription_id = orderData.subscriptionId;
      }

      const rzp = new RazorpaySDK(options);
      rzp.on("payment.failed", (resp: any) => {
        setPaymentErrorMessage(
          formatFailedTransactionMessage({
            baseReason: resp.error?.description || "Payment failed.",
            isNewUserAutoPayTrial: false,
          })
        );
        setCheckoutLoading(null);
      });
      rzp.open();
    } catch (err: any) {
      setPaymentErrorMessage(err.message || "Failed to start checkout.");
      setCheckoutLoading(null);
    }
  };

  useEffect(() => {
    if (autoPlan && !loading && !checkoutLoading) {
      const normalizedAuto = autoPlan === "business" ? "business" : "professional";
      if (isPaymentVerifiedActive && normalizedAuto === currentPlan) {
        return;
      }
      executeCheckout(normalizedAuto);
    }
  }, [autoPlan, loading, isPaymentVerifiedActive, currentPlan]);

  const handleVerifyPaymentAndSync = async () => {
    setVerifyingPayment(true);
    setMandateSyncMsg(null);
    try {
      const ctxRes = await authFetch("/api/business/context?verify=1", { cache: "no-store" });
      if (ctxRes.ok) {
        const ctxJson = await ctxRes.json().catch(() => null);
        if (ctxJson?.business) setBusiness(ctxJson.business);
        if (ctxJson?.subscription) setSubscription(ctxJson.subscription);
        if (ctxJson?.entitlements) setEntitlements(ctxJson.entitlements);
      }
      if (business?.id) {
        await authFetch("/api/subscription/sync-mandate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ businessId: business.id }),
        }).catch(() => null);
      }
      await loadBillingWorkspace();
      setPaymentSuccessMessage(
        "Payment verified. Plan features and your public booking link status are up to date."
      );
    } catch {
      setPaymentErrorMessage("Could not verify payment status right now. Please try again.");
    } finally {
      setVerifyingPayment(false);
    }
  };

  const handleSyncMandate = async () => {
    if (!business?.id) return;
    setSyncingMandate(true);
    setMandateSyncMsg(null);
    try {
      const res = await authFetch("/api/subscription/sync-mandate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: business.id }),
      });
      const data = await res.json();
      setMandateSyncMsg(data.message || data.error || "Synced AutoPay status.");
      await loadBillingWorkspace();
    } catch {
      setMandateSyncMsg("Network error checking UPI mandate status.");
    } finally {
      setSyncingMandate(false);
    }
  };

  const handlePlanUpgradeDowngrade = async (targetPlan: "professional" | "business") => {
    if (!business?.id) return;
    setChangingPlanLoading(true);
    setPaymentErrorMessage(null);
    setPaymentSuccessMessage(null);
    try {
      const res = await authFetch("/api/subscription/change-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: business.id,
          targetPlan,
          targetCycle: billingCycle,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not change plan.");
      if (data.requiresFreshMandateAuthorization) {
        await executeCheckout(targetPlan);
        return;
      }
      setPaymentSuccessMessage(data.message || "Subscription plan updated cleanly.");
      await loadBillingWorkspace();
    } catch (err: any) {
      setPaymentErrorMessage(err?.message || "Plan update failed.");
    } finally {
      setChangingPlanLoading(false);
    }
  };

  const handleUpdatePaymentDetails = async () => {
    if (!business?.id) return;
    setChangingPlanLoading(true);
    setMandateSyncMsg(null);
    try {
      const res = await authFetch("/api/subscription/change-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: business.id,
          action: "update_payment",
        }),
      });
      const data = await res.json();
      if (data.shortUrl) {
        window.open(data.shortUrl, "_blank", "noopener,noreferrer");
        setMandateSyncMsg("Opened Razorpay AutoPay management page to update your payment details.");
      } else {
        setMandateSyncMsg(data.message || "Proceed below to re-authorize monthly AutoPay without restarting a trial.");
      }
    } catch {
      setMandateSyncMsg("Unable to fetch Razorpay mandate update link right now.");
    } finally {
      setChangingPlanLoading(false);
    }
  };

  const handleDownloadReceipt = (p: any) => {
    const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8" /><title>VISROSLOT Receipt ${p.payment_id || p.id}</title></head>
<body style="font-family:Inter,Arial,sans-serif;padding:40px;color:#161B18;background:#FAF9F6;">
  <div style="max-width:600px;margin:0 auto;background:#fff;border:1px solid #E6EBE5;border-radius:12px;padding:32px;">
    <h1 style="margin:0 0 8px 0;color:#123C30;">VISROSLOT Tax &amp; Payment Receipt</h1>
    <p style="margin:0 0 24px 0;color:#6B7280;font-size:14px;">Business: ${business?.name || "VISROSLOT Account"}</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      <tr><td style="padding:10px 0;border-bottom:1px solid #E6EBE5;">Receipt / Payment ID</td><td style="text-align:right;font-weight:600;border-bottom:1px solid #E6EBE5;">${p.payment_id || p.id}</td></tr>
      <tr><td style="padding:10px 0;border-bottom:1px solid #E6EBE5;">Date</td><td style="text-align:right;border-bottom:1px solid #E6EBE5;">${p.created_at ? new Date(p.created_at).toLocaleString("en-IN") : "—"}</td></tr>
      <tr><td style="padding:10px 0;border-bottom:1px solid #E6EBE5;">Plan</td><td style="text-align:right;border-bottom:1px solid #E6EBE5;text-transform:capitalize;">${p.plan || "Starter"} (${p.billing_period || "monthly"})</td></tr>
      <tr><td style="padding:10px 0;border-bottom:1px solid #E6EBE5;">Amount Paid</td><td style="text-align:right;font-weight:700;border-bottom:1px solid #E6EBE5;">₹${Number(p.amount || 0).toLocaleString("en-IN")} INR</td></tr>
      <tr><td style="padding:10px 0;">Status</td><td style="text-align:right;font-weight:600;color:#123C30;">${p.status || "CAPTURED"}</td></tr>
    </table>
  </div>
</body></html>`;
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `visroslot-receipt-${p.payment_id || p.id}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[450px] text-[#161B18]/60 dark:text-[#FAF9F6]/60">
        <Loader2 className="w-8 h-8 animate-spin text-[#123C30] dark:text-[#C6A15B] mb-3" />
        <span className="text-sm font-medium">Loading billing &amp; AutoPay settings...</span>
      </div>
    );
  }

  const renewalDateDisplay =
    subscription?.nextRenewalAt ||
    subscription?.renewal_date ||
    subscription?.expires_at ||
    trialEndIso;
  const renewalFormatted = renewalDateDisplay
    ? new Date(renewalDateDisplay).toLocaleDateString("en-IN", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "Active";

  const nextDeductionAmount =
    subscription?.auto_debit_amount ||
    subscription?.amount ||
    (isBusinessPlan ? (billingCycle === "yearly" ? 9990 : 999) : billingCycle === "yearly" ? 4990 : 499);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-[#E6EBE5] dark:border-[#243630]">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#161B18] dark:text-white">
              Subscription &amp; Billing
            </h1>
            <span
              className={`px-3 py-1 rounded-full text-xs font-semibold ${
                isFounder
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : isCancelled
                  ? "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300"
                  : isPlanExpired
                  ? "bg-rose-100 text-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
                  : "bg-[#123C30]/10 text-[#123C30] dark:bg-[#C6A15B]/20 dark:text-[#C6A15B]"
              }`}
            >
              {isFounder
                ? "Lifetime Active"
                : isWithinActiveTrial
                ? "7-Day Free Trial"
                : isCancelled
                ? "Plan Renewal Available"
                : isPlanExpired
                ? "Plan Expired"
                : isTrial
                ? "Trial Ended"
                : "Active Subscription"}
            </span>
          </div>
          <p className="text-sm text-[#161B18]/70 dark:text-[#FAF9F6]/70 mt-1">
            Review your current plan, next billing date, and payment receipts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!isFounder && subscription?.razorpay_subscription_id && (
            <button
              type="button"
              onClick={handleSyncMandate}
              disabled={syncingMandate}
              className="px-4 py-2 rounded-lg bg-white dark:bg-[#14201C] border border-[#E6EBE5] dark:border-[#243630] text-sm font-medium hover:bg-[#FAF9F6] dark:hover:bg-[#192823] inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${syncingMandate ? "animate-spin" : ""}`} />
              <span>Sync AutoPay Status</span>
            </button>
          )}
          <Link
            href="/app/billing-history"
            className="px-4 py-2 rounded-lg bg-white dark:bg-[#14201C] border border-[#E6EBE5] dark:border-[#243630] text-sm font-medium hover:bg-[#FAF9F6] dark:hover:bg-[#192823] inline-flex items-center gap-2"
          >
            <Receipt className="w-4 h-4 text-[#C6A15B]" />
            <span>Invoice Ledger</span>
          </Link>
        </div>
      </div>

      {mandateSyncMsg && (
        <div className="p-4 rounded-xl bg-[#FAF9F6] dark:bg-[#14201C] border border-[#E6EBE5] dark:border-[#243630] text-sm flex items-center gap-2.5">
          <Info className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B] shrink-0" />
          <span>{mandateSyncMsg}</span>
        </div>
      )}

      {paymentSuccessMessage && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-sm flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <div className="font-medium">{paymentSuccessMessage}</div>
        </div>
      )}

      {paymentErrorMessage && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 text-sm flex items-center gap-3">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <div>{paymentErrorMessage}</div>
        </div>
      )}

      {/* Last 2-Day Renew Alert — Only for Old / Direct-Pay (Non-AutoPay) Users */}
      {isOldUserExpiringIn2Days && (
        <div className="p-6 rounded-xl bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-400 dark:border-amber-500/60 text-amber-950 dark:text-amber-100 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
          <div className="space-y-1">
            <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase bg-amber-500 text-white">
              Expires in {subDaysRemaining} Day{subDaysRemaining === 1 ? "" : "s"}
            </span>
            <h3 className="font-display text-lg font-bold">
              Your plan expires on {renewalFormatted} — Renew or Upgrade now
            </h3>
            <p className="text-sm text-amber-900/85 dark:text-amber-200/85">
              Renew before expiry so your public booking link stays active without interruption.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href="#plans"
              className="px-4 py-2.5 rounded-lg bg-[#123C30] hover:bg-[#0D2E25] text-white text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              Choose Plan
            </a>
          </div>
        </div>
      )}

      {/* 7-Day Trial Active Banner (only visible in real time while trial has time remaining) */}
      {isWithinActiveTrial && !isBookingLinkPaused && trialRemainingMs > 0 && (
        <div className="p-6 rounded-xl bg-white dark:bg-[#14201C] border border-[#046A38]/35 space-y-4 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-lg bg-[#046A38]/10 text-[#046A38] dark:bg-[#046A38]/25 dark:text-emerald-300">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-[#161B18] dark:text-white">
                  Your 7-day free trial is active ({trialCountdownLabel} remaining)
                </h3>
                <p className="text-sm text-[#161B18]/70 dark:text-[#FAF9F6]/70">
                  Next billing date: {renewalFormatted}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-medium text-[#161B18]/75 dark:text-[#FAF9F6]/75">
              <span>Trial appointments used: {trialAppointmentsUsed} of 10</span>
              <span>{Math.max(0, 10 - trialAppointmentsUsed)} remaining</span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#E6EBE5] dark:bg-[#243630] overflow-hidden">
              <div
                className="h-full bg-[#123C30] dark:bg-[#C6A15B] rounded-full transition-all"
                style={{ width: `${Math.min(100, (trialAppointmentsUsed / 10) * 100)}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Main Current Subscription Card */}
      <div className="p-6 sm:p-8 rounded-xl bg-white dark:bg-[#14201C] border border-[#E6EBE5] dark:border-[#243630] shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E6EBE5] dark:border-[#243630]">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold uppercase tracking-wide text-[#C6A15B]">
              Current Plan
            </div>
            <h2 className="font-display text-2xl font-bold text-[#161B18] dark:text-white">
              {planName}
            </h2>
            <p className="text-sm text-[#161B18]/70 dark:text-[#FAF9F6]/70 max-w-2xl">
              {isFounder
                ? "Platform owner lifetime complimentary access with unlimited bookings and staff."
                : isBusinessPlan
                ? "Includes unlimited appointments, up to 10 staff members, and QR booking page."
                : "Includes 300 appointments per month, up to 3 staff members, and QR booking page."}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630] space-y-1">
            <div className="text-xs font-medium text-[#161B18]/65 dark:text-[#FAF9F6]/65 flex items-center gap-1.5">
              <CalendarCheck2 className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B]" />
              <span>Bookings Quota</span>
            </div>
            <div className="font-display text-xl font-bold text-[#161B18] dark:text-white">
              {isBusinessPlan ? "Unlimited" : "300 / Month"}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630] space-y-1">
            <div className="text-xs font-medium text-[#161B18]/65 dark:text-[#FAF9F6]/65 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B]" />
              <span>Staff Capacity</span>
            </div>
            <div className="font-display text-xl font-bold text-[#161B18] dark:text-white">
              {isFounder ? "Unlimited" : isBusinessPlan ? "Up to 10 Staff" : "Up to 3 Staff"}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630] space-y-1">
            <div className="text-xs font-medium text-[#161B18]/65 dark:text-[#FAF9F6]/65 flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B]" />
              <span>Next Billing Date</span>
            </div>
            <div className="font-display text-xl font-bold text-[#161B18] dark:text-white">
              {isFounder ? "Lifetime" : isPlanExpired ? "Expired" : renewalFormatted}
            </div>
          </div>
        </div>
      </div>

      {/* Complete Subscription, Trial Eligibility & ₹2 Verification Refund Details */}
      {!isFounder && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-[#E6EBE5] dark:border-[#243630] bg-white dark:bg-[#14201C] p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-lg font-bold text-[#161B18] dark:text-white">
                Subscription &amp; Trial Details
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#046A38]/10 text-[#046A38] dark:text-[#9EF6B6]">
                {isWithinActiveTrial
                  ? "Active Trial"
                  : isCancelled
                  ? "Cancelled"
                  : isPlanExpired
                  ? "Expired"
                  : isAutoPayActive
                  ? "AutoPay Active"
                  : "Active"}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630]">
                <div className="text-[#161B18]/60 dark:text-[#FAF9F6]/60">Current Plan &amp; Monthly Price</div>
                <div className="font-semibold text-sm mt-0.5">{planName} (₹{nextDeductionAmount}/mo)</div>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630]">
                <div className="text-[#161B18]/60 dark:text-[#FAF9F6]/60">Trial Eligibility</div>
                <div className="font-semibold text-sm mt-0.5">
                  {classificationData?.trialEligible
                    ? "Eligible New Customer"
                    : isWithinActiveTrial
                    ? "Active 7-Day Trial"
                    : "Used / Existing Customer"}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630]">
                <div className="text-[#161B18]/60 dark:text-[#FAF9F6]/60">Trial Start Date</div>
                <div className="font-semibold mt-0.5">
                  {subscription?.trial_start_at || (business as any)?.trial_start_at
                    ? new Date(subscription?.trial_start_at || (business as any)?.trial_start_at).toLocaleDateString("en-IN")
                    : "Not Applicable"}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630]">
                <div className="text-[#161B18]/60 dark:text-[#FAF9F6]/60">Trial Expiry Date</div>
                <div className="font-semibold mt-0.5">
                  {trialEndDate ? trialEndDate.toLocaleDateString("en-IN") : "Not Applicable"}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630]">
                <div className="text-[#161B18]/60 dark:text-[#FAF9F6]/60">AutoPay &amp; Mandate Status</div>
                <div className="font-semibold mt-0.5">
                  {mandateExplicitlyOff
                    ? (String(subscription?.mandateStatus || (business as any)?.mandateStatus || "").toUpperCase() === "REVOKED_VIA_UPI_APP"
                        ? "AutoPay Revoked (UPI App)"
                        : "AutoPay Cancelled")
                    : isAutoPayActive
                    ? "AutoPay Active"
                    : String(subscription?.status || "").toUpperCase() === "PENDING" ||
                      String(subscription?.mandateStatus || "").toUpperCase() === "PENDING"
                    ? "AutoPay Pending"
                    : "AutoPay Inactive"}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630]">
                <div className="text-[#161B18]/60 dark:text-[#FAF9F6]/60">Mandate ID &amp; Expiry Date</div>
                <div className="font-mono font-semibold mt-0.5 truncate">
                  {classificationData?.activeSubscription?.tokenId ||
                    subscription?.token_id ||
                    subscription?.razorpay_subscription_id ||
                    "—"} • Exp: {renewalFormatted}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630]">
                <div className="text-[#161B18]/60 dark:text-[#FAF9F6]/60">Last Successful Payment</div>
                <div className="font-semibold mt-0.5">
                  {classificationData?.lastSuccessfulPayment
                    ? `₹${classificationData.lastSuccessfulPayment.amount} (${new Date(classificationData.lastSuccessfulPayment.date || Date.now()).toLocaleDateString("en-IN")})`
                    : "None recorded"}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630]">
                <div className="text-[#161B18]/60 dark:text-[#FAF9F6]/60">Cancellation Status</div>
                <div className="font-semibold mt-0.5">
                  {isCancelled ? "Cancelled" : subscription?.cancel_at_cycle_end ? "Stops at Cycle End" : "Active (None)"}
                </div>
              </div>
            </div>

            {(() => {
              const method = String(
                classificationData?.activeSubscription?.paymentMethod ||
                  subscription?.payment_method ||
                  (business as any)?.payment_method ||
                  ""
              ).toLowerCase();
              const isNonUpi = Boolean(method && method !== "upi");
              if (isNonUpi) {
                return (
                  <div className="rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630] p-3 text-[11px] text-[#161B18]/75 dark:text-[#FAF9F6]/75">
                    <strong>Payment Mandate ({method.toUpperCase()}):</strong> Manage or update your recurring payment method via the Update Payment Details button or Razorpay subscription settings. Paid access continues until {renewalFormatted} if cancelled.
                  </div>
                );
              }
              return (
                <div className="rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630] p-3 text-[11px] text-[#161B18]/75 dark:text-[#FAF9F6]/75 space-y-1">
                  <div className="font-semibold text-[#161B18] dark:text-white">
                    Cancel UPI AutoPay directly in your UPI App:
                  </div>
                  <p>
                    Open Google Pay, PhonePe, Paytm, or BHIM → go to <strong>Autopay / Mandates</strong> → select <strong>VISROSLOT</strong> → tap <strong>Cancel / Revoke</strong>. Cancelling stops future recurring debits while preserving your paid access until {renewalFormatted}.
                  </p>
                </div>
              );
            })()}

            <div className="flex flex-wrap gap-2 pt-1">
              {isProfessionalPlan ? (
                <button
                  type="button"
                  onClick={() => setConfirmPlanModal({ targetPlan: "business" })}
                  disabled={changingPlanLoading}
                  className="px-3.5 py-2 rounded-xl bg-[#046A38] hover:bg-[#03542C] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {changingPlanLoading ? "Updating..." : "Upgrade to Business Plan"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmPlanModal({ targetPlan: "professional" })}
                  disabled={changingPlanLoading}
                  className="px-3.5 py-2 rounded-xl border border-[#E6EBE5] dark:border-[#243630] hover:bg-[#FAF9F6] dark:hover:bg-[#192823] text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {changingPlanLoading ? "Updating..." : "Downgrade to Starter Plan"}
                </button>
              )}
              <button
                type="button"
                onClick={handleUpdatePaymentDetails}
                disabled={changingPlanLoading}
                className="px-3.5 py-2 rounded-xl border border-[#E6EBE5] dark:border-[#243630] hover:bg-[#FAF9F6] dark:hover:bg-[#192823] text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                Update Payment Details
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E6EBE5] dark:border-[#243630] bg-white dark:bg-[#14201C] p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-lg font-bold text-[#161B18] dark:text-white">
                ₹2 Verification &amp; Refund Status
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                {classificationData?.verificationSummary?.refundStatusLabel ||
                  autopayVerification?.refund_status_label ||
                  (autopayVerification ? "Refund Initiated" : "No ₹2 Verification Required")}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630]">
                <div className="text-[#161B18]/60 dark:text-[#FAF9F6]/60">Verification Amount</div>
                <div className="font-semibold text-sm mt-0.5">₹2 INR</div>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630]">
                <div className="text-[#161B18]/60 dark:text-[#FAF9F6]/60">Payment Status</div>
                <div className="font-semibold text-sm mt-0.5">
                  {classificationData?.verificationSummary?.paymentStatus ||
                    (autopayVerification?.verification_payment_ref ? "Verification Payment Successful" : "Existing Direct Account")}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630]">
                <div className="text-[#161B18]/60 dark:text-[#FAF9F6]/60">Refund Amount &amp; Type</div>
                <div className="font-semibold mt-0.5">₹2 Full Automatic Refund</div>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630]">
                <div className="text-[#161B18]/60 dark:text-[#FAF9F6]/60">Refund Reference ID</div>
                <div className="font-mono font-semibold mt-0.5 truncate">
                  {classificationData?.verificationSummary?.refundReferenceId ||
                    autopayVerification?.automatic_refund_ref ||
                    autopayVerification?.refund_id ||
                    "—"}
                </div>
              </div>
            </div>
            <p className="text-[11px] text-[#161B18]/60 dark:text-[#FAF9F6]/60">
              Refund initiation happens immediately after ₹2 verification. Final bank-account credit timing depends on Razorpay, UPI, and your bank.
            </p>
          </div>
        </div>
      )}

      {/* Payment & Plan Verification + Feature & Public Link Unlock Card */}
      <div className="p-6 sm:p-8 rounded-xl bg-white dark:bg-[#14201C] border border-[#E6EBE5] dark:border-[#243630] shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#046A38] dark:text-[#9EF6B6]" />
              <h3 className="font-display text-lg font-bold text-[#161B18] dark:text-white">
                Payment Verification &amp; Unlocked Plan Features
              </h3>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                  isPublicLinkUnlocked
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                    : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                }`}
              >
                {isPublicLinkUnlocked ? "Verified & Unlocked" : "Verification Needed"}
              </span>
            </div>
            <p className="text-sm text-[#161B18]/70 dark:text-[#FAF9F6]/70">
              {isPaymentVerifiedActive
                ? `Your ${planName} payment is verified until ${renewalFormatted}. All plan features and your public booking page are unlocked — no repeat payment is needed.`
                : isWithinActiveTrial
                ? "Your 7-day trial is active and your public booking link is unlocked."
                : "Verify your payment or activate a plan to unlock your booking workspace and public booking link."}
            </p>
          </div>
          <button
            type="button"
            onClick={handleVerifyPaymentAndSync}
            disabled={verifyingPayment}
            className="px-4 py-2 rounded-lg bg-[#046A38] hover:bg-[#03542C] text-white text-xs font-semibold inline-flex items-center gap-2 shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${verifyingPayment ? "animate-spin" : ""}`} />
            <span>{verifyingPayment ? "Verifying..." : "Verify Payment"}</span>
          </button>
        </div>

        {/* Unlocked Features Checklist */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630] flex items-center gap-2">
            <CheckCircle2 className={`w-4 h-4 shrink-0 ${isPublicLinkUnlocked ? "text-emerald-600" : "text-slate-400"}`} />
            <span>{isBusinessPlan ? "Unlimited Monthly Bookings" : "300 Bookings / Month"}</span>
          </div>
          <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630] flex items-center gap-2">
            <CheckCircle2 className={`w-4 h-4 shrink-0 ${isPublicLinkUnlocked ? "text-emerald-600" : "text-slate-400"}`} />
            <span>{isFounder ? "Unlimited Staff" : isBusinessPlan ? "Up to 10 Staff Members" : "Up to 3 Staff Members"}</span>
          </div>
          <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630] flex items-center gap-2">
            <CheckCircle2 className={`w-4 h-4 shrink-0 ${isPublicLinkUnlocked ? "text-emerald-600" : "text-slate-400"}`} />
            <span>Public Booking Link &amp; QR</span>
          </div>
          <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630] flex items-center gap-2">
            <CheckCircle2
              className={`w-4 h-4 shrink-0 ${
                isPublicLinkUnlocked && (isBusinessPlan || isFounder) ? "text-emerald-600" : isPublicLinkUnlocked ? "text-emerald-600" : "text-slate-400"
              }`}
            />
            <span>{isBusinessPlan || isFounder ? "CRM & Advanced Analytics" : "Customer CRM & Calendar"}</span>
          </div>
        </div>

        {/* Public Booking Link Status Strip */}
        {business?.slug && (
          <div className="p-4 rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#046A38] dark:text-[#9EF6B6]">
                <Unlock className="w-3.5 h-3.5" />
                <span>
                  {isPublicLinkUnlocked ? "Public Booking Link Unlocked" : "Public Booking Link Paused"}
                </span>
              </div>
              <div className="font-mono text-xs text-[#161B18] dark:text-white truncate mt-1">
                {typeof window !== "undefined"
                  ? `${window.location.origin}/book/${business.slug}`
                  : `https://visroslot.pages.dev/book/${business.slug}`}
              </div>
            </div>
            {isPublicLinkUnlocked && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const url =
                      typeof window !== "undefined"
                        ? `${window.location.origin}/book/${business.slug}`
                        : `https://visroslot.pages.dev/book/${business.slug}`;
                    navigator.clipboard?.writeText(url);
                    setBookingLinkCopied(true);
                    setTimeout(() => setBookingLinkCopied(false), 2000);
                  }}
                  className="px-3 py-2 rounded-lg bg-white dark:bg-[#14201C] border border-[#E6EBE5] dark:border-[#243630] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{bookingLinkCopied ? "Copied!" : "Copy URL"}</span>
                </button>
                <Link
                  href={`/book/${business.slug}`}
                  target="_blank"
                  className="px-3 py-2 rounded-lg bg-[#C6A15B] text-[#161B18] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <span>Open Booking Link</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Change Plan / Renewal Catalog */}
      <div id="plans" className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#161B18] dark:text-white">
              {isPaymentVerifiedActive ? "Your Active Plan & Upgrade Options" : "Choose or Activate a Plan"}
            </h2>
            <p className="text-sm text-[#161B18]/70 dark:text-[#FAF9F6]/70">
              {isPaymentVerifiedActive
                ? "Your payment is already verified. No payment is needed for your active plan."
                : "Direct Razorpay checkout. Upgrading from Starter applies automatic credit."}
            </p>
          </div>

          <div className="inline-flex items-center p-1 rounded-lg bg-[#FAF9F6] dark:bg-[#14201C] border border-[#E6EBE5] dark:border-[#243630] self-start">
            <button
              type="button"
              onClick={() => setBillingCycle("monthly")}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                billingCycle === "monthly"
                  ? "bg-[#123C30] text-white"
                  : "text-[#161B18]/70 dark:text-[#FAF9F6]/70"
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle("yearly")}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                billingCycle === "yearly"
                  ? "bg-[#123C30] text-white"
                  : "text-[#161B18]/70 dark:text-[#FAF9F6]/70"
              }`}
            >
              <span>Annual</span>
              <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#C6A15B] text-[#161B18] font-semibold">
                Save 17%
              </span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Starter (Professional) */}
          <div className="p-6 sm:p-8 rounded-xl bg-white dark:bg-[#14201C] border border-[#E6EBE5] dark:border-[#243630] flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div>
                <h3 className="font-display text-xl font-bold text-[#161B18] dark:text-white">
                  Starter Plan (Professional)
                </h3>
                <p className="text-sm text-[#161B18]/65 dark:text-[#FAF9F6]/65">
                  For solo professionals and small teams
                </p>
              </div>
              <div className="flex items-baseline gap-1">
                <span className="font-display text-4xl font-bold text-[#161B18] dark:text-white">
                  ₹{billingCycle === "monthly" ? "499" : "4,990"}
                </span>
                <span className="text-sm text-[#161B18]/60 dark:text-[#FAF9F6]/60">
                  /{billingCycle === "monthly" ? "month" : "year"}
                </span>
              </div>
              <ul className="space-y-2.5 text-sm text-[#161B18]/80 dark:text-[#FAF9F6]/80">
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B] shrink-0 mt-0.5" />
                  <span>Up to 3 staff members &amp; 300 bookings/month</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B] shrink-0 mt-0.5" />
                  <span>Dedicated booking link &amp; scannable QR code</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B] shrink-0 mt-0.5" />
                  <span>Atomic conflict prevention &amp; reminders</span>
                </li>
              </ul>
            </div>

            {isPaymentVerifiedActive && isProfessionalPlan ? (
              <div className="w-full py-3 px-5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-semibold text-sm flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Active Current Plan • Verified Until {renewalFormatted}</span>
              </div>
            ) : isPaymentVerifiedActive && isBusinessPlan ? (
              <div className="w-full py-3 px-5 rounded-lg bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630] text-[#161B18]/75 dark:text-[#FAF9F6]/75 font-semibold text-sm flex items-center justify-center gap-2">
                <Check className="w-4 h-4 shrink-0 text-[#046A38]" />
                <span>Included in Your Active Business Suite</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => executeCheckout("professional")}
                disabled={checkoutLoading !== null}
                className="w-full py-3 px-5 rounded-lg bg-[#161B18] dark:bg-[#243630] hover:opacity-90 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {checkoutLoading === "professional" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CreditCard className="w-4 h-4" />
                )}
                <span>Pay ₹{billingCycle === "monthly" ? "499" : "4,990"} via Razorpay</span>
              </button>
            )}
          </div>

          {/* Premium (Business Suite) */}
          <div className="p-6 sm:p-8 rounded-xl bg-white dark:bg-[#14201C] border-2 border-[#123C30] dark:border-[#C6A15B] flex flex-col justify-between space-y-6 relative">
            <span className="absolute -top-3 right-6 px-3 py-0.5 rounded-full bg-[#C6A15B] text-[#161B18] text-xs font-bold">
              Recommended • Unlimited
            </span>
            <div className="space-y-4">
              <div>
                <h3 className="font-display text-xl font-bold text-[#161B18] dark:text-white">
                  Premium Business Suite
                </h3>
                <p className="text-sm text-[#161B18]/65 dark:text-[#FAF9F6]/65">
                  For growing salons, clinics &amp; multi-staff studios
                </p>
              </div>
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="font-display text-4xl font-bold text-[#161B18] dark:text-white">
                  ₹
                  {billingCycle === "monthly"
                    ? eligibleForUpgradeCredit
                      ? "500"
                      : "999"
                    : eligibleForUpgradeCredit
                    ? "5,000"
                    : "9,990"}
                </span>
                <span className="text-sm text-[#161B18]/60 dark:text-[#FAF9F6]/60">
                  /{billingCycle === "monthly" ? "month" : "year"}
                </span>
                {eligibleForUpgradeCredit && (
                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    Upgrade Credit Applied
                  </span>
                )}
              </div>
              <ul className="space-y-2.5 text-sm text-[#161B18]/80 dark:text-[#FAF9F6]/80">
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B] shrink-0 mt-0.5" />
                  <span className="font-semibold">Unlimited appointments (no monthly cutoff)</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B] shrink-0 mt-0.5" />
                  <span>Up to 10 staff members &amp; team sync</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#123C30] dark:text-[#C6A15B] shrink-0 mt-0.5" />
                  <span>Customer CRM ledger &amp; revenue analytics</span>
                </li>
              </ul>
            </div>

            {isPaymentVerifiedActive && isBusinessPlan ? (
              <div className="w-full py-3 px-5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-semibold text-sm flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Active Current Plan • Verified Until {renewalFormatted}</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => executeCheckout("business")}
                disabled={checkoutLoading !== null}
                className="w-full py-3 px-5 rounded-lg bg-[#123C30] hover:bg-[#0E2F26] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {checkoutLoading === "business" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Crown className="w-4 h-4 text-[#C6A15B]" />
                )}
                <span>
                  {eligibleForUpgradeCredit ? "Upgrade to Business — Pay ₹" : "Pay ₹"}
                  {billingCycle === "monthly"
                    ? eligibleForUpgradeCredit
                      ? "500"
                      : "999"
                    : eligibleForUpgradeCredit
                    ? "5,000"
                    : "9,990"}{" "}
                  {eligibleForUpgradeCredit ? "Difference" : "via Razorpay"}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Payment History & Receipts */}
      <div className="p-6 sm:p-8 rounded-xl bg-white dark:bg-[#14201C] border border-[#E6EBE5] dark:border-[#243630] shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-4 border-b border-[#E6EBE5] dark:border-[#243630]">
          <div>
            <h3 className="font-display text-lg font-bold text-[#161B18] dark:text-white">
              Payment History &amp; Receipts
            </h3>
            <p className="text-sm text-[#161B18]/65 dark:text-[#FAF9F6]/65">
              Download verified receipts for all subscription payments.
            </p>
          </div>
          <span className="text-sm text-[#161B18]/65 dark:text-[#FAF9F6]/65">
            {paymentHistory.length} Record{paymentHistory.length === 1 ? "" : "s"}
          </span>
        </div>

        {paymentHistory.length === 0 ? (
          <div className="py-8 text-center text-sm text-[#161B18]/55 dark:text-[#FAF9F6]/55">
            No commercial subscription payments recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E6EBE5] dark:border-[#243630] text-xs uppercase tracking-wider text-[#161B18]/60 dark:text-[#FAF9F6]/60">
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3">Plan &amp; Period</th>
                  <th className="py-3 px-3">Amount</th>
                  <th className="py-3 px-3">Transaction ID</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Invoice / Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EBE5] dark:divide-[#243630]">
                {paymentHistory.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-3">
                      {p.created_at ? new Date(p.created_at).toLocaleDateString("en-IN") : "—"}
                    </td>
                    <td className="py-3 px-3 font-medium capitalize">
                      {p.plan || "Starter"} ({p.billing_period || "monthly"})
                    </td>
                    <td className="py-3 px-3 font-semibold">
                      ₹{Number(p.amount || 0).toLocaleString("en-IN")}
                    </td>
                    <td className="py-3 px-3 text-xs font-mono text-[#161B18]/65 dark:text-[#FAF9F6]/65">
                      {p.razorpay_payment_id || p.payment_id || p.subscription_id || p.id}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          p.status === "CAPTURED" || p.status === "SUCCESS"
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                        }`}
                      >
                        {p.status || "CAPTURED"}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDownloadReceipt(p)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#123C30] dark:text-[#C6A15B] hover:underline cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Plan-Change Audit History */}
      {classificationData?.planChanges && classificationData.planChanges.length > 0 && (
        <div className="rounded-2xl border border-[#E6EBE5] dark:border-[#243630] bg-white dark:bg-[#14201C] p-6 space-y-4">
          <h3 className="font-display text-lg font-bold text-[#161B18] dark:text-white">
            Plan-Change History
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E6EBE5] dark:border-[#243630] uppercase text-[#161B18]/60 dark:text-[#FAF9F6]/60">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Change</th>
                  <th className="py-2.5 px-3">From → To</th>
                  <th className="py-2.5 px-3">New Amount</th>
                  <th className="py-2.5 px-3">Effective Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EBE5] dark:divide-[#243630]">
                {classificationData.planChanges.map((pc: any) => (
                  <tr key={pc.id}>
                    <td className="py-2.5 px-3">
                      {pc.created_at ? new Date(pc.created_at).toLocaleDateString("en-IN") : "—"}
                    </td>
                    <td className="py-2.5 px-3 font-semibold">{pc.change_type}</td>
                    <td className="py-2.5 px-3">
                      {pc.previous_plan_name || pc.previous_plan} → {pc.new_plan_name || pc.new_plan}
                    </td>
                    <td className="py-2.5 px-3 font-semibold">₹{pc.new_amount_rupees}/{pc.billing_cycle || "mo"}</td>
                    <td className="py-2.5 px-3">
                      {pc.effective_date ? new Date(pc.effective_date).toLocaleDateString("en-IN") : "Immediate"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Mandatory Non-Refundable Subscription Policy Notice */}
      <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 p-4 text-xs text-amber-900 dark:text-amber-200 leading-relaxed space-y-2">
        <p>
          <strong>Subscription Refund Policy:</strong> Subscription payments are non-refundable. Cancelling AutoPay stops future recurring payments but does not refund previous subscription payments or delete your customer/business data.
        </p>
        <div className="flex flex-wrap gap-3 text-[11px] font-semibold">
          <Link href="/terms" target="_blank" className="underline">
            Terms &amp; Conditions
          </Link>
          <Link href="/privacy-policy" target="_blank" className="underline">
            Privacy Policy
          </Link>
          <Link href="/data-deletion" target="_blank" className="underline">
            Data Deletion &amp; Retention
          </Link>
          <Link href="/grievance-redressal" target="_blank" className="underline">
            Grievance Redressal
          </Link>
        </div>
      </div>

      {/* Explicit Upgrade / Downgrade Confirmation Modal */}
      {confirmPlanModal && (() => {
        const isUp = confirmPlanModal.targetPlan === "business";
        const targetLabel = isUp ? "Business Suite (Unlimited Bookings · 10 Staff)" : "Professional Starter (300 Bookings · 3 Staff)";
        const targetPrice = isUp
          ? Number(classificationData?.settings?.premiumMonthlyRupees) || 999
          : Number(classificationData?.settings?.starterMonthlyRupees) || 499;
        const effectiveText = isUp ? "Immediate upon verification" : `Next billing cycle (${renewalFormatted})`;
        return (
          <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white dark:bg-[#14201C] border border-[#E6EBE5] dark:border-[#243630] rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl">
              <h3 className="font-display text-lg font-bold text-[#161B18] dark:text-white">
                Confirm Plan {isUp ? "Upgrade" : "Downgrade"}
              </h3>
              <div className="rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630] p-3.5 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-[#161B18]/65">Current Plan</span>
                  <span className="font-semibold">{planName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#161B18]/65">Selected Plan</span>
                  <span className="font-semibold">{targetLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#161B18]/65">New Monthly Price</span>
                  <span className="font-semibold">₹{targetPrice.toLocaleString("en-IN")}/month</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#161B18]/65">Effective Date</span>
                  <span className="font-semibold">{effectiveText}</span>
                </div>
              </div>
              <p className="text-[11px] text-[#161B18]/75 dark:text-[#FAF9F6]/75 leading-relaxed">
                {isUp
                  ? "Upgrading unlocks unlimited appointments and up to 10 staff immediately without double-charging your active cycle. Previous subscription payments remain non-refundable and no new free trial is granted."
                  : "Downgrading keeps your existing plan active until the end of your current billing cycle and adjusts future monthly renewals automatically without refunding prior periods or restarting a free trial."}
              </p>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmPlanModal(null)}
                  className="px-4 py-2 rounded-xl border border-[#E6EBE5] dark:border-[#243630] text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={changingPlanLoading}
                  onClick={async () => {
                    const tp = confirmPlanModal.targetPlan;
                    setConfirmPlanModal(null);
                    await handlePlanUpgradeDowngrade(tp);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#046A38] hover:bg-[#03542C] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  Confirm Plan {isUp ? "Upgrade" : "Downgrade"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

export default function SubscriptionPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[400px]">
          <Loader2 className="w-8 h-8 animate-spin text-[#123C30]" />
        </div>
      }
    >
      <SubscriptionContent />
    </Suspense>
  );
}
