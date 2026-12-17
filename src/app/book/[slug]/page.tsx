"use client";

import React, { useState, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  CalendarDays,
  Clock,
  MapPin,
  Phone,
  Mail,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  Loader2,
  Share2,
  Copy,
  Check,
  Download,
  Navigation,
  ExternalLink,
  Globe,
  Star,
  Home,
  Sparkles,
  SlidersHorizontal,
  Volume2,
  ShieldCheck,
  Lock,
  Unlock,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import QRCode from "qrcode";
import { Business, Service, CustomerAppointmentSummary } from "@/types/database";
import { VisroSlotLogo, VisroContactPhone } from "@/components/brand/VisroSlotLogo";
import { BackNavButton } from "@/components/navigation/BackNavButton";
import { normalizeGoogleMapsUrl, resolveBusinessDirectionsUrl } from "@/lib/location/googleMaps";
const CustomerAiExploreServices = dynamic(
  () => import("@/components/booking/CustomerAiExploreServices").then((m) => m.CustomerAiExploreServices),
  { ssr: false }
);
const CustomerAiMyAppointments = dynamic(
  () => import("@/components/booking/CustomerAiMyAppointments").then((m) => m.CustomerAiMyAppointments),
  { ssr: false }
);
const CustomerAiReschedule = dynamic(
  () => import("@/components/booking/CustomerAiReschedule").then((m) => m.CustomerAiReschedule),
  { ssr: false }
);
const CustomerAiCancel = dynamic(
  () => import("@/components/booking/CustomerAiCancel").then((m) => m.CustomerAiCancel),
  { ssr: false }
);
const NearbyStoresSection = dynamic(
  () => import("@/components/discovery/NearbyStoresSection").then((m) => m.NearbyStoresSection),
  { ssr: false }
);
import { LoadingText } from "@/components/ui/LoadingText";
import { getZonedNowParts, resolveBusinessTimezone } from "@/lib/booking/slotCapacity";
import { useRandomExample } from "@/lib/examplePlaceholders";

interface SlotItem {
  startTime: string;
  endTime: string;
  formattedTime: string;
  available: boolean;
  bookedCount?: number;
  maxCapacity?: number;
  remainingSpots?: number;
  statusLabel?: string;
}

export default function PublicBookingPage({ params }: { params: { slug: string } }) {
  const { slug } = params;
  const randomExample = useRandomExample();
  const emittedFunnelEventsRef = React.useRef<Set<string>>(new Set());

  const emitFunnelEvent = useCallback(
    (
      eventName:
        | "BOOKING_PAGE_VIEW"
        | "BOOKING_FORM_STARTED"
        | "BOOKING_SUBMITTED"
        | "BOOKING_CONFIRMED"
    ) => {
      if (typeof window === "undefined" || !slug) return;
      if (emittedFunnelEventsRef.current.has(eventName)) return;
      emittedFunnelEventsRef.current.add(eventName);

      try {
        const storageKey = `visro_funnel_vid_${slug}`;
        let visitorId = window.sessionStorage.getItem(storageKey);
        if (!visitorId) {
          visitorId =
            typeof window.crypto?.randomUUID === "function"
              ? window.crypto.randomUUID()
              : `v_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
          window.sessionStorage.setItem(storageKey, visitorId);
        }

        void fetch("/api/analytics/collect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            visitorId,
            eventName,
            path: `/book/${slug}`,
          }),
          keepalive: true,
        }).catch(() => {});
      } catch {
        // Ignore storage/network errors for non-blocking analytics
      }
    },
    [slug]
  );

  useEffect(() => {
    emitFunnelEvent("BOOKING_PAGE_VIEW");
  }, [emitFunnelEvent]);

  // Customer Booking Mode: default to direct step-by-step booking
  const [aiMode, setAiMode] = useState<"book" | "explore" | "my-appointments" | "reschedule" | "cancel">("book");

  useEffect(() => {
    if (aiMode === "book") {
      // Emit once when user interacts beyond initial view
      const onFirstInteract = () => emitFunnelEvent("BOOKING_FORM_STARTED");
      window.addEventListener("pointerdown", onFirstInteract, { once: true, passive: true });
      window.addEventListener("keydown", onFirstInteract, { once: true, passive: true });
      return () => {
        window.removeEventListener("pointerdown", onFirstInteract);
        window.removeEventListener("keydown", onFirstInteract);
      };
    }
  }, [aiMode, emitFunnelEvent]);
  const [selectedApptForAction, setSelectedApptForAction] = useState<CustomerAppointmentSummary | null>(null);

  // Wizard Steps: 1: Service, 2: Date & Time, 3: Your Details, 4: Review, 5: Confirmation
  const [step, setStep] = useState<number>(1);

  // Business and Services data
  const [business, setBusiness] = useState<Business | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [quotaCheck, setQuotaCheck] = useState<any>(null);
  const [loadingBusiness, setLoadingBusiness] = useState(true);
  const [errorType, setErrorType] = useState<"NOT_FOUND" | "UNPAID_INACTIVE" | "TIMEOUT" | "ERROR" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Customer Reviews & Ratings state (Phase 6)
  const [reviewsData, setReviewsData] = useState<{
    averageRating: number;
    totalReviews: number;
    ratingBreakdown: Record<string, number>;
    reviews: any[];
  }>({
    averageRating: 0,
    totalReviews: 0,
    ratingBreakdown: { "5": 0, "4": 0, "3": 0, "2": 0, "1": 0 },
    reviews: [],
  });

  // Booking selections
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const [staffList, setStaffList] = useState<{ id: string; name: string; role?: string }[]>([]);
  const [selectedStaff, setSelectedStaff] = useState<{ id: string; name: string; role?: string } | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [availableSlots, setAvailableSlots] = useState<SlotItem[]>([]);
  const [holidayDates, setHolidayDates] = useState<string[]>([]);
  const [calendarMonth, setCalendarMonth] = useState<{ year: number; month: number }>(() => {
    const nowParts = getZonedNowParts(resolveBusinessTimezone(null)).dateStr.split("-");
    return { year: Number(nowParts[0]), month: Number(nowParts[1]) - 1 };
  });
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<SlotItem | null>(null);

  // Customer Details Form
  const [customer, setCustomer] = useState({
    fullName: "",
    email: "",
    phone: "",
    notes: "",
  });
  const [savedRevisitProfile, setSavedRevisitProfile] = useState<{
    customerId?: string;
    customerCode?: string;
    fullName: string;
    phone: string;
    email?: string;
    managementToken?: string;
    totalCount?: number;
    recentAppointments?: any[];
  } | null>(null);

  // DPDP Act 2023 Statutory Consent State (Non-preselected)
  const [dpdpConsent, setDpdpConsent] = useState(false);

  // Submission State
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmationData, setConfirmationData] = useState<any | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Initialize today's date in YYYY-MM-DD (Asia/Kolkata) & enforce clean Light Theme by default on booking page
  useEffect(() => {
    setSelectedDate(getZonedNowParts(resolveBusinessTimezone(business)).dateStr);

    if (typeof document !== "undefined") {
      document.documentElement.classList.remove("dark");
      document.documentElement.classList.add("light");
    }

    if (business?.id && typeof window !== "undefined") {
      try {
        const rawSaved = localStorage.getItem(`visroslot_cust_${business.id}`);
        if (rawSaved) {
          const parsed = JSON.parse(rawSaved);
          if (parsed?.fullName && parsed?.phone) {
            setSavedRevisitProfile(parsed);
            setCustomer((prev) => ({
              ...prev,
              fullName: prev.fullName || parsed.fullName,
              phone: prev.phone || parsed.phone,
              email: prev.email || parsed.email || "",
            }));
            if (parsed.managementToken) {
              fetch("/api/book/customer-lookup", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  businessId: business.id,
                  phone: parsed.phone,
                  managementToken: parsed.managementToken,
                }),
              })
                .then((r) => (r.ok ? r.json() : null))
                .then((lookup) => {
                  if (lookup?.success) {
                    const recentList = [
                      ...(lookup.upcoming || []),
                      ...(lookup.completed || []),
                    ].slice(0, 3);
                    setSavedRevisitProfile((prev) =>
                      prev
                        ? {
                            ...prev,
                            totalCount: Number(lookup.totalCount || recentList.length),
                            recentAppointments: recentList,
                          }
                        : prev
                    );
                  }
                })
                .catch(() => {});
            }
          }
        }
      } catch {
        // ignore parse error
      }
    }
  }, [business]);

  // Fetch Business and active services by slug with instant cache-first speed boost
  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();

    // 1. Instant Cache-First Paint: Check sessionStorage for 0ms loading
    if (typeof window !== "undefined") {
      try {
        const cachedStr = sessionStorage.getItem(`visro_biz_${slug}`);
        if (cachedStr) {
          const cached = JSON.parse(cachedStr);
          if (cached && cached.business) {
            setBusiness(cached.business);
            setServices(cached.services || []);
            setQuotaCheck(cached.quotaCheck || null);
            if (cached.services && cached.services.length > 0) {
              setSelectedService(cached.services[0]);
            }
            setLoadingBusiness(false);
          }
        }
      } catch (e) {
        // Ignore parse error
      }
    }

    const timeoutId = setTimeout(() => {
      controller.abort();
      if (isMounted && loadingBusiness) {
        setLoadingBusiness(false);
        setErrorType("TIMEOUT");
      }
    }, 10000);

    async function fetchBusinessData() {
      // Only set loading if no cached business data is already displayed
      if (!business) {
        setLoadingBusiness(true);
      }
      setErrorType(null);
      setErrorMessage(null);

      try {
        const res = await fetch(`/api/book/business?slug=${encodeURIComponent(slug)}`, {
          signal: controller.signal,
          headers: { "x-visro-speed": "fast" },
        });

        clearTimeout(timeoutId);

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          if (res.status === 404 || errData.error === "NOT_FOUND") {
            setErrorType("NOT_FOUND");
          } else if (
            res.status === 403 ||
            errData.error === "BOOKINGS_PAUSED" ||
            errData.error === "UNPAID_INACTIVE" ||
            errData.error === "PLAN_EXPIRED"
          ) {
            setErrorType("UNPAID_INACTIVE");
          } else {
            setErrorType("ERROR");
          }
          setErrorMessage(errData.message || null);
          return;
        }

        const data = await res.json();
        if (data.isRedirect && data.canonicalSlug && data.canonicalSlug.toLowerCase() !== slug.toLowerCase()) {
          if (typeof window !== "undefined") {
            window.history.replaceState(null, "", `/book/${data.canonicalSlug}`);
          }
        }
        if (isMounted) {
          setBusiness(data.business);
          setServices(data.services || []);
          setQuotaCheck(data.quotaCheck || null);
          setHolidayDates(Array.isArray(data.holidayDates) ? data.holidayDates : []);
          const zonedToday = getZonedNowParts(resolveBusinessTimezone(data.business)).dateStr;
          const [zy, zm] = zonedToday.split("-").map(Number);
          if (zy && zm) setCalendarMonth({ year: zy, month: zm - 1 });
          if (data.services && data.services.length > 0 && !selectedService) {
            setSelectedService(data.services[0]);
          }

          // Cache in sessionStorage for instant 0ms back-navigations
          try {
            sessionStorage.setItem(`visro_biz_${slug}`, JSON.stringify(data));
          } catch (e) {}

          // Fetch verified real reviews for this business
          try {
            const bizIdQuery = data.business?.id
              ? `businessId=${encodeURIComponent(data.business.id)}&`
              : "";
            const revRes = await fetch(
              `/api/reviews/public?${bizIdQuery}slug=${encodeURIComponent(slug)}`,
              { cache: "no-store" }
            );
            if (revRes.ok) {
              const revData = await revRes.json();
              setReviewsData({
                averageRating: revData.averageRating || 0,
                totalReviews: revData.totalReviews || 0,
                ratingBreakdown: revData.ratingBreakdown || { "5": 0, "4": 0, "3": 0, "2": 0, "1": 0 },
                reviews: revData.reviews || [],
              });
            }
          } catch (rErr) {
            console.warn("Reviews load warning:", rErr);
          }
        }
      } catch (err: any) {
        clearTimeout(timeoutId);
        if (isMounted) {
          if (err.name === "AbortError") {
            setErrorType("TIMEOUT");
          } else {
            setErrorType("ERROR");
          }
        }
      } finally {
        if (isMounted) {
          setLoadingBusiness(false);
        }
      }
    }

    if (slug) {
      fetchBusinessData();
    }

    return () => {
      isMounted = false;
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [slug]);

  // Real-time Available Slots loader (hides expired & full slots)
  const fetchSlots = useCallback(async () => {
    if (!business?.id || !selectedService?.id || !selectedDate) return;

    setLoadingSlots(true);
    setSelectedSlot(null);

    try {
      const staffParam = selectedStaff?.id ? `&staffId=${encodeURIComponent(selectedStaff.id)}` : "";
      const url = `/api/book/slots?businessId=${encodeURIComponent(business.id)}&serviceId=${encodeURIComponent(selectedService.id)}&date=${encodeURIComponent(selectedDate)}&serviceDuration=${selectedService.duration_minutes || 30}${staffParam}`;
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error("Could not retrieve availability slots");
      const data = await res.json();
      const openSlots = (data.slots || []).filter(
        (s: SlotItem) => s.available !== false && (s.remainingSpots ?? 1) > 0
      );
      setAvailableSlots(openSlots);
      if (data.staff && Array.isArray(data.staff)) {
        setStaffList(data.staff);
      }
    } catch (err) {
      console.error("Slots fetch error:", err);
      setAvailableSlots([]);
    } finally {
      setLoadingSlots(false);
    }
  }, [business?.id, selectedService?.id, selectedService?.duration_minutes, selectedDate, selectedStaff]);

  useEffect(() => {
    fetchSlots();
  }, [fetchSlots]);

  useEffect(() => {
    if (typeof window === "undefined" || step !== 2) return;
    const onFocus = () => {
      fetchSlots();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [step, fetchSlots]);

  // Generate QR Code upon confirmation
  useEffect(() => {
    if (confirmationData && confirmationData.managementToken) {
      const manageUrl = `${typeof window !== "undefined" ? window.location.origin : "https://visroslot.com"}/book/manage/${confirmationData.managementToken}`;
      QRCode.toDataURL(manageUrl, { width: 220, margin: 2 }, (err, url) => {
        if (!err && url) {
          setQrDataUrl(url);
        }
      });
    }
  }, [confirmationData]);

  // Submit appointment booking
  const handleConfirmAppointment = async () => {
    if (!business?.id || !selectedService?.id || !selectedSlot || !selectedDate) {
      setSubmitError("Please complete all booking selections.");
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setSubmitError("You appear to be offline. Bookings require live server verification—please reconnect and retry.");
      setSubmitting(false);
      return;
    }

    try {
      emitFunnelEvent("BOOKING_SUBMITTED");
      const res = await fetch("/api/book/appointment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: business.id,
          serviceId: selectedService.id,
          staffId: selectedStaff?.id || undefined,
          appointmentDate: selectedDate,
          startTime: selectedSlot.startTime,
          endTime: selectedSlot.endTime,
          customerName: customer.fullName.trim(),
          customerEmail: customer.email.trim(),
          customerPhone: customer.phone.trim(),
          customerNotes: customer.notes.trim(),
          dpdpConsent: true,
          marketingConsent: false,
          isMinor: false,
          parentalConsentVerified: false,
          guardianEmail: null,
          consentTimestamp: new Date().toISOString(),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (data.error === "QUOTA_EXCEEDED") {
          setQuotaCheck({ isQuotaReached: true, quota: 300, currentUsage: data.usage || 300 });
          throw new Error("Monthly booking quota reached. No new appointments can be booked at this time.");
        }
        if (res.status === 409 || data.error === "SLOT_EXPIRED") {
          // Double booking / capacity lock / expiration handled atomically — immediately refresh slots
          void fetchSlots();
          setStep(2); // take back to slot selection
          throw new Error(data.message || "This slot is no longer available. Please select another time.");
        }
        throw new Error(data.message || data.error || "Failed to confirm booking.");
      }

      emitFunnelEvent("BOOKING_CONFIRMED");
      setConfirmationData(data);
      // Save lightweight revisit profile per business so subsequent visits auto-show customer data & pre-fill details
      if (business?.id && typeof window !== "undefined") {
        try {
          const profilePayload = {
            customerId: data.customerId,
            customerCode: data.customerCode,
            fullName: customer.fullName.trim(),
            phone: customer.phone.trim(),
            email: customer.email.trim(),
            managementToken: data.managementToken,
          };
          localStorage.setItem(`visroslot_cust_${business.id}`, JSON.stringify(profilePayload));
          setSavedRevisitProfile(profilePayload);
        } catch {
          // ignore storage quota errors
        }
      }
      setStep(5);
      // Immediately refresh slot availability in background after booking confirmation
      void fetchSlots();
    } catch (err: any) {
      setSubmitError(err.message || "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const copyBookingUrl = () => {
    if (typeof window !== "undefined") {
      navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleShareWhatsApp = () => {
    if (typeof window !== "undefined") {
      const text = encodeURIComponent(`Book an appointment with ${business?.name || "us"} online: ${window.location.href}`);
      window.open(`https://api.whatsapp.com/send?text=${text}`, "_blank", "noopener,noreferrer");
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `Book with ${business?.name || "VisroSlot"}`,
          text: `Schedule your appointment online with ${business?.name}`,
          url: window.location.href,
        });
        return;
      } catch (e: any) {
        if (e?.name === "AbortError") return;
      }
    }
    copyBookingUrl();
    handleShareWhatsApp();
  };

  // State 1: Text-Only Page Loading State
  if (loadingBusiness) {
    return (
      <div className="min-h-screen bg-[#FAF9F3] dark:bg-[#10251D] text-slate-900 dark:text-white font-sans flex items-center justify-center p-6 transition-colors">
        <LoadingText label="Loading" className="text-sm font-medium text-[#404944] dark:text-[#D8DED8]" />
      </div>
    );
  }

  // State 2: Invalid / Not Found State
  if (errorType === "NOT_FOUND") {
    return (
      <div className="min-h-screen bg-[#FAF9F3] dark:bg-[#10251D] text-slate-900 dark:text-white flex flex-col items-center justify-center p-6 text-center">
        <div className="w-14 h-14 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[#046A38] flex items-center justify-center mb-4 shadow-sm">
          <AlertCircle className="w-7 h-7" />
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
          Booking Page Not Found
        </h1>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 max-w-md leading-relaxed">
          {errorMessage || "We couldn't find this booking page. Please check the address or contact the business."}
        </p>
        <Link
          href="/"
          className="mt-6 px-6 py-2.5 rounded-xl bg-[#046A38] text-white font-medium text-xs shadow-sm hover:bg-[#043D2E] transition-colors"
        >
          Return to Home
        </Link>
      </div>
    );
  }

  // State 3: Expired or Paused Subscription State (Link Paused)
  if (errorType === "UNPAID_INACTIVE") {
    return (
      <div className="min-h-screen bg-[#FAF9F3] dark:bg-[#10251D] text-slate-900 dark:text-white flex flex-col items-center justify-center p-6 text-center">
        <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-[#043D2E]/40 border border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-4 shadow-sm">
          <AlertCircle className="w-7 h-7" />
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
          Bookings Temporarily Unavailable
        </h1>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 max-w-md leading-relaxed">
          {errorMessage || "This business's booking service is temporarily paused. Please contact the business directly."}
        </p>
        <Link
          href="/"
          className="mt-6 px-6 py-2.5 rounded-xl bg-[#046A38] text-white font-medium text-xs shadow-sm hover:bg-[#043D2E] transition-colors"
        >
          Return to Home
        </Link>
      </div>
    );
  }

  // State 4: Generic Error or Timeout
  if (errorType === "ERROR" || errorType === "TIMEOUT" || !business) {
    return (
      <div className="min-h-screen bg-[#FAF9F3] dark:bg-[#10251D] text-slate-900 dark:text-white flex flex-col items-center justify-center p-6 text-center">
        <div className="w-14 h-14 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-red-500 flex items-center justify-center mb-4 shadow-sm">
          <AlertCircle className="w-7 h-7" />
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
          Something went wrong
        </h1>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 max-w-md leading-relaxed">
          Something went wrong. Please check your internet connection and try again.
        </p>
        <button
          onClick={() => window.location.reload()}
          className="mt-6 px-6 py-2.5 rounded-xl bg-[#046A38] text-white font-medium text-xs shadow-sm hover:bg-[#043D2E] transition-colors"
        >
          Try Again
        </button>
      </div>
    );
  }

  const businessLogo = business.logo_url || (business as any).logoUrl;
  const hasCustomLogo = Boolean(businessLogo);

  const addressParts = [
    business.address,
    business.landmark,
    business.city,
    business.state,
    business.postal_code,
  ].filter(Boolean);
  const formattedAddress = addressParts.join(", ");
  const hasGoogleMapsLink = Boolean(
    normalizeGoogleMapsUrl(business.google_maps_url || business.googleMapsUrl)
  );
  const hasLocationInfo = Boolean(
    formattedAddress || hasGoogleMapsLink || (business.latitude && business.longitude)
  );
  const directionsUrl = resolveBusinessDirectionsUrl(business, formattedAddress);

  return (
    <div className="min-h-screen bg-[#FAF9F3] dark:bg-[#10251D] text-[#10251D] dark:text-[#FFFFFF] font-sans transition-colors">
      {/* Top Support Bar */}
      <aside className="bg-[#043D2E] text-white border-b border-[#D8DED8]/20 py-1.5 px-4 sm:px-8 text-xs font-mono">
        <div className="max-w-7xl mx-auto flex justify-end items-center gap-5 text-[11px]">
          <a href="tel:+919391354003" className="flex items-center gap-1.5 text-[#9EF6B6] hover:underline">
            <Phone className="w-3.5 h-3.5" />
            <span>Helpline: +91 93913 54003</span>
          </a>
        </div>
      </aside>

      {/* Brand Header */}
      <header className="sticky top-0 z-40 bg-[#FFFFFF] dark:bg-[#043D2E] border-b border-[#D8DED8] dark:border-[#D8DED8]/20 shadow-xs">
        <div className="flex justify-between items-center w-full px-4 sm:px-8 max-w-7xl mx-auto h-16">
          <div className="flex items-center gap-3 sm:gap-6">
            <BackNavButton variant="header" fallbackHref="/" />
            <VisroSlotLogo size="sm" href="/" />
            <nav className="hidden md:flex items-center space-x-6 text-xs font-semibold text-[#404944] dark:text-[#D8DED8]">
              <Link href="/" className="hover:text-[#046A38] dark:hover:text-[#9EF6B6] transition-colors">Directory</Link>
              <button onClick={() => setAiMode("my-appointments")} className="hover:text-[#046A38] dark:hover:text-[#9EF6B6] transition-colors">My Bookings</button>
              <Link href="/contact" className="hover:text-[#046A38] dark:hover:text-[#9EF6B6] transition-colors">Support</Link>
            </nav>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={handleNativeShare}
              className="p-2 rounded-lg bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/20 text-[#404944] dark:text-[#D8DED8] hover:text-[#046A38] shadow-xs"
              title="Share Booking Page"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <div className="max-w-5xl mx-auto py-8 px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Storefront Hero Banner (Image 3) */}
        <section className="bg-[#FFFFFF] dark:bg-[#043D2E] rounded-xl border border-[#D8DED8] dark:border-[#D8DED8]/20 p-6 sm:p-8 shadow-sm">
          <div className="space-y-4">
            {/* Storefront Information */}
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="px-2.5 py-1 bg-[#FAF9F3] dark:bg-[#10251D] text-[#043D2E] dark:text-[#9EF6B6] border border-[#046A38]/20 rounded-full text-[10px] font-mono font-bold tracking-wider uppercase">
                  {business.category || "HAIR ARTISTRY, ORGANIC SPA & GROOMING"}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#046A38]/10 text-[#046A38] dark:bg-[#9EF6B6]/15 dark:text-[#9EF6B6] rounded-full text-[10px] font-mono font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>VISROSLOT Verified Flagship</span>
                </span>
              </div>

              <div className="flex items-start gap-4">
                {hasCustomLogo && (
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/20 flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={businessLogo}
                      alt={business.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h1 className="font-display text-2xl sm:text-3xl md:text-4xl font-black text-[#10251D] dark:text-white tracking-tight">
                    {business.name}
                  </h1>
                  {formattedAddress && (
                    <p className="text-xs sm:text-sm text-[#404944] dark:text-[#D8DED8] flex items-center gap-1.5 mt-1">
                      <MapPin className="w-4 h-4 text-[#046A38] dark:text-[#9EF6B6] shrink-0" />
                      <span>{formattedAddress}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Rating & Badges (Verified real reviews only — no fake defaults) */}
              <div className="flex flex-wrap items-center gap-4 pt-1">
                {reviewsData.totalReviews > 0 ? (
                  <a
                    href="#client-reviews"
                    className="flex items-center gap-1.5 px-3 py-1 bg-[#FAF9F3] dark:bg-[#10251D] rounded-lg border border-[#D8DED8] dark:border-[#D8DED8]/20 text-xs font-mono hover:border-[#046A38]/50 transition-colors"
                  >
                    <Star className="w-3.5 h-3.5 fill-[#046A38] text-[#046A38]" />
                    <span className="font-bold text-[#10251D] dark:text-white">
                      {reviewsData.averageRating.toFixed(1)}
                    </span>
                    <span className="text-[#707974] dark:text-[#A7B9AA]">
                      ({reviewsData.totalReviews} verified {reviewsData.totalReviews === 1 ? "review" : "reviews"})
                    </span>
                  </a>
                ) : (
                  <div className="flex items-center gap-1.5 px-3 py-1 bg-[#FAF9F3] dark:bg-[#10251D] rounded-lg border border-[#D8DED8] dark:border-[#D8DED8]/20 text-xs font-mono text-[#707974] dark:text-[#A7B9AA]">
                    <Star className="w-3.5 h-3.5 text-[#046A38]" />
                    <span>New Listing • Verified Business</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-[#404944] dark:text-[#D8DED8]">
                  <span className="flex items-center gap-1 text-[#046A38] dark:text-[#9EF6B6]">
                    <Check className="w-3.5 h-3.5" /> Instant Confirmation
                  </span>
                  <span className="flex items-center gap-1 text-[#046A38] dark:text-[#9EF6B6]">
                    <Check className="w-3.5 h-3.5" /> 0% Customer Fees
                  </span>
                  <span className="hidden sm:flex items-center gap-1 text-[#046A38] dark:text-[#9EF6B6]">
                    <ShieldCheck className="w-3.5 h-3.5" /> Sanitized Stations &amp; Buffer Control
                  </span>
                </div>
              </div>
            </div>

          {business.description && (
            <p className="text-xs text-[#404944] dark:text-[#D8DED8] leading-relaxed border-t border-[#D8DED8] dark:border-[#D8DED8]/20 pt-4 mt-4">
              {business.description}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-4 text-xs text-[#707974] dark:text-[#A7B9AA] pt-3 border-t border-[#D8DED8] dark:border-[#D8DED8]/20 mt-3 font-mono">
            {business.phone && (
              <a href={`tel:${business.phone}`} className="flex items-center gap-1.5 hover:text-[#046A38]">
                <Phone className="w-3.5 h-3.5 text-[#046A38]" /> {business.phone}
              </a>
            )}
            {business.email && (
              <a href={`mailto:${business.email}`} className="flex items-center gap-1.5 hover:text-[#046A38]">
                <Mail className="w-3.5 h-3.5" /> {business.email}
              </a>
            )}
            {hasLocationInfo && (
              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 text-[#046A38] dark:text-[#9EF6B6] hover:underline"
              >
                <Navigation className="w-3.5 h-3.5" /> Directions
              </a>
            )}
          </div>
        </section>

        {/* Returning Customer Revisit Banner (auto-shows profile & history on revisit) */}
        {savedRevisitProfile && aiMode === "book" && step < 5 && (
          <div className="p-4 rounded-xl bg-white dark:bg-[#043D2E] border border-[#046A38]/25 shadow-2xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#046A38] dark:text-[#9EF6B6]">
                  Welcome Back • {savedRevisitProfile.customerCode || "Saved Profile"}
                </div>
                <div className="text-sm font-bold text-[#10251D] dark:text-white">
                  {savedRevisitProfile.fullName} ({savedRevisitProfile.phone})
                </div>
              </div>
              <div className="flex items-center gap-2">
                {typeof savedRevisitProfile.totalCount === "number" && savedRevisitProfile.totalCount > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-[#EBF4EE] text-[#046A38] text-[11px] font-semibold">
                    {savedRevisitProfile.totalCount}{" "}
                    {savedRevisitProfile.totalCount === 1 ? "Booking" : "Bookings"}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (business?.id && typeof window !== "undefined") {
                      localStorage.removeItem(`visroslot_cust_${business.id}`);
                    }
                    setSavedRevisitProfile(null);
                    setCustomer({ fullName: "", email: "", phone: "", notes: "" });
                  }}
                  className="text-[11px] font-medium text-slate-500 hover:text-slate-900 underline cursor-pointer"
                >
                  Not you? New customer
                </button>
              </div>
            </div>
            {Array.isArray(savedRevisitProfile.recentAppointments) &&
              savedRevisitProfile.recentAppointments.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Your Recent Appointments
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {savedRevisitProfile.recentAppointments.slice(0, 2).map((apt: any) => (
                      <div
                        key={apt.id || apt.booking_reference}
                        className="px-2.5 py-1.5 rounded-lg bg-[#FAF9F3] dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 text-[11px] flex items-center justify-between gap-2"
                      >
                        <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {apt.service_name || "Appointment"}
                        </span>
                        <span className="font-mono text-slate-500 shrink-0">
                          {apt.appointment_date} {String(apt.start_time || "").slice(0, 5)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
          </div>
        )}

        {/* 7-Step Multi-Stage Journey Navigation with Step-by-Step Unlock */}
        <div id="booking-wizard-section" className="bg-[#FFFFFF] dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20 rounded-xl p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1 text-xs font-mono">
            <div className="flex items-center gap-2">
              <h2 className="font-bold text-[#10251D] dark:text-white uppercase tracking-wider">
                7-Step Customer Booking Experience
              </h2>
            </div>
            <div className="flex items-center gap-2 text-[#707974] dark:text-[#A7B9AA]">
              <span>
                {step === 5
                  ? "Step 7 of 7: Confirmed"
                  : step === 4
                  ? "Step 6 of 7: Review"
                  : step === 3
                  ? "Step 5 of 7: Details"
                  : step === 2
                  ? selectedSlot
                    ? "Step 4 of 7: Date & Time"
                    : "Step 3 of 7: Specialist"
                  : selectedService
                  ? "Step 2 of 7: Treatment Selected"
                  : "Step 2 of 7: Treatment Active"}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {[
              {
                s: 1,
                title: "Discovery",
                sub: "Storefront Profile",
                stepTarget: 1,
                unlocked: true,
                completed: true,
                active: false,
              },
              {
                s: 2,
                title: "Treatment",
                sub: selectedService ? selectedService.name : "Select Service",
                stepTarget: 1,
                unlocked: true,
                completed: !!selectedService,
                active: step === 1,
              },
              {
                s: 3,
                title: "Specialist",
                sub: selectedStaff ? selectedStaff.name : selectedService ? "Any Specialist" : "Choose Staff",
                stepTarget: 2,
                unlocked: !!selectedService,
                completed: !!selectedService && (selectedStaff !== undefined),
                active: step === 2 && !selectedSlot,
              },
              {
                s: 4,
                title: "Date & Time",
                sub: selectedSlot ? `${selectedDate.slice(5)} ${selectedSlot.formattedTime}` : "Select Opening",
                stepTarget: 2,
                unlocked: !!selectedService,
                completed: !!selectedService && !!selectedSlot,
                active: step === 2 && !!selectedSlot,
              },
              {
                s: 5,
                title: "Details",
                sub: customer.fullName ? customer.fullName : "Client Info",
                stepTarget: 3,
                unlocked: !!selectedService && !!selectedSlot,
                completed: !!selectedService && !!selectedSlot && !!customer.fullName.trim() && customer.phone.trim().length >= 10,
                active: step === 3,
              },
              {
                s: 6,
                title: "Review",
                sub: "Summary & Mode",
                stepTarget: 4,
                unlocked: !!selectedService && !!selectedSlot && !!customer.fullName.trim() && customer.phone.trim().length >= 10,
                completed: step === 5,
                active: step === 4,
              },
              {
                s: 7,
                title: "Confirmed",
                sub: "Pass & Voucher",
                stepTarget: 5,
                unlocked: step === 5,
                completed: step === 5,
                active: step === 5,
              },
            ].map((tab) => {
              if (!tab.unlocked) {
                return (
                  <button
                    key={tab.s}
                    disabled
                    type="button"
                    title={`Step ${tab.s} is locked. Complete previous step to unlock.`}
                    className="flex flex-col p-2.5 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-slate-400 dark:text-slate-600 cursor-not-allowed opacity-60 text-left transition-all select-none"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center bg-slate-200 dark:bg-slate-800 text-slate-500">
                        {tab.s}
                      </span>
                      <Lock className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                    </div>
                    <span className="text-xs font-semibold truncate text-slate-400 dark:text-slate-500">{tab.title}</span>
                    <span className="text-[10px] text-slate-400/80 truncate font-mono">Locked</span>
                  </button>
                );
              }

              if (tab.active) {
                return (
                  <button
                    key={tab.s}
                    type="button"
                    onClick={() => {
                      setAiMode("book");
                      setStep(tab.stepTarget);
                    }}
                    className="flex flex-col p-2.5 rounded-lg border-2 border-[#046A38] bg-[#046A38]/10 text-[#043D2E] dark:text-[#9EF6B6] text-left transition-all ring-2 ring-[#046A38]/20 shadow-xs cursor-pointer"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center bg-[#046A38] text-white">
                        {tab.s}
                      </span>
                      <span className="text-[9px] font-mono font-bold text-[#046A38] dark:text-[#9EF6B6] uppercase tracking-wider">Active</span>
                    </div>
                    <span className="text-xs font-black truncate">{tab.title}</span>
                    <span className="text-[10px] text-[#046A38] dark:text-[#9EF6B6] truncate font-semibold">{tab.sub}</span>
                  </button>
                );
              }

              if (tab.completed) {
                return (
                  <button
                    key={tab.s}
                    type="button"
                    onClick={() => {
                      setAiMode("book");
                      setStep(tab.stepTarget);
                    }}
                    title={`Step ${tab.s} Completed. Click to edit.`}
                    className="flex flex-col p-2.5 rounded-lg border border-emerald-300 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 text-slate-800 dark:text-slate-200 hover:border-[#046A38] text-left transition-all cursor-pointer shadow-2xs"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center bg-[#046A38] text-white">
                        <Check className="w-3 h-3 text-white" />
                      </span>
                      <span className="text-[9px] font-mono text-[#046A38] dark:text-[#9EF6B6] font-bold uppercase">Done</span>
                    </div>
                    <span className="text-xs font-bold truncate text-[#10251D] dark:text-white">{tab.title}</span>
                    <span className="text-[10px] text-[#046A38] dark:text-[#9EF6B6] truncate font-medium">{tab.sub}</span>
                  </button>
                );
              }

              return (
                <button
                  key={tab.s}
                  type="button"
                  onClick={() => {
                    setAiMode("book");
                    setStep(tab.stepTarget);
                  }}
                  className="flex flex-col p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:border-[#046A38] text-left transition-all cursor-pointer shadow-2xs"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      {tab.s}
                    </span>
                    <Unlock className="w-3 h-3 text-[#046A38]" />
                  </div>
                  <span className="text-xs font-bold truncate">{tab.title}</span>
                  <span className="text-[10px] text-slate-500 truncate">{tab.sub}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Quota Banner */}
        {quotaCheck?.isQuotaReached ? (
          <div className="p-6 rounded-2xl bg-emerald-50 dark:bg-[#043D2E]/40 border border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-200 space-y-3">
            <h2 className="font-display text-lg font-bold">
              Monthly Booking Limit Reached
            </h2>
            <p className="text-xs text-amber-900/80 dark:text-amber-300 leading-relaxed">
              This business has reached its monthly quota for bookings. Please contact the business directly to schedule your appointment.
            </p>
          </div>
        ) : aiMode === "explore" ? (
          /* Explore Services Screen */
          <CustomerAiExploreServices
            business={business}
            services={services}
            onBack={() => setAiMode("book")}
            onBookService={(srv) => {
              setSelectedService(srv);
              setAiMode("book");
              setStep(2);
            }}
          />
        ) : aiMode === "my-appointments" ? (
          /* My Appointments Screen */
          <CustomerAiMyAppointments
            business={business}
            onBack={() => setAiMode("book")}
            onReschedule={(appt) => {
              setSelectedApptForAction(appt);
              setAiMode("reschedule");
            }}
            onCancel={(appt) => {
              setSelectedApptForAction(appt);
              setAiMode("cancel");
            }}
          />
        ) : aiMode === "reschedule" ? (
          /* Reschedule Appointment Screen */
          <CustomerAiReschedule
            business={business}
            initialAppointment={selectedApptForAction}
            onBack={() => setAiMode("book")}
            onSuccess={() => setAiMode("book")}
          />
        ) : aiMode === "cancel" ? (
          /* Cancel Booking Screen */
          <CustomerAiCancel
            business={business}
            initialAppointment={selectedApptForAction}
            onBack={() => setAiMode("book")}
            onSuccess={() => setAiMode("book")}
          />
        ) : (
          /* Dedicated Booking Wizard (Step-by-Step Experience) */
          <>
            {submitError && (
              <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            {/* STEP 1: Select Service */}
            {step === 1 && (
              <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Select a Service
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {services.length} available
                  </span>
                </div>

                <div className="space-y-2.5">
                  {services.length === 0 ? (
                    <div className="py-8 text-center text-slate-400 text-xs">
                      No services currently listed.
                    </div>
                  ) : (
                    services.map((s) => {
                      const isSelected = selectedService?.id === s.id;
                      return (
                        <button
                          key={s.id}
                          onClick={() => setSelectedService(s)}
                          className={`w-full p-4 rounded-xl border text-left flex items-center justify-between gap-4 transition-all ${
                            isSelected
                              ? "border-[#046A38] bg-[#046A38]/10 text-slate-900 dark:text-white ring-1 ring-[#046A38]"
                              : "border-slate-200 dark:border-slate-800 hover:border-slate-300 text-slate-800 dark:text-slate-200"
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="font-semibold text-sm">{s.name}</div>
                            {s.description && (
                              <div className="text-xs text-slate-500 dark:text-slate-400">
                                {s.description}
                              </div>
                            )}
                            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 pt-0.5">
                              <Clock className="w-3.5 h-3.5 text-[#046A38]" />
                              <span>{s.duration_minutes || (s as any).duration || 30} mins</span>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div className="font-display text-base font-bold text-slate-900 dark:text-white">
                              ₹{Number(s.price || 0).toLocaleString("en-IN")}
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                  <button
                    disabled={!selectedService}
                    onClick={() => setStep(2)}
                    className="px-6 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#043D2E] text-white text-xs font-semibold shadow-xs flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                  >
                    <span>Continue to Date & Time</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 2: Select Specialist & Date & Time Slot */}
            {step === 2 && (
              <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
                <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Choose Specialist, Date & Time
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Service: <strong>{selectedService?.name}</strong> • ₹{selectedService?.price} ({selectedService?.duration_minutes || (selectedService as any)?.duration || 30} mins)
                  </p>
                </div>

                {/* Specialist Selection */}
                {staffList.length > 0 && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                      Preferred Specialist
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedStaff(null)}
                        className={`p-3 rounded-xl text-xs text-left border transition-all ${
                          !selectedStaff
                            ? "bg-[#043D2E] text-white border-[#043D2E] dark:bg-[#046A38] dark:border-[#046A38]"
                            : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400"
                        }`}
                      >
                        <div className="font-bold">Any Specialist</div>
                        <div className="text-[10px] opacity-75">Fastest opening</div>
                      </button>
                      {staffList.map((st) => {
                        const isChosen = selectedStaff?.id === st.id;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => setSelectedStaff(st)}
                            className={`p-3 rounded-xl text-xs text-left border transition-all ${
                              isChosen
                                ? "bg-[#043D2E] text-white border-[#043D2E] dark:bg-[#046A38] dark:border-[#046A38]"
                                : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400"
                            }`}
                          >
                            <div className="font-bold truncate">{st.name}</div>
                            <div className="text-[10px] opacity-75 truncate">{st.role || "Specialist"}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Select Appointment Date
                    </label>
                    <span className="text-[11px] font-mono text-[#046A38] dark:text-emerald-400">
                      {selectedDate}
                    </span>
                  </div>
                  {(() => {
                    const todayZonedStr = getZonedNowParts(resolveBusinessTimezone(business)).dateStr;
                    const [curY, curM] = todayZonedStr.split("-").map(Number);
                    const canGoPrev =
                      calendarMonth.year > curY ||
                      (calendarMonth.year === curY && calendarMonth.month > curM - 1);
                    const firstWeekday = new Date(calendarMonth.year, calendarMonth.month, 1).getDay();
                    const daysInMonth = new Date(calendarMonth.year, calendarMonth.month + 1, 0).getDate();
                    const monthLabel = new Date(calendarMonth.year, calendarMonth.month, 1).toLocaleDateString("en-IN", {
                      month: "long",
                      year: "numeric",
                    });
                    const weekdayKeys = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
                    const wh = (business as any)?.working_hours || (business as any)?.business_hours || {};

                    return (
                      <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                        <div className="flex items-center justify-between">
                          <button
                            type="button"
                            disabled={!canGoPrev}
                            onClick={() =>
                              setCalendarMonth((prev) =>
                                prev.month === 0 ? { year: prev.year - 1, month: 11 } : { year: prev.year, month: prev.month - 1 }
                              )
                            }
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 disabled:opacity-30 hover:bg-white dark:hover:bg-slate-900 cursor-pointer"
                            aria-label="Previous month"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <span className="text-xs font-bold text-slate-900 dark:text-white">{monthLabel}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setCalendarMonth((prev) =>
                                prev.month === 11 ? { year: prev.year + 1, month: 0 } : { year: prev.year, month: prev.month + 1 }
                              )
                            }
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-white dark:hover:bg-slate-900 cursor-pointer"
                            aria-label="Next month"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-mono font-bold text-slate-400">
                          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                            <div key={d}>{d}</div>
                          ))}
                        </div>
                        <div className="grid grid-cols-7 gap-1">
                          {Array.from({ length: firstWeekday }).map((_, i) => (
                            <div key={`pad_${i}`} />
                          ))}
                          {Array.from({ length: daysInMonth }).map((_, idx) => {
                            const dayNum = idx + 1;
                            const iso = `${calendarMonth.year}-${String(calendarMonth.month + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
                            const isPast = iso < todayZonedStr;
                            const dayOfWeekName = weekdayKeys[new Date(calendarMonth.year, calendarMonth.month, dayNum).getDay()];
                            const dayHrs = wh?.[dayOfWeekName];
                            const isClosed = Boolean(dayHrs && (dayHrs.isOpen === false || dayHrs.is_open === false || dayHrs.closed === true));
                            const isHoliday = holidayDates.includes(iso);
                            const isDisabled = isPast || isClosed || isHoliday;
                            const isPicked = selectedDate === iso;

                            return (
                              <button
                                key={iso}
                                type="button"
                                disabled={isDisabled}
                                onClick={() => setSelectedDate(iso)}
                                className={`h-9 rounded-lg text-xs font-semibold transition-all ${
                                  isPicked
                                    ? "bg-[#046A38] text-white shadow-xs"
                                    : isDisabled
                                    ? "text-slate-300 dark:text-slate-700 cursor-not-allowed line-through"
                                    : "bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:border-[#046A38] cursor-pointer"
                                }`}
                                title={isPast ? "Past date unavailable" : isHoliday ? "Holiday / Blocked date" : isClosed ? "Closed" : `Select ${iso}`}
                              >
                                {dayNum}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
                </div>

                <div className="space-y-2 pt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Available Time Slots
                    </span>
                    {loadingSlots && (
                      <span className="text-xs text-[#046A38] flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" /> Checking openings...
                      </span>
                    )}
                  </div>

                  {loadingSlots ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      Loading available times...
                    </div>
                  ) : availableSlots.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950 rounded-xl">
                      No open slots available on this date. Please pick another day.
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                      {availableSlots.map((slot) => {
                        const isSelected = selectedSlot?.startTime === slot.startTime;
                        const hasSpotBadge = Boolean(
                          slot.statusLabel && slot.statusLabel !== "Available"
                        );
                        return (
                          <button
                            key={slot.startTime}
                            onClick={() => setSelectedSlot(slot)}
                            className={`p-2.5 rounded-xl text-xs font-medium border text-center transition-all flex flex-col items-center justify-center gap-0.5 ${
                              isSelected
                                ? "bg-[#046A38] text-white border-[#046A38]"
                                : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white hover:border-[#046A38]"
                            }`}
                          >
                            <span>{slot.formattedTime}</span>
                            {hasSpotBadge && (
                              <span
                                className={`text-[10px] font-mono font-semibold ${
                                  isSelected
                                    ? "text-emerald-100"
                                    : slot.remainingSpots === 1
                                    ? "text-amber-600 dark:text-amber-400"
                                    : "text-[#046A38] dark:text-emerald-400"
                                }`}
                              >
                                {slot.statusLabel}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Payment Method</span>
                  <span className="font-bold text-[#046A38] dark:text-[#9EF6B6]">💵 Pay on Store</span>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Back
                  </button>
                  <button
                    disabled={!selectedSlot}
                    onClick={() => setStep(3)}
                    className="px-6 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#043D2E] text-white text-xs font-semibold shadow-xs flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                  >
                    <span>Enter Your Details</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: Customer Details Form */}
            {step === 3 && (
              <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
                <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Your Contact Information
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    We will send your confirmation details here.
                  </p>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      placeholder={`e.g. ${randomExample.name}`}
                      value={customer.fullName}
                      onChange={(e) => setCustomer({ ...customer, fullName: e.target.value })}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#046A38]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      pattern="[0-9]{10}"
                      maxLength={10}
                      required
                      placeholder={`e.g. ${randomExample.phone}`}
                      value={customer.phone}
                      onChange={(e) => setCustomer({ ...customer, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#046A38]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Notes for the business (optional)
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Any preferences or specific requirements..."
                      value={customer.notes}
                      onChange={(e) => setCustomer({ ...customer, notes: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#046A38]"
                    />
                  </div>

                  {/* DPDP Act 2023 Consent Management & Age Safeguard (Non-preselected) */}
                  <div className="pt-3 pb-1 space-y-2.5 border-t border-slate-100 dark:border-slate-800">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        required
                        checked={dpdpConsent}
                        onChange={(e) => setDpdpConsent(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#046A38] focus:ring-[#046A38] cursor-pointer shrink-0"
                      />
                      <span className="text-[11px] text-slate-600 dark:text-slate-300 leading-tight">
                        I consent to VISROSLOT and {business?.name || "this business"} processing my contact details strictly for appointment booking and notifications under the{" "}
                        <Link href="/privacy-policy" target="_blank" className="text-[#046A38] dark:text-[#9EF6B6] underline font-semibold">
                          Privacy Policy
                        </Link>
                        ,{" "}
                        <Link href="/terms" target="_blank" className="text-[#046A38] dark:text-[#9EF6B6] underline font-semibold">
                          Terms
                        </Link>
                        , and{" "}
                        <Link href="/data-deletion" target="_blank" className="text-[#046A38] dark:text-[#9EF6B6] underline font-semibold">
                          Data Deletion Notice
                        </Link>
                        .
                      </span>
                    </label>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Payment Method</span>
                  <span className="font-bold text-[#046A38] dark:text-[#9EF6B6]">💵 Pay on Store</span>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Back
                  </button>
                  <button
                    type="button"
                    disabled={
                      !customer.fullName.trim() ||
                      customer.phone.replace(/\D/g, "").length !== 10 ||
                      !dpdpConsent
                    }
                    onClick={() => {
                      const digits = customer.phone.replace(/\D/g, "");
                      const normalized10 =
                        digits.length === 12 && digits.startsWith("91")
                          ? digits.slice(2)
                          : digits.length === 11 && digits.startsWith("0")
                          ? digits.slice(1)
                          : digits;
                      const validPhone =
                        normalized10.length === 10
                          ? /^[6-9]\d{9}$/.test(normalized10)
                          : digits.length >= 10 && digits.length <= 15;
                      if (!validPhone) {
                        setSubmitError("Please enter a valid 10 or 11-digit mobile number.");
                        return;
                      }
                      setSubmitError(null);
                      setStep(4);
                    }}
                    className="px-6 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#043D2E] text-white text-xs font-semibold shadow-xs flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                  >
                    <span>Review Booking</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 4: Review Booking Summary */}
            {step === 4 && (
              <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
                <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Review Appointment Summary
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Please review your booking details before confirming.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200/60 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">Service</span>
                    <span className="font-semibold text-slate-900 dark:text-white">{selectedService?.name}</span>
                  </div>
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200/60 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">Date & Time</span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {selectedDate} at {selectedSlot?.formattedTime}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200/60 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">Specialist</span>
                    <span className="font-semibold text-[#046A38]">
                      {selectedStaff?.name || "Any Available Specialist"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200/60 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">Duration</span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {selectedService?.duration_minutes || (selectedService as any)?.duration || 30} Minutes
                    </span>
                  </div>
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200/60 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">Customer Details</span>
                    <div className="text-right">
                      <div className="font-semibold text-slate-900 dark:text-white">{customer.fullName}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{customer.phone}</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-slate-500 dark:text-slate-400">Price</span>
                    <span className="font-display text-base font-bold text-[#046A38]">
                      ₹{Number(selectedService?.price || 0).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">Privacy Notice &amp; Consent</span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#046A38] dark:text-[#9EF6B6] font-bold">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>DPDP Section 6 Recorded</span>
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 text-xs font-mono">
                  <div className="p-2.5 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40">
                    <div className="text-[10px] text-slate-500 uppercase">Appointment Mode</div>
                    <div className="font-bold text-[#046A38] dark:text-[#9EF6B6]">💵 Pay on Store</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] text-slate-500 uppercase">Cancellation Window</div>
                    <div className="font-bold text-slate-900 dark:text-white">
                      Up to {Number((business as any)?.cancellation_notice_hours || (business as any)?.min_advance_hours || 2)} hrs prior
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] text-slate-500 uppercase">Buffer Protocol</div>
                    <div className="font-bold text-[#046A38] dark:text-[#9EF6B6]">
                      {Number((business as any)?.buffer_minutes ?? 5) > 0
                        ? `${Number((business as any)?.buffer_minutes ?? 5)}-min Hygiene Gap`
                        : "Back-to-back Slots"}
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#FAF9F3] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                  {selectedStaff
                    ? `Your appointment is requested specifically with ${selectedStaff.name}.`
                    : "VisroSlot automatically assigns an available specialist to your booking."}
                </div>

                <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Payment Method</span>
                  <span className="font-bold text-[#046A38] dark:text-[#9EF6B6]">💵 Pay on Store</span>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Back
                  </button>

                  <button
                    disabled={submitting}
                    onClick={handleConfirmAppointment}
                    className="px-7 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#043D2E] text-white text-xs font-semibold shadow-xs flex items-center gap-2 disabled:opacity-50 transition-colors"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Confirming...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Confirm Appointment</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* STEP 5: State 5 - Success State */}
            {step === 5 && confirmationData && (
              <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm text-center space-y-5">
                <div className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-7 h-7" />
                </div>

                <div>
                  <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                    Your appointment has been confirmed.
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-md mx-auto">
                    We have saved your booking details.
                  </p>
                </div>

                {/* Booking summary */}
                <div className="max-w-md mx-auto rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-5 text-left space-y-3 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200/60 dark:border-slate-800">
                    <span className="text-slate-500">Booking Reference</span>
                    <span className="font-semibold text-slate-900 dark:text-white font-mono">
                      {confirmationData.bookingReference}
                    </span>
                  </div>

                  <div className="flex items-center justify-between pb-2 border-b border-slate-200/60 dark:border-slate-800">
                    <span className="text-slate-500">Business</span>
                    <div className="flex items-center gap-2">
                      {hasCustomLogo && (
                        <div className="w-6 h-6 rounded-full bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={businessLogo}
                            alt={business.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      <span className="font-semibold text-slate-900 dark:text-white">{business.name}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pb-2 border-b border-slate-200/60 dark:border-slate-800">
                    <span className="text-slate-500">Service</span>
                    <span className="font-semibold text-slate-900 dark:text-white">{selectedService?.name}</span>
                  </div>

                  <div className="flex items-center justify-between pb-2 border-b border-slate-200/60 dark:border-slate-800">
                    <span className="text-slate-500">Date & Time</span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {confirmationData.appointmentDate} at {selectedSlot?.formattedTime}
                    </span>
                  </div>

                  {confirmationData.assignedStaffName && (
                    <div className="flex items-center justify-between pb-2 border-b border-slate-200/60 dark:border-slate-800">
                      <span className="text-slate-500">Assigned Staff</span>
                      <span className="font-semibold text-[#046A38]">
                        {confirmationData.assignedStaffName}
                      </span>
                    </div>
                  )}

                  {hasLocationInfo && (
                    <div className="flex items-start justify-between pb-2 border-b border-slate-200/60 dark:border-slate-800 gap-3">
                      <span className="text-slate-500 shrink-0">Location</span>
                      <div className="text-right space-y-1">
                        {formattedAddress && (
                          <span className="font-medium text-slate-700 dark:text-slate-300 block">
                            {formattedAddress}
                          </span>
                        )}
                        <a
                          href={directionsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                        >
                          <Navigation className="w-3 h-3" /> Get Directions
                        </a>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-slate-500">Client</span>
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {customer.fullName} ({customer.phone})
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-slate-800">
                    <span className="text-slate-500 font-semibold">Total</span>
                    <span className="font-bold text-sm text-[#046A38] dark:text-emerald-400">
                      ₹{Number(selectedService?.price || 0).toLocaleString("en-IN")}
                    </span>
                  </div>

                  {/* QR Voucher */}
                  {qrDataUrl && (
                    <div className="pt-3 text-center space-y-2 border-t border-slate-200/60 dark:border-slate-800">
                      <div className="inline-block p-2 rounded-xl bg-white border border-slate-200 shadow-xs">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={qrDataUrl} alt="Booking QR code" className="w-32 h-32 mx-auto" />
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Scan or present at counter for check-in
                      </div>
                      <a
                        href={qrDataUrl}
                        download={`visroslot-booking-${confirmationData.bookingReference}.png`}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50"
                      >
                        <Download className="w-3.5 h-3.5" /> Download QR Code
                      </a>
                    </div>
                  )}

                  {confirmationData.managementToken && (
                    <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800 text-center">
                      <Link
                        href={`/book/manage/${confirmationData.managementToken}`}
                        className="text-xs text-[#046A38] hover:underline font-medium block"
                      >
                        Reschedule or cancel this booking
                      </Link>
                    </div>
                  )}
                </div>

                {/* Store Review After Booking Completed */}
                <div className="max-w-md mx-auto rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-5 text-left space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Rate {business.name}
                    </h3>
                    {reviewsData && (
                      <span className="text-[11px] font-mono text-slate-500">
                        Total: {reviewsData.totalReviews} reviews ({reviewsData.averageRating.toFixed(1)}★)
                      </span>
                    )}
                  </div>
                  {reviewSubmitted ? (
                    <div className="text-xs text-[#046A38] dark:text-emerald-400 font-medium flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      Thank you! Your store review has been published.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center gap-1.5">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            onClick={() => setReviewRating(star)}
                            className="p-1 cursor-pointer"
                            aria-label={`Rate ${star} stars`}
                          >
                            <Star
                              className={`w-5 h-5 ${
                                star <= reviewRating
                                  ? "fill-[#046A38] text-[#046A38]"
                                  : "text-slate-300 dark:text-slate-700"
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                      <textarea
                        value={reviewFeedback}
                        onChange={(e) => setReviewFeedback(e.target.value)}
                        rows={2}
                        placeholder="Share your experience with this store (optional)..."
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                      />
                      {reviewError && (
                        <p className="text-xs text-red-600">{reviewError}</p>
                      )}
                      <button
                        type="button"
                        disabled={reviewSubmitting}
                        onClick={async () => {
                          setReviewError(null);
                          setReviewSubmitting(true);
                          try {
                            const res = await fetch("/api/book/store-review", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                businessId: business.id,
                                bookingReference: confirmationData.bookingReference,
                                customerName: customer.fullName,
                                serviceName: selectedService?.name || "Appointment",
                                rating: reviewRating,
                                feedback: reviewFeedback,
                              }),
                            });
                            const data = await res.json();
                            if (!res.ok) {
                              setReviewError(data?.message || "Could not submit review.");
                            } else {
                              setReviewSubmitted(true);
                              setReviewsData((prev: any) => ({
                                averageRating: data.averageRating ?? prev?.averageRating ?? reviewRating,
                                totalReviews: data.totalReviews ?? (prev?.totalReviews || 0) + 1,
                                ratingBreakdown: data.ratingBreakdown ?? prev?.ratingBreakdown,
                                reviews: [
                                  {
                                    id: data.reviewId || String(Date.now()),
                                    customerName: customer.fullName,
                                    serviceName: selectedService?.name || "Appointment",
                                    rating: reviewRating,
                                    feedback: reviewFeedback,
                                    verifiedBooking: true,
                                    createdAt: new Date().toISOString(),
                                  },
                                  ...(prev?.reviews || []),
                                ],
                              }));
                            }
                          } catch {
                            setReviewError("Network error while submitting review.");
                          } finally {
                            setReviewSubmitting(false);
                          }
                        }}
                        className="w-full py-2 rounded-lg bg-[#046A38] hover:bg-[#043D2E] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {reviewSubmitting ? "Submitting..." : "Submit Store Review"}
                      </button>
                    </div>
                  )}
                </div>

                {/* Share options */}
                <div className="space-y-2 pt-1">
                  <span className="text-xs text-slate-500 block">
                    Share booking link
                  </span>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      onClick={handleShareWhatsApp}
                      className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 transition-colors"
                    >
                      Share on WhatsApp
                    </button>
                    <button
                      onClick={copyBookingUrl}
                      className="px-4 py-2 rounded-xl bg-slate-900 text-white dark:bg-slate-800 text-xs font-medium hover:bg-slate-800 transition-colors"
                    >
                      {copiedLink ? "Copied!" : "Copy Link"}
                    </button>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setStep(1);
                      setSelectedSlot(null);
                      setCustomer({ fullName: "", email: "", phone: "", notes: "" });
                      setConfirmationData(null);
                      setAiMode("my-appointments");
                    }}
                    className="px-4 py-2 rounded-xl bg-[#046A38] text-white text-xs font-semibold hover:bg-[#043D2E] shadow-xs"
                  >
                    My Bookings
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStep(1);
                      setSelectedSlot(null);
                      setCustomer((prev) => ({
                        fullName: savedRevisitProfile?.fullName || prev.fullName,
                        phone: savedRevisitProfile?.phone || prev.phone,
                        email: savedRevisitProfile?.email || prev.email,
                        notes: "",
                      }));
                      setConfirmationData(null);
                    }}
                    className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Book Another
                  </button>
                  <Link
                    href="/"
                    className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Home
                  </Link>
                </div>
              </div>
            )}
          </>
        )}

        {/* Genuine Customer Reviews & Ratings Section — shown only when real customers have reviewed */}
        {reviewsData.totalReviews > 0 && reviewsData.reviews.length > 0 && (
        <div id="client-reviews" className="p-6 sm:p-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <Star className="w-5 h-5 fill-[#046A38] text-[#046A38]" />
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Client Reviews & Ratings
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Verified reviews from customers who completed appointments with {business.name}
              </p>
            </div>

            <div className="flex items-baseline gap-2 bg-slate-50 dark:bg-slate-950 px-3.5 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-800">
              <span className="font-display text-xl font-black text-slate-900 dark:text-white">
                {reviewsData.averageRating.toFixed(1)}
              </span>
              <span className="text-xs text-[#046A38] font-bold">/ 5.0</span>
              <span className="text-[11px] text-slate-400 font-mono">
                ({reviewsData.totalReviews} verified)
              </span>
            </div>
          </div>

          <div className="space-y-5">
            {/* 5-Star to 1-Star Distribution Summary */}
            {reviewsData.ratingBreakdown && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-[#F8FAF8] dark:bg-slate-950/60 border border-[#E8EDE9] dark:border-slate-800 items-center">
                <div>
                  <div className="font-display text-3xl font-bold text-[#202923] dark:text-white tabular-nums">
                    {reviewsData.averageRating.toFixed(1)}{" "}
                    <span className="text-sm font-normal text-[#66736A]">/ 5.0</span>
                  </div>
                  <p className="text-xs text-[#66736A] dark:text-slate-400 mt-1">
                    Based on {reviewsData.totalReviews} verified appointment{reviewsData.totalReviews === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="space-y-1.5">
                  {[5, 4, 3, 2, 1].map((star) => {
                    const count = Number(reviewsData.ratingBreakdown[String(star)] || 0);
                    const pct = reviewsData.totalReviews > 0 ? Math.round((count / reviewsData.totalReviews) * 100) : 0;
                    return (
                      <div key={star} className="flex items-center gap-2 text-[11px] font-mono">
                        <span className="w-7 text-[#202923] dark:text-slate-300 font-semibold">{star}★</span>
                        <div className="flex-1 h-2 rounded-full bg-[#E8EDE9] dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-[#046A38] rounded-full transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="w-7 text-right text-[#66736A] dark:text-slate-400">{count}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-3.5">
              {reviewsData.reviews.map((rev: any) => (
                <div
                  key={rev.id}
                  className="p-4 rounded-xl bg-[#F8FAF8] dark:bg-slate-950/60 border border-[#E8EDE9] dark:border-slate-800 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-[#202923] dark:text-white">
                          {rev.customerName}
                        </span>
                        {rev.verifiedBooking && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-[#046A38] dark:text-emerald-400 bg-[#DDF3E5] dark:bg-emerald-950/60 px-2 py-0.5 rounded-full">
                            <CheckCircle2 className="w-3 h-3" />
                            Verified Appointment
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#66736A] dark:text-slate-400 font-mono mt-0.5">
                        {rev.serviceName}
                        {rev.staffName ? ` • Specialist: ${rev.staffName}` : ""}
                        {rev.createdAt && (
                          <span> • {new Date(rev.createdAt).toLocaleDateString("en-IN", { month: "short", day: "numeric", year: "numeric" })}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 text-[#046A38]">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`w-3.5 h-3.5 ${s <= rev.rating ? "fill-[#046A38]" : "text-slate-200 dark:text-slate-800"}`}
                        />
                      ))}
                    </div>
                  </div>

                  {rev.feedback && (
                    <p className="text-xs text-[#202923] dark:text-slate-200 leading-relaxed whitespace-pre-line">
                      {rev.feedback}
                    </p>
                  )}

                  {rev.ownerResponse?.responseText && (
                    <div className="pl-3 border-l-2 border-[#046A38] text-xs text-[#66736A] dark:text-slate-300 space-y-0.5">
                      <div className="font-mono text-[10px] font-bold uppercase text-[#046A38] dark:text-[#9EF6B6]">
                        Response from {business.name}
                      </div>
                      <p>{rev.ownerResponse.responseText}</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
        )}

        {/* Looking for More Options? — placed strictly below booking/services & reviews; privacy-gated before customer login */}
        {business?.id && (business as any).discovery_enabled !== false && (
          <NearbyStoresSection
            businessId={business.id}
            businessSlug={business.slug}
            businessCategory={business.category || null}
            businessCity={business.city || null}
            selectedServiceName={selectedService?.name || services[0]?.name || null}
            discoveryEnabled={Boolean((business as any).discovery_enabled !== false)}
          />
        )}
      </div>
    </div>
  );
}
