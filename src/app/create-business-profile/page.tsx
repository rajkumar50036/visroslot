"use client";

import { LoadingText } from "@/components/ui/LoadingText";
import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  MapPin,
  AlertCircle,
} from "lucide-react";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { getFirebaseClient } from "@/lib/firebase/client";
import { authFetch, syncServerSessionCookie } from "@/lib/auth/clientAuthFetch";
import { VisroSlotLogo } from "@/components/brand/VisroSlotLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { getBookingUrlForSlug, getPlatformDisplayHost } from "@/lib/config/domain";
import { OWNER_EMAIL } from "@/lib/auth/userBusiness";
import {
  extractPlaceHintFromGoogleMapsUrl,
  isValidGoogleMapsUrl,
  normalizeGoogleMapsUrl,
  parseGoogleMapsCoords,
} from "@/lib/location/googleMaps";
import { useRandomExample } from "@/lib/examplePlaceholders";

const CATEGORIES = [
  "Salon",
  "Barbershop",
  "Spa",
  "Beauty & Aesthetics",
  "Clinic",
  "Dental Clinic",
  "Fitness Studio & Gym",
  "Consultant & Advisory",
  "Tutor & Coaching",
  "Other",
];

function CreateBusinessContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const randomExample = useRandomExample();
  const isVerifiedRedirect = searchParams.get("verified") === "true";

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [currentUser, setCurrentUser] = useState<{
    uid: string;
    email: string;
  } | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<"professional" | "business">(
    "professional"
  );
  const [existingBizId, setExistingBizId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [category, setCategory] = useState("Salon");
  const [phone, setPhone] = useState("");
  const [locationMode, setLocationMode] = useState<"manual" | "map_link">("map_link");
  const [googleMapsUrl, setGoogleMapsUrl] = useState("");
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [areaName, setAreaName] = useState("");
  const [landmark, setLandmark] = useState("");
  const [stateName, setStateName] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [countryName, setCountryName] = useState("India");
  const [address, setAddress] = useState("");
  const [storeLat, setStoreLat] = useState<number | null>(null);
  const [storeLng, setStoreLng] = useState<number | null>(null);
  const [verifyingLocation, setVerifyingLocation] = useState(false);
  const [locationStatusMsg, setLocationStatusMsg] = useState<string | null>(null);
  const [discoveryEnabled, setDiscoveryEnabled] = useState(true);
  const [slugChecking, setSlugChecking] = useState(false);
  const [slugAvailable, setSlugAvailable] = useState<boolean | null>(null);

  const [createdBookingUrl, setCreatedBookingUrl] = useState<string | null>(
    null
  );
  const [copied, setCopied] = useState(false);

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
        router.replace("/login?next=/create-business-profile");
        return;
      }

      try {
        const [userSnap, busSnap] = await Promise.all([
          getDoc(doc(db, "users", uid)),
          getDocs(
            query(collection(db, "businesses"), where("owner_id", "==", uid))
          ),
        ]);

        if (!isMounted) return;
        const uData = userSnap.exists() ? userSnap.data() : null;
        const email = (uData?.email || firebaseUser?.email || "").toLowerCase();
        setCurrentUser({ uid, email });

        if (uData?.phone) setPhone(uData.phone);
        if (uData?.plan === "business") setSelectedPlan("business");

        const rawSubStatus = String(
          uData?.subscription_status || uData?.subscriptionStatus || ""
        ).toLowerCase();
        const hasPlan = Boolean(
          email === OWNER_EMAIL ||
            uData?.payment_verified === true ||
            uData?.paymentVerified === true ||
            uData?.lifetime_free === true ||
            ["active", "trialing", "authenticated"].includes(rawSubStatus)
        );

        if (!hasPlan) {
          router.replace("/#pricing");
          return;
        }

        if (!busSnap.empty) {
          const bDoc = busSnap.docs[0];
          const bData = bDoc.data();
          if (bData.slug && bData.name) {
            router.replace("/app/overview");
            return;
          }
          setExistingBizId(bDoc.id);
          if (bData.name) setName(bData.name);
          if (bData.slug) setSlug(bData.slug);
          if (bData.category) setCategory(bData.category);
          if (bData.phone) setPhone(bData.phone);
          if (bData.city) setCity(bData.city);
          if (bData.address) setAddress(bData.address);
          if (bData.google_maps_url || bData.googleMapsUrl) {
            setGoogleMapsUrl(bData.google_maps_url || bData.googleMapsUrl);
            setLocationMode("map_link");
          }
        }
      } catch (e) {
        console.warn("Create business load notice:", e);
      } finally {
        if (isMounted) setLoading(false);
      }
    });

    return () => {
      isMounted = false;
      unsub();
    };
  }, [router]);

  const checkSlugAvailability = async (testSlug: string) => {
    if (!testSlug || testSlug.length < 2) {
      setSlugAvailable(null);
      return;
    }
    setSlugChecking(true);
    try {
      const { db } = getFirebaseClient();
      if (!db) return;
      const snap = await getDocs(
        query(collection(db, "businesses"), where("slug", "==", testSlug))
      );
      if (snap.empty) {
        setSlugAvailable(true);
      } else {
        setSlugAvailable(snap.docs[0].data().owner_id === currentUser?.uid);
      }
    } catch {
      setSlugAvailable(true);
    } finally {
      setSlugChecking(false);
    }
  };

  const handleNameChange = (val: string) => {
    setName(val);
    const clean = val
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    setSlug(clean);
    checkSlugAvailability(clean);
  };

  const handleCreateBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanSlug = slug.toLowerCase().trim().replace(/[^a-z0-9-]+/g, "");

    if (!name.trim()) {
      setErrorMsg("Please enter your business name.");
      return;
    }
    if (!cleanSlug || cleanSlug.length < 2) {
      setErrorMsg("Please choose a valid booking link slug (at least 2 characters).");
      return;
    }
    if (slugAvailable === false) {
      setErrorMsg("This booking link is already taken. Please try another name.");
      return;
    }

    let cleanDigits = phone.replace(/\D/g, "");
    if (cleanDigits.length === 12 && cleanDigits.startsWith("91")) {
      cleanDigits = cleanDigits.slice(2);
    }
    if (cleanDigits.length === 11 && cleanDigits.startsWith("0")) {
      cleanDigits = cleanDigits.slice(1);
    }
    if (cleanDigits.length !== 10) {
      setErrorMsg("Please enter a valid 10-digit business mobile number.");
      return;
    }

    const normalizedMapLink =
      locationMode === "map_link" && googleMapsUrl.trim() ? normalizeGoogleMapsUrl(googleMapsUrl) : null;
    if (locationMode === "map_link" && !normalizedMapLink) {
      setErrorMsg("Please paste a valid Google Maps link (e.g. https://maps.app.goo.gl/... or https://www.google.com/maps/...).");
      return;
    }
    if (locationMode === "manual" && (!address.trim() || !city.trim())) {
      setErrorMsg("Please enter your street/building address and city.");
      return;
    }

    const extractedCoords = normalizedMapLink ? parseGoogleMapsCoords(normalizedMapLink) : null;
    const finalLat = storeLat ?? extractedCoords?.latitude ?? null;
    const finalLng = storeLng ?? extractedCoords?.longitude ?? null;
    const hasVerifiedPinCoords = finalLat !== null && finalLng !== null;
    const extractedPlace = normalizedMapLink ? extractPlaceHintFromGoogleMapsUrl(normalizedMapLink) : null;
    const resolvedAddress = address.trim() || extractedPlace || areaName.trim() || city.trim() || (normalizedMapLink ? "View on Google Maps" : "India");

    setSaving(true);
    try {
      let resolvedUrl = getBookingUrlForSlug(cleanSlug);
      let resolvedBizId: string | null = null;

      try {
        await syncServerSessionCookie();
        const res = await authFetch("/api/business/create-profile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            userId: currentUser?.uid,
            name: name.trim(),
            category,
            phone: cleanDigits,
            email: currentUser?.email,
            address: resolvedAddress,
            area: areaName.trim(),
            landmark: landmark.trim(),
            city: city.trim(),
            district: district.trim(),
            state: stateName.trim(),
            postalCode: postalCode.trim(),
            googleMapsUrl: normalizedMapLink,
            latitude: finalLat,
            longitude: finalLng,
            country: countryName.trim() || "India",
            discoveryEnabled,
            description: `${name.trim()} online appointment booking via VISROSLOT.`,
            workingHours: "9:00 AM - 7:00 PM (Monday - Saturday)",
            timezone: "Asia/Kolkata",
            slug: cleanSlug,
          }),
        });
        const data = await res.json();
        if (res.ok && data.businessId) {
          resolvedBizId = data.businessId;
          resolvedUrl = data.bookingUrl || resolvedUrl;
          if (data.location?.address && !address.trim()) setAddress(data.location.address);
          if (data.location?.area && !areaName.trim()) setAreaName(data.location.area);
          if (data.location?.city && !city.trim()) setCity(data.location.city);
          if (data.location?.district && !district.trim()) setDistrict(data.location.district);
          if (data.location?.state && !stateName.trim()) setStateName(data.location.state);
          if (data.location?.postalCode && !postalCode.trim()) setPostalCode(data.location.postalCode);
        } else if (data.error === "SLUG_TAKEN") {
          throw new Error(data.message);
        }
      } catch (apiErr: any) {
        if (apiErr.message?.includes("already taken")) throw apiErr;
      }

      const { db } = getFirebaseClient();
      const uid = currentUser?.uid;
      // Only run client Firestore write fallback if the server API didn't persist the profile,
      // so we never overwrite server-resolved Google Maps coordinates / PIN / area fields.
      if (!resolvedBizId && db && uid) {
        const nowIso = new Date().toISOString();
        const bizId =
          resolvedBizId ||
          existingBizId ||
          `biz_${uid.substring(0, 8)}_${Date.now().toString(36)}`;

        await setDoc(
          doc(db, "businesses", bizId),
          {
            id: bizId,
            businessId: bizId,
            owner_id: uid,
            ownerUid: uid,
            owner_email: currentUser?.email || "",
            businessName: name.trim(),
            name: name.trim(),
            category,
            phone: cleanDigits,
            email: currentUser?.email || "",
            address: resolvedAddress,
            area: areaName.trim() || null,
            city: city.trim(),
            district: district.trim() || null,
            state: stateName.trim(),
            postal_code: postalCode.trim() || null,
            google_maps_url: normalizedMapLink,
            googleMapsUrl: normalizedMapLink,
            ...(hasVerifiedPinCoords
              ? {
                  latitude: finalLat,
                  longitude: finalLng,
                  coordinate_verified: true,
                  coordinate_source: locationMode === "map_link" ? "google_maps_pin" : "address_geocode",
                }
              : {}),
            country: countryName.trim() || "India",
            timezone: "Asia/Kolkata",
            slug: cleanSlug,
            bookingSlug: cleanSlug,
            bookingUrl: resolvedUrl,
            paymentVerified: true,
            profileCompleted: true,
            onboarding_complete: true,
            sharingLinkUnlocked: true,
            publicBookingStatus: "ACTIVE",
            discovery_enabled: discoveryEnabled,
            public_profile_status: "approved",
            plan: selectedPlan,
            is_unlimited: selectedPlan === "business",
            is_active: true,
            updated_at: nowIso,
            updatedAt: nowIso,
          },
          { merge: true }
        );

        await setDoc(
          doc(db, "users", uid),
          {
            uid,
            businessId: bizId,
            business_id: bizId,
            businessName: name.trim(),
            bookingSlug: cleanSlug,
            accountStatus: "ACTIVE",
            onboarding_complete: true,
            profileCompleted: true,
            sharingLinkUnlocked: true,
            updatedAt: nowIso,
          },
          { merge: true }
        );
      }

      setCreatedBookingUrl(resolvedUrl);
    } catch (err: any) {
      setErrorMsg(
        err.message || "Could not create your business account. Please retry."
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0E1513] flex flex-col items-center justify-center gap-3">
        <span className="text-sm text-[#4B5751] dark:text-[#A6B5AD]">
          <LoadingText label="Loading" />
        </span>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0E1513] text-[#161B18] dark:text-[#F2F4F2] flex flex-col transition-colors duration-200">
      <header className="w-full border-b border-[#E6EBE5] dark:border-[#22322D] bg-[#FFFFFF] dark:bg-[#0E1513] px-4 sm:px-8 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <VisroSlotLogo size="sm" href="/" />
          <ThemeToggle variant="compact" size="sm" />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        {createdBookingUrl ? (
          <div className="w-full max-w-xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#123C30] dark:border-[#C6A15B] rounded-[12px] p-6 sm:p-8 space-y-6 animate-visro-pop">
            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-lg bg-[#123C30]/10 dark:bg-[#C6A15B]/15 text-[#123C30] dark:text-[#C6A15B] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold">
                {name} is ready
              </h1>
              <p className="text-sm text-[#4B5751] dark:text-[#A6B5AD]">
                Your public booking link is active under the{" "}
                <strong>
                  {selectedPlan === "business" ? "Premium Plan" : "Starter Plan"}
                </strong>
                .
              </p>
            </div>

            <div className="p-4 rounded-[10px] bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] space-y-3">
              <div className="text-xs font-semibold text-[#123C30] dark:text-[#C6A15B]">
                Public booking link
              </div>
              <div className="p-3 rounded-lg bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] text-sm font-medium break-all select-all">
                {createdBookingUrl}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(createdBookingUrl);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-[#123C30] text-[#FFFFFF] text-sm font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>{copied ? "Copied" : "Copy link"}</span>
                </button>
                <a
                  href={`/book/${slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2.5 px-4 rounded-lg border border-[#E6EBE5] dark:border-[#22322D] bg-[#FFFFFF] dark:bg-[#141F1C] text-sm font-medium inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Preview page</span>
                </a>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <Link
                href="/app/services"
                className="flex-1 py-3.5 px-5 rounded-[10px] bg-[#123C30] hover:bg-[#0D2E25] dark:bg-[#FFFFFF] dark:hover:bg-[#FAF9F6] text-[#FFFFFF] dark:text-[#161B18] text-sm font-medium flex items-center justify-center gap-2 transition-colors duration-150"
              >
                <span>Add First Service to List in Discovery</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/app/overview"
                className="py-3.5 px-5 rounded-[10px] border border-[#E6EBE5] dark:border-[#22322D] bg-[#FFFFFF] dark:bg-[#141F1C] text-sm font-medium flex items-center justify-center gap-2"
              >
                <span>Open Dashboard</span>
              </Link>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleCreateBusiness}
            className="w-full max-w-xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] rounded-[12px] p-6 sm:p-8 space-y-6 animate-visro-fade-up"
          >
            <div className="space-y-1.5 border-b border-[#E6EBE5] dark:border-[#22322D] pb-4">
              {isVerifiedRedirect && (
                <p className="text-xs font-semibold text-[#123C30] dark:text-[#C6A15B] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Verification completed</span>
                </p>
              )}
              <h1 className="font-display text-2xl sm:text-3xl font-semibold">
                Create your business profile
              </h1>
              <p className="text-sm text-[#4B5751] dark:text-[#A6B5AD]">
                Add your business details to launch your dedicated customer booking link.
              </p>
            </div>

            {errorMsg && (
              <div className="p-3.5 rounded-[10px] bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#161B18] dark:text-[#F2F4F2] mb-1.5">
                  Business name
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#4B5751]" />
                  <input
                    type="text"
                    required
                    placeholder="e.g. Aura Luxury Salon"
                    value={name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] focus:border-[#123C30] rounded-lg font-medium focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#161B18] dark:text-[#F2F4F2] mb-1.5 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-[#123C30] dark:text-[#C6A15B]" />
                  <span>Booking link</span>
                </label>
                <div className="flex items-center">
                  <span className="px-3 py-2.5 text-xs sm:text-sm bg-[#FAF9F6] dark:bg-[#0E1513] text-[#4B5751] dark:text-[#A6B5AD] border border-r-0 border-[#E6EBE5] dark:border-[#22322D] rounded-l-lg">
                    {getPlatformDisplayHost()}/book/
                  </span>
                  <input
                    type="text"
                    required
                    placeholder="my-business"
                    value={slug}
                    onChange={(e) => {
                      const clean = e.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9-]/g, "");
                      setSlug(clean);
                      checkSlugAvailability(clean);
                    }}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] rounded-r-lg focus:outline-none focus:border-[#123C30]"
                  />
                </div>
                {slugChecking && (
                  <span className="text-xs text-[#4B5751] mt-1 block">
                    Checking availability...
                  </span>
                )}
                {slugAvailable === true && (
                  <span className="text-xs text-[#123C30] dark:text-[#C6A15B] font-medium mt-1 block">
                    Available
                  </span>
                )}
                {slugAvailable === false && (
                  <span className="text-xs text-rose-600 font-medium mt-1 block">
                    Already taken. Please choose another link.
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#161B18] dark:text-[#F2F4F2] mb-1.5">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] rounded-lg focus:outline-none focus:border-[#123C30]"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#161B18] dark:text-[#F2F4F2] mb-1.5">
                    Business mobile
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={11}
                    placeholder={`e.g. ${randomExample.phone}`}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                    className="w-full px-3.5 py-2.5 text-sm tabular-nums bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] rounded-lg focus:outline-none focus:border-[#123C30]"
                  />
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                    Business Location (Select ONE Method)
                  </span>
                  <div className="inline-flex rounded-lg bg-[#FAF9F6] dark:bg-[#0E1513] p-1 border border-[#E6EBE5] dark:border-[#22322D]">
                    <button
                      type="button"
                      onClick={() => {
                        setLocationMode("map_link");
                        setLocationStatusMsg(null);
                        setStoreLat(null);
                        setStoreLng(null);
                      }}
                      className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        locationMode === "map_link"
                          ? "bg-[#123C30] text-white"
                          : "text-[#161B18]/70 dark:text-[#F2F4F2]/70 hover:text-[#161B18]"
                      }`}
                    >
                      Google Maps Link
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLocationMode("manual");
                        setLocationStatusMsg(null);
                        setGoogleMapsUrl("");
                        setStoreLat(null);
                        setStoreLng(null);
                      }}
                      className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        locationMode === "manual"
                          ? "bg-[#123C30] text-white"
                          : "text-[#161B18]/70 dark:text-[#F2F4F2]/70 hover:text-[#161B18]"
                      }`}
                    >
                      Manual Address
                    </button>
                  </div>
                </div>
                {locationStatusMsg && (
                  <p className="text-xs text-[#046A38] dark:text-[#9EF6B6] font-medium">
                    {locationStatusMsg}
                  </p>
                )}

                {locationMode === "map_link" ? (
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                      Google Maps Location Link
                    </label>
                    <input
                      type="url"
                      required
                      placeholder="https://maps.app.goo.gl/... or https://www.google.com/maps/place/..."
                      value={googleMapsUrl}
                      onChange={(e) => {
                        const val = e.target.value;
                        setGoogleMapsUrl(val);
                        setStoreLat(null);
                        setStoreLng(null);
                        const direct = parseGoogleMapsCoords(val);
                        if (direct) {
                          setStoreLat(direct.latitude);
                          setStoreLng(direct.longitude);
                        }
                        if (val.trim() && isValidGoogleMapsUrl(val)) {
                          setVerifyingLocation(true);
                          syncServerSessionCookie()
                            .then(() =>
                              authFetch("/api/business/resolve-maps-link", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ mode: "map_link", url: val.trim() }),
                              })
                            )
                            .then((r) => (r.ok ? r.json() : null))
                            .then((d) => {
                              if (!d) return;
                              if (d.coords) {
                                setStoreLat(d.coords.latitude);
                                setStoreLng(d.coords.longitude);
                              }
                              if (d.address) setAddress(d.address);
                              if (d.area) setAreaName(d.area);
                              if (d.city) setCity(d.city);
                              if (d.district) setDistrict(d.district);
                              if (d.state) setStateName(d.state);
                              if (d.postalCode) setPostalCode(d.postalCode);
                              if (d.country) setCountryName(d.country);
                              if (d.formattedAddress) {
                                setLocationStatusMsg(`Confirmed Location: ${d.formattedAddress}`);
                              }
                            })
                            .catch(() => {})
                            .finally(() => setVerifyingLocation(false));
                        } else {
                          setLocationStatusMsg(null);
                        }
                      }}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] rounded-lg focus:outline-none focus:border-[#123C30]"
                    />
                    <p className="text-xs text-[#4B5751] dark:text-[#A6B5AD]">
                      {verifyingLocation
                        ? "Resolving your store address from Google Maps link..."
                        : "Open Google Maps → Share → Copy link. Your store address & internal coordinates are resolved automatically."}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-[#161B18] dark:text-[#F2F4F2] mb-1.5">
                          Building / Shop / Street
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Shop no., building, street name"
                          value={address}
                          onChange={(e) => {
                            setAddress(e.target.value);
                            setStoreLat(null);
                            setStoreLng(null);
                            setLocationStatusMsg(null);
                          }}
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] rounded-lg focus:outline-none focus:border-[#123C30]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#161B18] dark:text-[#F2F4F2] mb-1.5">
                          Area / Locality
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. H.B. Colony, Madhapur"
                          value={areaName}
                          onChange={(e) => {
                            setAreaName(e.target.value);
                            setStoreLat(null);
                            setStoreLng(null);
                            setLocationStatusMsg(null);
                          }}
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] rounded-lg focus:outline-none focus:border-[#123C30]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#161B18] dark:text-[#F2F4F2] mb-1.5">
                          Landmark (Optional)
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Near Metro Station"
                          value={landmark}
                          onChange={(e) => setLandmark(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] rounded-lg focus:outline-none focus:border-[#123C30]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#161B18] dark:text-[#F2F4F2] mb-1.5">
                          PIN Code
                        </label>
                        <input
                          type="text"
                          required
                          inputMode="numeric"
                          maxLength={6}
                          placeholder="e.g. 500040"
                          value={postalCode}
                          onChange={(e) => {
                            setPostalCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                            setStoreLat(null);
                            setStoreLng(null);
                            setLocationStatusMsg(null);
                          }}
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] rounded-lg focus:outline-none focus:border-[#123C30]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#161B18] dark:text-[#F2F4F2] mb-1.5">
                          City
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. Hyderabad"
                          value={city}
                          onChange={(e) => {
                            setCity(e.target.value);
                            setStoreLat(null);
                            setStoreLng(null);
                            setLocationStatusMsg(null);
                          }}
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] rounded-lg focus:outline-none focus:border-[#123C30]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#161B18] dark:text-[#F2F4F2] mb-1.5">
                          District
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Medchal–Malkajgiri"
                          value={district}
                          onChange={(e) => {
                            setDistrict(e.target.value);
                            setStoreLat(null);
                            setStoreLng(null);
                            setLocationStatusMsg(null);
                          }}
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] rounded-lg focus:outline-none focus:border-[#123C30]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#161B18] dark:text-[#F2F4F2] mb-1.5">
                          State
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. Telangana"
                          value={stateName}
                          onChange={(e) => {
                            setStateName(e.target.value);
                            setStoreLat(null);
                            setStoreLng(null);
                            setLocationStatusMsg(null);
                          }}
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] rounded-lg focus:outline-none focus:border-[#123C30]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#161B18] dark:text-[#F2F4F2] mb-1.5">
                          Country
                        </label>
                        <input
                          type="text"
                          required
                          value={countryName}
                          onChange={(e) => {
                            setCountryName(e.target.value);
                            setStoreLat(null);
                            setStoreLng(null);
                            setLocationStatusMsg(null);
                          }}
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] rounded-lg focus:outline-none focus:border-[#123C30]"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={verifyingLocation}
                      onClick={async () => {
                        setVerifyingLocation(true);
                        setErrorMsg(null);
                        try {
                          await syncServerSessionCookie();
                          const res = await authFetch("/api/business/resolve-maps-link", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              mode: "manual",
                              address: address.trim(),
                              area: areaName.trim(),
                              postalCode: postalCode.trim(),
                              city: city.trim(),
                              district: district.trim(),
                              state: stateName.trim(),
                              country: countryName.trim() || "India",
                            }),
                          });
                          const d = await res.json().catch(() => null);
                          if (d?.verified && d?.coords) {
                            setStoreLat(d.coords.latitude);
                            setStoreLng(d.coords.longitude);
                            if (d.area && !areaName.trim()) setAreaName(d.area);
                            if (d.city && !city.trim()) setCity(d.city);
                            if (d.district && !district.trim()) setDistrict(d.district);
                            if (d.state && !stateName.trim()) setStateName(d.state);
                            if (d.postalCode && !postalCode.trim()) setPostalCode(d.postalCode);
                            setLocationStatusMsg(`Confirmed Location: ${d.formattedAddress}`);
                          } else {
                            setErrorMsg(d?.message || "Could not verify address yet. Check street, area, PIN, and city.");
                          }
                        } catch {
                          setErrorMsg("Unable to verify address right now.");
                        } finally {
                          setVerifyingLocation(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#123C30] text-[#123C30] dark:text-[#9EF6B6] text-xs font-semibold hover:bg-[#DDF3E5]/40 cursor-pointer disabled:opacity-60"
                    >
                      {verifyingLocation ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MapPin className="w-3.5 h-3.5" />}
                      <span>{verifyingLocation ? "Verifying Address..." : "Confirm & Verify Address"}</span>
                    </button>
                  </div>
                )}

                <div className="p-3.5 rounded-lg bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-[#161B18] dark:text-[#F2F4F2]">
                      Show My Business in Nearby Discovery
                    </div>
                    <p className="text-[11px] text-[#4B5751] dark:text-[#A6B5AD]">
                      Customers in your area can discover your store automatically once at least one active service is added.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={discoveryEnabled}
                    onChange={(e) => setDiscoveryEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[#123C30] rounded shrink-0 cursor-pointer"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving || slugAvailable === false}
              className="w-full py-3.5 px-5 rounded-[10px] bg-[#123C30] hover:bg-[#0D2E25] dark:bg-[#FFFFFF] dark:hover:bg-[#FAF9F6] text-[#FFFFFF] dark:text-[#161B18] text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer transition-colors duration-150"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Launching Booking Page...</span>
                </>
              ) : (
                <>
                  <span>Launch Booking Page</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}

export default function CreateBusinessProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0E1513] flex items-center justify-center">
          <span className="text-sm text-[#4B5751] dark:text-[#A6B5AD]">
            <LoadingText label="Loading" />
          </span>
        </div>
      }
    >
      <CreateBusinessContent />
    </Suspense>
  );
}
