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
  const [flowModal, setFlowModal] = useState<{
    plan: "professional" | "business";
    step: "VERIFICATION_2RS" | "AUTOPAY_AUTHORIZATION";
  } | null>(null);
  const [customerFullName, setCustomerFullName] = useState("");
  const [customerMobile, setCustomerMobile] = useState("");
  const [consentChecked, setConsentChecked] = useState(true);
  const [activationStatus, setActivationStatus] = useState<
    | null
    | "Payment Pending"
    | "Payment Verification in Progress"
    | "Payment Successful"
    | "Plan Activation in Progress"
    | "Plan Active"
    | "Payment Failed"
  >(null);
  const [step1Status, setStep1Status] = useState<{
    paymentId: string;
    refundId?: string | null;
    refundStatusLabel?: string | null;
    refundStatusCode?: string | null;
  } | null>(null);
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
                      u.payment_verified === true ||
                      u.paymentVerified === true ||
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
          consentAccepted: trialMode ? true : undefined,
          consentText: trialMode ? consentText : undefined,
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

    if (hasActivePlan || serverClassification?.hasActiveSubscription) {
      router.push("/app/subscription");
      return;
    }

    openTwoStepOrDirectModal(canonicalPlan, billingCycle);
  };

  const openTwoStepOrDirectModal = async (
    canonicalPlan: "professional" | "business",
    cycleToUse: "monthly" | "yearly"
  ) => {
    setCheckoutError(null);
    let cls = serverClassification;
    try {
      const cRes = await authFetch(
        `/api/subscription/classify?plan=${encodeURIComponent(canonicalPlan)}&cycle=${encodeURIComponent(cycleToUse)}`
      );
      if (cRes.ok) {
        cls = await cRes.json();
        setServerClassification(cls);
        if (cls?.isExistingCustomer) setIsOldUser(true);
        if (cls?.hasActiveSubscription) {
          setHasActivePlan(true);
          router.push("/app/subscription");
          return;
        }
        if (cls?.settings) setSubSettings(cls.settings);
      }
    } catch {
      // Fall back to client state if classify call drops cleanly
    }

    const eligibleTrial =
      !isOldUser &&
      (cls?.trialEligible ?? true) &&
      (cls?.settings?.trialEnabled ?? subSettings?.trialEnabled ?? true);

    setCustomerFullName((prev) => prev || businessName || userEmail.split("@")[0] || "VISRO Customer");
    setCustomerMobile((prev) => prev || userPhone || "");

    if (!eligibleTrial) {
      if ((cls?.settings?.autoPayEnabled ?? subSettings?.autoPayEnabled) === false) {
        launchRazorpayFlow(canonicalPlan, cycleToUse, false);
        return;
      }
      setFlowModal({ plan: canonicalPlan, step: "AUTOPAY_AUTHORIZATION" });
      return;
    }

    if (cls?.hasUnusedVerified2Rs && cls?.latestVerification?.payment_id) {
      setStep1Status({
        paymentId: cls.latestVerification.payment_id,
        refundId: cls.verificationSummary?.refundReferenceId || cls.latestVerification.refund_id || null,
        refundStatusLabel: cls.verificationSummary?.refundStatusLabel || cls.latestVerification.status_label || "Refund Initiated",
        refundStatusCode: cls.verificationSummary?.refundStatusCode || cls.latestVerification.status_code || "REFUND_INITIATED",
      });
      setFlowModal({ plan: canonicalPlan, step: "AUTOPAY_AUTHORIZATION" });
    } else {
      setStep1Status(null);
      setFlowModal({ plan: canonicalPlan, step: "VERIFICATION_2RS" });
    }
  };

  const openRazorpayCheckoutPromise = async (options: Record<string, any>) => {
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
    const RazorpaySDK = window.Razorpay;
    if (!RazorpaySDK) {
      throw new Error("Razorpay Checkout SDK is unavailable.");
    }
    return await new Promise<any>((resolve, reject) => {
      const rzp = new RazorpaySDK({
        key: options.keyId,
        amount: options.amount,
        currency: options.currency || "INR",
        order_id: options.orderId,
        subscription_id: options.subscriptionId,
        name: options.name || "VISROSLOT",
        description: options.description || "VISRO Subscription",
        prefill: options.prefill,
        theme: { color: "#046A38" },
        handler: (response: any) => resolve(response),
        modal: {
          ondismiss: () => reject(new Error("Payment checkout was dismissed.")),
        },
      });
      rzp.on("payment.failed", (resp: any) =>
        reject(new Error(resp?.error?.description || "Payment failed in Razorpay Checkout."))
      );
      rzp.open();
    });
  };

  const handleStep1Verification2Rs = async () => {
    if (!flowModal) return;
    if (!customerMobile.trim() && !userPhone) {
      setCheckoutError("Please enter a valid mobile number before verifying your payment method.");
      return;
    }
    setActiveLoadingPlan(flowModal.plan);
    setCheckoutError(null);
    try {
      const orderRes = await authFetch("/api/subscription/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          flowPhase: "VERIFICATION_2RS",
          businessId: businessId || (userUid ? `pending_${userUid}` : undefined),
          userId: userUid,
          plan: flowModal.plan,
          cycle: billingCycle,
          customerName: customerFullName.trim(),
          customerEmail: userEmail,
          customerPhone: customerMobile.trim() || userPhone,
        }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok || !orderData?.orderId) {
        if (orderData?.isExistingCustomer) setIsOldUser(true);
        throw new Error(orderData?.error || "Could not initialize ₹2 verification.");
      }

      const checkoutRes: any = await openRazorpayCheckoutPromise({
        keyId: orderData.keyId,
        orderId: orderData.orderId,
        amount: orderData.amountInPaise,
        currency: "INR",
        name: "VISROSLOT",
        description: "₹2 Payment Verification (Automatically Refunded)",
        prefill: {
          name: customerFullName.trim() || businessName || "VISRO Customer",
          email: userEmail || undefined,
          contact: normalizeContact(customerMobile || userPhone) || undefined,
        },
      });

      const verifyRes = await authFetch("/api/subscription/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          flowPhase: "VERIFICATION_2RS",
          orderId: checkoutRes.razorpay_order_id || orderData.orderId,
          paymentId: checkoutRes.razorpay_payment_id,
          signature: checkoutRes.razorpay_signature,
          customerId: orderData.razorpayCustomerId || undefined,
          businessId: businessId || (userUid ? `pending_${userUid}` : undefined),
          userId: userUid,
          plan: flowModal.plan,
          cycle: billingCycle,
          customerEmail: userEmail,
          customerPhone: customerMobile.trim() || userPhone,
        }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok) {
        throw new Error(verifyData?.error || "₹2 verification check failed.");
      }

      setStep1Status({
        paymentId: verifyData.verificationPaymentId,
        refundId: verifyData.refundId || null,
        refundStatusLabel: verifyData.refundStatusLabel || "Refund Initiated",
        refundStatusCode: verifyData.refundStatusCode || "REFUND_INITIATED",
      });
      setFlowModal({ plan: flowModal.plan, step: "AUTOPAY_AUTHORIZATION" });
    } catch (err: any) {
      setCheckoutError(err?.message || "₹2 verification was cancelled or failed.");
    } finally {
      setActiveLoadingPlan(null);
    }
  };

  const handleStep2AuthorizeAutoPay = async () => {
    if (!flowModal) return;
    if (!consentChecked) {
      setCheckoutError("Please accept the recurring monthly billing authorization disclosure.");
      return;
    }
    setActiveLoadingPlan(flowModal.plan);
    setCheckoutError(null);
    setActivationStatus("Payment Pending");
    const isTrialFlow = !isOldUser && (serverClassification?.trialEligible ?? true) && (subSettings?.trialEnabled ?? true);
    try {
      const recurringAmt =
        flowModal.plan === "business"
          ? billingCycle === "yearly"
            ? Number(subSettings?.premiumYearlyRupees) || 9990
            : Number(subSettings?.premiumMonthlyRupees) || 999
          : billingCycle === "yearly"
          ? Number(subSettings?.starterYearlyRupees) || 4990
          : Number(subSettings?.starterMonthlyRupees) || 499;

      const consentText = `I authorize VISRO recurring ${billingCycle} AutoPay payments of ₹${recurringAmt.toLocaleString("en-IN")}${isTrialFlow ? ` after my ${subSettings?.trialDurationDays || 7}-day free trial` : ""}. Cancel anytime in Subscription Settings.`;

      const orderRes = await authFetch("/api/subscription/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          flowPhase: "AUTOPAY_AUTHORIZATION",
          businessId: businessId || (userUid ? `pending_${userUid}` : undefined),
          userId: userUid,
          plan: flowModal.plan,
          cycle: billingCycle,
          trial: isTrialFlow,
          consentAccepted: true,
          consentText,
          verificationPaymentId: step1Status?.paymentId || undefined,
          customerName: customerFullName.trim(),
          customerEmail: userEmail,
          customerPhone: customerMobile.trim() || userPhone,
        }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok || !orderData?.subscriptionId) {
        throw new Error(orderData?.error || "Failed to initialize AutoPay authorization.");
      }

      const checkoutRes: any = await openRazorpayCheckoutPromise({
        keyId: orderData.keyId,
        subscriptionId: orderData.subscriptionId,
        name: "VISROSLOT",
        description: isTrialFlow
          ? `${subSettings?.trialDurationDays || 7}-Day Free Trial AutoPay Authorization`
          : `Monthly AutoPay Subscription (₹${recurringAmt})`,
        prefill: {
          name: customerFullName.trim() || businessName || "VISRO Customer",
          email: userEmail || undefined,
          contact: normalizeContact(customerMobile || userPhone) || undefined,
        },
      });

      setActivationStatus("Payment Verification in Progress");
      const verifyRes = await authFetch("/api/subscription/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          flowPhase: "AUTOPAY_AUTHORIZATION",
          subscriptionId: checkoutRes.razorpay_subscription_id || orderData.subscriptionId,
          paymentId: checkoutRes.razorpay_payment_id,
          signature: checkoutRes.razorpay_signature,
          customerId: orderData.razorpayCustomerId || undefined,
          businessId: businessId || (userUid ? `pending_${userUid}` : undefined),
          userId: userUid,
          plan: flowModal.plan,
          cycle: billingCycle,
          isTrial: orderData.trialEligible,
          consentAccepted: true,
          consentText,
          verificationPaymentId: step1Status?.paymentId || orderData.verificationPaymentId || undefined,
          customerEmail: userEmail,
          customerPhone: customerMobile.trim() || userPhone,
        }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok) {
        setActivationStatus("Payment Failed");
        throw new Error(verifyData?.error || "AutoPay authorization verification failed.");
      }

      setActivationStatus("Plan Active");
      setFlowModal(null);
      setVerifiedNotice({
        message: verifyData.trialActivated
          ? `Payment verified successfully! Your ${subSettings?.trialDurationDays || 7}-day free trial is now active and all included features have been unlocked.`
          : "Payment verified successfully! Your VISRO plan is now active. All included features have been unlocked.",
        refundStatusLabel: step1Status?.refundStatusLabel || null,
        isTrial: Boolean(verifyData.trialActivated),
      });
      setTimeout(() => router.push("/app/overview"), 1500);
    } catch (err: any) {
      setActivationStatus("Payment Failed");
      setCheckoutError(err?.message || "AutoPay authorization was cancelled or failed.");
    } finally {
      setActiveLoadingPlan(null);
    }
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
    if (hasActivePlan) {
      router.replace("/app/overview");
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
                    : "For solo operators and small teams"}
                </p>
              </div>

              <ul className="space-y-3 text-sm text-[#66736A] dark:text-[#A6B5AD] pt-2">
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>Up to 3 staff members</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>Up to 300 appointments per month</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>Dedicated booking link and QR code</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>Calendar conflict protection</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>Customer directory and booking history</span>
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
              <p className="text-xs text-center text-[#66736A] dark:text-[#A6B5AD] tabular-nums">
                {isOldUser || !(subSettings?.trialEnabled ?? true)
                  ? `Monthly recurring subscription · Cancel anytime`
                  : `₹2 refunded verification + ₹${billingCycle === "monthly" ? `${Number(subSettings?.starterMonthlyRupees) || 499}/mo` : `${Number(subSettings?.starterYearlyRupees) || 4990}/yr`} on Day ${(subSettings?.trialDurationDays || 7) + 1}`}
              </p>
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
                    : "For established salons, clinics, and multi-staff studios"}
                </p>
              </div>

              <ul className="space-y-3 text-sm text-[#66736A] dark:text-[#A6B5AD] pt-2">
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>Up to 10 staff members with independent hours</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span className="font-medium text-[#202923] dark:text-[#F2F4F2]">
                    Unlimited monthly bookings
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>Everything in Starter included</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>Advanced customer directory with private staff notes</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B] shrink-0" />
                  <span>Priority phone and email support</span>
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
              <p className="text-xs text-center text-[#66736A] dark:text-[#A6B5AD] tabular-nums">
                {isOldUser || !(subSettings?.trialEnabled ?? true)
                  ? `Monthly recurring subscription · Cancel anytime`
                  : `₹2 refunded verification + ₹${billingCycle === "monthly" ? `${Number(subSettings?.premiumMonthlyRupees) || 999}/mo` : `${Number(subSettings?.premiumYearlyRupees) || 9990}/yr`} on Day ${(subSettings?.trialDurationDays || 7) + 1}`}
              </p>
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
              {openFaq === idx && (
                <div className="px-5 pb-4 text-sm text-[#66736A] dark:text-[#A6B5AD] leading-relaxed border-t border-[#E8EDE9] dark:border-[#22322D] pt-3">
                  {item.a}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {flowModal && (() => {
        const planTitle = flowModal.plan === "business" ? "VISRO Premium" : "VISRO Starter";
        const amt =
          flowModal.plan === "business"
            ? billingCycle === "yearly"
              ? Number(subSettings?.premiumYearlyRupees) || 9990
              : Number(subSettings?.premiumMonthlyRupees) || 999
            : billingCycle === "yearly"
            ? Number(subSettings?.starterYearlyRupees) || 4990
            : Number(subSettings?.starterMonthlyRupees) || 499;
        const isTrialEligibleModal = !isOldUser && (serverClassification?.trialEligible ?? true) && (subSettings?.trialEnabled ?? true);
        const trialDays = isTrialEligibleModal ? Number(subSettings?.trialDurationDays) || 7 : 0;
        const firstBillDate = new Date(Date.now() + trialDays * 86400 * 1000).toLocaleDateString("en-IN", {
          year: "numeric",
          month: "short",
          day: "numeric",
        });

        return (
          <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white dark:bg-[#141F1C] border border-[#E8EDE9] dark:border-[#243630] rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#046A38] dark:text-[#C6A15B]">
                    {isTrialEligibleModal
                      ? flowModal.step === "VERIFICATION_2RS"
                        ? "Step 1 of 2 · ₹2 Verification"
                        : "Step 2 of 2 · AutoPay Mandate"
                      : "Existing Customer · Monthly AutoPay"}
                  </span>
                  <h3 className="font-display text-xl font-bold text-[#202923] dark:text-white mt-0.5">
                    {planTitle} ({billingCycle === "yearly" ? "Yearly" : "Monthly"})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setFlowModal(null)}
                  className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  aria-label="Close checkout dialog"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-xl bg-[#FAF9F6] dark:bg-[#0D1412] border border-[#E6EBE5] dark:border-[#243630] p-3.5 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-[#66736A]">Monthly Subscription Price</span>
                  <span className="font-semibold">₹{amt.toLocaleString("en-IN")}/{billingCycle === "yearly" ? "yr" : "mo"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#66736A]">Trial Eligibility</span>
                  <span className="font-semibold">
                    {isTrialEligibleModal ? `${trialDays}-Day Free Trial Eligible (₹0)` : "Not Eligible (Existing Customer)"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#66736A]">First Billing Date</span>
                  <span className="font-semibold">{isTrialEligibleModal ? `${firstBillDate} (Day ${trialDays + 1})` : "Immediate Today"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#66736A]">Renewal Amount &amp; Cancel</span>
                  <span className="font-semibold">₹{amt.toLocaleString("en-IN")} · Cancel Anytime</span>
                </div>
              </div>

              {step1Status && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3 text-xs space-y-1">
                  <div className="font-semibold text-emerald-900 dark:text-emerald-200 flex items-center justify-between">
                    <span>✓ Verification Payment Successful (₹2)</span>
                    <span>{step1Status.refundStatusLabel || "Refund Initiated"}</span>
                  </div>
                  <div className="text-emerald-800/80 dark:text-emerald-300/80">
                    Refund Ref: {step1Status.refundId || step1Status.paymentId} • Full ₹2 refund initiated automatically. Bank credit timing depends on your UPI/card bank.
                  </div>
                </div>
              )}

              {flowModal.step === "VERIFICATION_2RS" ? (
                <div className="space-y-3">
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-[#202923] dark:text-[#F2F4F2]">
                      Full Name
                      <input
                        type="text"
                        value={customerFullName}
                        onChange={(e) => setCustomerFullName(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-lg border border-[#E6EBE5] dark:border-[#243630] bg-white dark:bg-[#0D1412] text-sm"
                        placeholder="Your full name"
                      />
                    </label>
                    <label className="block text-xs font-medium text-[#202923] dark:text-[#F2F4F2]">
                      Mobile Number (required for verification)
                      <input
                        type="tel"
                        value={customerMobile}
                        onChange={(e) => setCustomerMobile(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-lg border border-[#E6EBE5] dark:border-[#243630] bg-white dark:bg-[#0D1412] text-sm"
                        placeholder="+91 98XXXXXXXX"
                      />
                    </label>
                    <label className="block text-xs font-medium text-[#202923] dark:text-[#F2F4F2]">
                      Email Address
                      <input
                        type="email"
                        value={userEmail}
                        readOnly
                        className="mt-1 w-full px-3 py-2 rounded-lg border border-[#E6EBE5] dark:border-[#243630] bg-[#FAF9F6] dark:bg-[#0D1412] text-sm opacity-75"
                      />
                    </label>
                  </div>
                  <p className="text-[11px] text-[#66736A] dark:text-[#A6B5AD]">
                    Step 1 collects a refundable ₹2 verification payment and immediately initiates a full ₹2 refund. Your 7-day trial activates after Step 2 AutoPay authorization.
                  </p>
                  <button
                    type="button"
                    onClick={handleStep1Verification2Rs}
                    disabled={activeLoadingPlan !== null}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#046A38] hover:bg-[#03542C] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {activeLoadingPlan ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    <span>Pay ₹2 to Verify &amp; Auto-Refund</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 p-2.5 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                    Subscription payments are non-refundable. Cancelling AutoPay stops future recurring payments but does not refund previous subscription payments.
                  </div>
                  {activationStatus && (
                    <div className="text-[11px] font-medium text-[#046A38] dark:text-[#C6A15B]">
                      Status: {activationStatus}
                    </div>
                  )}
                  <label className="flex items-start gap-2.5 text-xs text-[#202923] dark:text-[#F2F4F2] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consentChecked}
                      onChange={(e) => setConsentChecked(e.target.checked)}
                      className="mt-0.5 rounded"
                    />
                    <span>
                      I explicitly authorize Razorpay monthly AutoPay of ₹{amt.toLocaleString("en-IN")}{isTrialEligibleModal ? ` starting ${firstBillDate} after my ${trialDays}-day free trial` : ""}. I can cancel anytime from Subscription Settings.
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={handleStep2AuthorizeAutoPay}
                    disabled={activeLoadingPlan !== null || !consentChecked}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#046A38] hover:bg-[#03542C] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {activeLoadingPlan ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    <span>
                      {isTrialEligibleModal
                        ? `Authorize Monthly AutoPay & Start ${trialDays}-Day Trial`
                        : `Authorize Monthly AutoPay (₹${amt.toLocaleString("en-IN")})`}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })()}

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
