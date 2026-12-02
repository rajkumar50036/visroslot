"use client";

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
  AlertCircle,
  Sparkles,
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
import { VisroSlotLogo } from "@/components/brand/VisroSlotLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { getBookingUrlForSlug, getPlatformDisplayHost } from "@/lib/config/domain";
import { OWNER_EMAIL } from "@/lib/auth/userBusiness";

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

  // Form fields
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [category, setCategory] = useState("Salon");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [slugChecking, setSlugChecking] = useState(false);
  const [slugAvailable, setSlugAvailable] = useState<boolean | null>(null);

  // Completed state
  const [createdBookingUrl, setCreatedBookingUrl] = useState<string | null>(null);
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
          getDocs(query(collection(db, "businesses"), where("owner_id", "==", uid))),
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

    setSaving(true);
    try {
      let resolvedUrl = getBookingUrlForSlug(cleanSlug);
      let resolvedBizId: string | null = null;

      try {
        const res = await fetch("/api/business/create-profile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            userId: currentUser?.uid,
            name: name.trim(),
            category,
            phone: cleanDigits,
            email: currentUser?.email,
            address: address.trim() || city.trim() || "India",
            city: city.trim(),
            country: "India",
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
        } else if (data.error === "SLUG_TAKEN") {
          throw new Error(data.message);
        }
      } catch (apiErr: any) {
        if (apiErr.message?.includes("already taken")) throw apiErr;
      }

      const { db } = getFirebaseClient();
      const uid = currentUser?.uid;
      if (db && uid) {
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
            address: address.trim() || city.trim() || "India",
            city: city.trim(),
            country: "India",
            timezone: "Asia/Kolkata",
            slug: cleanSlug,
            bookingSlug: cleanSlug,
            bookingUrl: resolvedUrl,
            paymentVerified: true,
            profileCompleted: true,
            onboarding_complete: true,
            sharingLinkUnlocked: true,
            publicBookingStatus: "ACTIVE",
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
      setErrorMsg(err.message || "Could not create your business account. Please retry.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF9F3] dark:bg-[#10251D] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-[#046A38]" />
        <span className="font-mono text-xs text-[#404944] dark:text-[#D8DED8]">
          Loading business account setup...
        </span>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F3] dark:bg-[#10251D] text-[#10251D] dark:text-[#FFFFFF] flex flex-col justify-between transition-colors duration-200">
      <header className="w-full border-b border-[#D8DED8] dark:border-[#D8DED8]/15 bg-[#F7F6F0]/90 dark:bg-[#10251D]/90 px-4 sm:px-8 py-3.5">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <VisroSlotLogo size="sm" href="/" />
          <ThemeToggle variant="compact" size="sm" />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        {createdBookingUrl ? (
          <div className="w-full max-w-xl bg-[#FFFFFF] dark:bg-[#043D2E] border-2 border-[#046A38] rounded-2xl p-6 sm:p-8 space-y-6 shadow-xl animate-visro-pop">
            <div className="text-center space-y-2">
              <div className="w-14 h-14 rounded-full bg-[#046A38]/15 text-[#046A38] dark:text-[#9EF6B6] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <span className="inline-block px-3 py-0.5 rounded-full bg-[#046A38] text-white text-[10px] font-mono font-bold uppercase">
                Business Account &amp; Booking Link Live
              </span>
              <h1 className="font-display text-2xl sm:text-3xl font-black">
                {name} is Ready!
              </h1>
              <p className="text-xs sm:text-sm text-[#404944] dark:text-[#D8DED8]">
                Share your public booking link below with customers and start managing your business under the{" "}
                <strong>
                  {selectedPlan === "business" ? "Premium Plan" : "Starter Plan"}
                </strong>
                .
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/20 space-y-3">
              <div className="text-[11px] font-mono font-bold uppercase text-[#046A38] dark:text-[#9EF6B6]">
                Your Public Booking Link
              </div>
              <div className="p-3 rounded-lg bg-white dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/20 font-mono text-xs font-semibold break-all select-all">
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
                  className="flex-1 py-2.5 px-4 rounded-lg bg-[#10251D] dark:bg-white text-white dark:text-[#10251D] text-xs font-mono font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-4 h-4 text-[#9EF6B6] dark:text-[#046A38]" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>{copied ? "Copied!" : "Copy Booking Link"}</span>
                </button>
                <a
                  href={`/book/${slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2.5 px-4 rounded-lg border border-[#D8DED8] dark:border-[#D8DED8]/30 text-xs font-mono font-bold flex items-center gap-1.5 hover:bg-[#F7F6F0] dark:hover:bg-[#10251D]"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Preview</span>
                </a>
              </div>
            </div>

            <Link
              href="/app/overview"
              className="w-full py-3.5 px-6 rounded-xl bg-[#046A38] hover:bg-[#03522b] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md transition-all"
            >
              <span>Go to Business Dashboard</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <form
            onSubmit={handleCreateBusiness}
            className="w-full max-w-xl bg-[#FFFFFF] dark:bg-[#043D2E] border border-[#D8DED8] dark:border-[#D8DED8]/25 rounded-2xl p-6 sm:p-8 space-y-5 shadow-lg animate-visro-fade-up"
          >
            <div className="space-y-1.5 border-b border-[#D8DED8] dark:border-[#D8DED8]/15 pb-4">
              {isVerifiedRedirect ? (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#046A38] text-white text-[11px] font-mono font-bold uppercase mb-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Verification Completed • Create Business Account</span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#046A38]/10 text-[#046A38] dark:text-[#9EF6B6] text-[11px] font-mono font-bold uppercase">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Create Business Account &amp; Booking Link</span>
                </div>
              )}
              <h1 className="font-display text-2xl sm:text-3xl font-black">
                Create Business Account
              </h1>
              <p className="text-xs sm:text-sm text-[#404944] dark:text-[#D8DED8]">
                Enter your business details to generate your dedicated customer booking link immediately.
              </p>
            </div>

            {errorMsg && (
              <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-mono uppercase font-bold mb-1.5">
                  Business Name *
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#046A38]" />
                  <input
                    type="text"
                    required
                    placeholder="e.g. Aura Luxury Salon"
                    value={name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    className="w-full pl-10 pr-4 py-3 text-sm bg-[#FAF9F3] dark:bg-[#10251D] border-2 border-[#046A38]/50 focus:border-[#046A38] rounded-xl font-semibold focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-mono uppercase font-bold mb-1.5 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-[#046A38]" />
                  <span>Create Your Booking Link *</span>
                </label>
                <div className="flex items-center">
                  <span className="px-3 py-3 text-xs font-mono bg-[#F7F6F0] dark:bg-[#10251D]/60 text-[#707974] dark:text-[#A7B9AA] border border-r-0 border-[#D8DED8] dark:border-[#D8DED8]/25 rounded-l-xl">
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
                    className="w-full px-3.5 py-3 text-xs font-mono bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/25 rounded-r-xl focus:outline-none focus:border-[#046A38]"
                  />
                </div>
                {slugChecking && (
                  <span className="text-[11px] text-[#707974] mt-1 block">
                    Checking link availability...
                  </span>
                )}
                {slugAvailable === true && (
                  <span className="text-[11px] text-[#046A38] dark:text-[#9EF6B6] font-bold mt-1 block">
                    ✓ This booking link is available!
                  </span>
                )}
                {slugAvailable === false && (
                  <span className="text-[11px] text-rose-500 font-bold mt-1 block">
                    ✕ Already taken. Please modify your booking link.
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-mono uppercase font-bold mb-1.5">
                    Category *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3.5 py-3 text-xs bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/25 rounded-xl focus:outline-none focus:border-[#046A38]"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-mono uppercase font-bold mb-1.5">
                    Business Mobile *
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    placeholder="10-digit mobile"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                    className="w-full px-3.5 py-3 text-xs font-mono bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/25 rounded-xl focus:outline-none focus:border-[#046A38]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-mono uppercase font-bold mb-1.5">
                    City *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Hyderabad"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3.5 py-3 text-xs bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/25 rounded-xl focus:outline-none focus:border-[#046A38]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-mono uppercase font-bold mb-1.5">
                    Area / Address
                  </label>
                  <input
                    type="text"
                    placeholder="Shop no., street"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3.5 py-3 text-xs bg-[#FAF9F3] dark:bg-[#10251D] border border-[#D8DED8] dark:border-[#D8DED8]/25 rounded-xl focus:outline-none focus:border-[#046A38]"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving || slugAvailable === false}
              className="w-full py-3.5 px-6 rounded-xl bg-[#046A38] hover:bg-[#03522b] text-white text-sm font-bold shadow-md flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer transition-all"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Creating Business Account &amp; Link...</span>
                </>
              ) : (
                <>
                  <span>Create Business Account &amp; Booking Link</span>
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
        <div className="min-h-screen bg-[#FAF9F3] dark:bg-[#10251D] flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-[#046A38]" />
        </div>
      }
    >
      <CreateBusinessContent />
    </Suspense>
  );
}
