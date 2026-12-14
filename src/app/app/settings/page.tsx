"use client";

import { LoadingText } from "@/components/ui/LoadingText";
import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authFetch } from "@/lib/auth/clientAuthFetch";
import { OwnerSmsSettingsPanel } from "@/components/dashboard/OwnerSmsSettingsPanel";
import {
  Building2,
  Save,
  Copy,
  Check,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Globe,
  Phone,
  Mail,
  MapPin,
  Camera,
  Trash2,
  ShieldCheck,
  ShieldAlert,
  Compass,
  User,
  Sliders,
  LogOut,
  RefreshCw,
  Download,
  Bell,
} from "lucide-react";
import {
  APP_SHELL_SESSION_KEY,
  STORED_WEB_VERSION_KEY,
  STORED_RELEASE_ID_KEY,
  AUTO_NOTIFY_UPDATES_KEY,
  applyInPlaceAppUpdate,
  compareSemver,
  detectInstalledAppContext,
  detectInstalledShellType,
  detectNativeExeVersionNum,
  detectNativeShellVersion,
  detectNeedsNativeShellUpgrade,
  markPlatformDownloaded,
  triggerNativeAppDownload,
} from "@/components/pwa/PwaRegistrar";
import { getFirebaseClient } from "@/lib/firebase/client";
import { collection, query, where, getDocs, doc, updateDoc, getDoc } from "firebase/firestore";
import { Business } from "@/types/database";
import { getUserPersonalBusiness, OWNER_EMAIL } from "@/lib/auth/userBusiness";
import { uploadImageWithProgress } from "@/lib/storage/uploadHelper";
import CircleLogoCropModal from "@/components/settings/CircleLogoCropModal";
import {
  extractPlaceHintFromGoogleMapsUrl,
  isValidGoogleMapsUrl,
  normalizeGoogleMapsUrl,
  parseGoogleMapsCoords,
} from "@/lib/location/googleMaps";
import { useRandomExample } from "@/lib/examplePlaceholders";

export default function SettingsPage() {
  const router = useRouter();
  const randomExample = useRandomExample();
  const logoInputRef = useRef<HTMLInputElement>(null);
  const ownerAvatarInputRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState<"business" | "location" | "owner" | "rules" | "privacy" | "updates">("business");
  const [liveVersionInfo, setLiveVersionInfo] = useState<any>(null);
  const [installedWebVersion, setInstalledWebVersion] = useState<string>("2.1.0");
  const [installedReleaseId, setInstalledReleaseId] = useState<string>("");
  const [clientShellType, setClientShellType] = useState<"web" | "pc" | "android">("web");
  const [isInstalledAppShell, setIsInstalledAppShell] = useState<boolean>(true);
  const [needsNativeShellUpgrade, setNeedsNativeShellUpgrade] = useState<boolean>(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const [autoNotifyUpdates, setAutoNotifyUpdates] = useState(true);
  const [updateCheckMessage, setUpdateCheckMessage] = useState<string | null>(null);

  const checkForClientUpdates = async (manual = false) => {
    setCheckingUpdates(true);
    if (manual) setUpdateCheckMessage(null);
    try {
      const res = await fetch(`/api/app-version?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Could not reach update server.");
      const data = await res.json();
      setLiveVersionInfo(data);
      const currentShell = detectInstalledShellType();
      const nativeVer = detectNativeShellVersion();
      const nativeExeNum = detectNativeExeVersionNum();
      const nativeUpgrade = detectNeedsNativeShellUpgrade();
      const requiresNativeBin = Boolean(data?.requiresNativeUpdate);
      const serverExeNum = Number(data?.exeVersionNum || 0);
      const nativeCurrent = Boolean(
        (nativeVer && data?.webVersion && compareSemver(nativeVer, String(data.webVersion)) >= 0) ||
          (currentShell === "pc" && nativeExeNum && serverExeNum > 0 && nativeExeNum >= serverExeNum)
      );
      setNeedsNativeShellUpgrade(nativeUpgrade);
      let localVer = window.localStorage.getItem(STORED_WEB_VERSION_KEY) || String(data.webVersion || "2.3.11");
      let localRel = window.localStorage.getItem(STORED_RELEASE_ID_KEY) || String(data.releaseId || "");

      if ((currentShell === "web" || (nativeCurrent && !nativeUpgrade)) && data.webVersion && data.releaseId) {
        window.localStorage.setItem(STORED_WEB_VERSION_KEY, String(data.webVersion));
        window.localStorage.setItem(STORED_RELEASE_ID_KEY, String(data.releaseId));
        localVer = String(data.webVersion);
        localRel = String(data.releaseId);
      }

      setInstalledWebVersion(nativeVer || localVer);
      setInstalledReleaseId(localRel);
      const hasNew = Boolean(
        nativeUpgrade ||
          (currentShell !== "web" && !nativeCurrent) ||
          (currentShell !== "web" &&
            requiresNativeBin &&
            ((data.webVersion && localVer !== data.webVersion) ||
              (data.releaseId && localRel && localRel !== data.releaseId)))
      );
      if (manual) {
        setUpdateCheckMessage(
          hasNew
            ? `Update available: ${data.releaseTitle || `v${data.webVersion}`} — tap Update App Now below to apply without reinstalling.`
            : `Your VISROSLOT app is up to date (v${data.webVersion}).`
        );
      }
    } catch (err: any) {
      if (manual) setUpdateCheckMessage(err?.message || "Failed to check for updates.");
    } finally {
      setCheckingUpdates(false);
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("tab") === "updates") {
      setActiveTab("updates");
    }
    const syncShellState = () => {
      setIsInstalledAppShell(detectInstalledAppContext());
      setClientShellType(detectInstalledShellType());
      setNeedsNativeShellUpgrade(detectNeedsNativeShellUpgrade());
    };
    syncShellState();
    const t1 = window.setTimeout(syncShellState, 250);
    window.addEventListener("visroslot-app-shell-detected", syncShellState);
    document.addEventListener("deviceready", syncShellState);
    setAutoNotifyUpdates(window.localStorage.getItem(AUTO_NOTIFY_UPDATES_KEY) !== "false");
    checkForClientUpdates(false);
    return () => {
      window.clearTimeout(t1);
      window.removeEventListener("visroslot-app-shell-detected", syncShellState);
      document.removeEventListener("deviceready", syncShellState);
    };
  }, []);
  const [business, setBusiness] = useState<Business | null>(null);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Upload progress states
  const [logoUploadProgress, setLogoUploadProgress] = useState<number | null>(null);
  const [ownerAvatarProgress, setOwnerAvatarProgress] = useState<number | null>(null);

  // Tab 1: Business Details & Logo
  const [bizForm, setBizForm] = useState({
    name: "",
    slug: "",
    category: "Salon",
    email: "",
    phone: "",
    description: "",
    website: "",
    timezone: "Asia/Kolkata",
    logo_url: "",
  });
  const [previewLogo, setPreviewLogo] = useState<string | null>(null);
  const [pendingCropLogoFile, setPendingCropLogoFile] = useState<File | null>(null);

  // Tab 2: Business Location & Public Discovery
  const [locationMode, setLocationMode] = useState<"manual" | "map_link">("manual");
  const [discoveryEnabled, setDiscoveryEnabled] = useState<boolean>(true);
  const [verificationStatus, setVerificationStatus] = useState<string>("pending");
  const [publicProfileStatus, setPublicProfileStatus] = useState<string>("pending");
  const [resolvedLocationPreview, setResolvedLocationPreview] = useState<string | null>(null);
  const [verifyingLocation, setVerifyingLocation] = useState(false);
  const [locForm, setLocForm] = useState({
    google_maps_url: "",
    address: "",
    area: "",
    landmark: "",
    city: "",
    district: "",
    state: "",
    postal_code: "",
    country: "India",
    latitude: "",
    longitude: "",
  });

  // Tab 3: Owner Profile
  const [ownerForm, setOwnerForm] = useState({
    fullName: "",
    phone: "",
    email: "",
    photoURL: "",
  });
  const [previewOwnerPhoto, setPreviewOwnerPhoto] = useState<string | null>(null);

  // Tab 4: Booking Rules
  const [rulesForm, setRulesForm] = useState({
    slot_interval_minutes: 30,
    buffer_minutes: 5,
    min_advance_hours: 0,
    max_advance_days: 30,
    cancellation_notice_hours: 4,
    confirmation_mode: "instant",
    publicBookingStatus: "ACTIVE",
    max_customers_per_slot: 2,
  });

  const businessCategories = [
    "Salon",
    "Spa",
    "Beauty & Aesthetics",
    "Clinic",
    "Dental Clinic",
    "Fitness Studio & Gym",
    "Consultant & Advisory",
    "Tutor & Coaching",
    "Other",
  ];

  const generateSlug = (rawName: string) => {
    return rawName
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  };

  useEffect(() => {
    async function loadSettings() {
      setLoading(true);
      const { auth, db, isConfigured } = getFirebaseClient();
      if (!isConfigured || !db) {
        setLoading(false);
        return;
      }

      try {
        const uid =
          auth?.currentUser?.uid ||
          (typeof document !== "undefined" &&
            (document.cookie.match(/visroslot_session=([^;]+)/)?.[1] ||
              document.cookie.match(/slotora_session=([^;]+)/)?.[1]));

        if (uid) {
          const [userSnap, userCtx] = await Promise.all([
            getDoc(doc(db, "users", uid)).catch(() => null),
            getUserPersonalBusiness(db, uid, auth?.currentUser?.email),
          ]);

          const uData = userSnap?.exists() ? userSnap.data() : null;
          setCurrentUser({ uid, email: uData?.email || auth?.currentUser?.email, ...uData });

          const isFounder = userCtx.isOwner || userCtx.isFounder || userCtx.userEmail === OWNER_EMAIL;
          setIsOwner(isFounder);

          // Populate Owner Profile Form
          setOwnerForm({
            fullName: uData?.fullName || auth?.currentUser?.displayName || "Business Owner",
            phone: uData?.phone || "",
            email: uData?.email || auth?.currentUser?.email || "",
            photoURL: uData?.ownerPhotoURL || uData?.photoURL || uData?.avatar_url || "",
          });

          if (userCtx.business) {
            const bus = userCtx.business;
            setBusiness(bus);

            setBizForm({
              name: bus.name || "",
              slug: bus.slug || "",
              category: bus.category === "Barbershop" ? "Salon" : (bus.category || "Salon"),
              email: bus.email || "",
              phone: bus.phone || "",
              description: bus.description || "",
              website: (bus as any).website || "",
              timezone: bus.timezone || "Asia/Kolkata",
              logo_url: bus.logo_url || (bus as any).logoUrl || "",
            });

            const savedMapsUrl = (bus as any).google_maps_url || (bus as any).googleMapsUrl || "";
            if (savedMapsUrl) {
              setLocationMode("map_link");
            }
            setLocForm({
              google_maps_url: savedMapsUrl,
              address: bus.address || "",
              area: (bus as any).area || "",
              landmark: (bus as any).landmark || "",
              city: bus.city || "",
              district: (bus as any).district || "",
              state: (bus as any).state || "",
              postal_code: (bus as any).postal_code || (bus as any).pincode || "",
              country: bus.country || "India",
              latitude: (bus as any).latitude ? String((bus as any).latitude) : "",
              longitude: (bus as any).longitude ? String((bus as any).longitude) : "",
            });
            const formattedLoaded = [
              bus.address,
              (bus as any).area,
              bus.city,
              (bus as any).district,
              (bus as any).state,
              (bus as any).postal_code || (bus as any).pincode,
            ]
              .filter(Boolean)
              .join(", ");
            if (formattedLoaded && ((bus as any).coordinate_verified === true || savedMapsUrl)) {
              setResolvedLocationPreview(formattedLoaded);
            }
            setDiscoveryEnabled((bus as any).discovery_enabled !== false);
            setVerificationStatus(String((bus as any).verification_status || "pending").toLowerCase());
            setPublicProfileStatus(String((bus as any).public_profile_status || "pending").toLowerCase());

            const rawMaxPerSlot = Number(
              (bus as any).max_customers_per_slot ?? (bus as any).maxCustomersPerSlot ?? 2
            );
            setRulesForm({
              slot_interval_minutes: bus.slot_interval_minutes || 30,
              buffer_minutes: bus.buffer_minutes ?? 5,
              min_advance_hours: bus.min_advance_hours ?? 0,
              max_advance_days: bus.max_advance_days || 30,
              cancellation_notice_hours: (bus as any).cancellation_notice_hours || 4,
              confirmation_mode: (bus as any).confirmation_mode || "instant",
              publicBookingStatus: (bus as any).publicBookingStatus || "ACTIVE",
              max_customers_per_slot:
                Number.isFinite(rawMaxPerSlot) && rawMaxPerSlot >= 1
                  ? Math.min(100, Math.floor(rawMaxPerSlot))
                  : 2,
            });
          }
        } else {
          router.push("/login");
          return;
        }
      } catch (err) {
        console.error("Settings load error:", err);
      } finally {
        setLoading(false);
      }
    }

    loadSettings();
  }, [router]);

  // Handle Logo File Pick -> Open Circle Cropper
  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!business?.id) {
      setFeedback({
        type: "error",
        message: "Business profile is not ready yet. Please finish creating your business profile first.",
      });
      return;
    }

    setFeedback(null);
    if (file.size > 5 * 1024 * 1024) {
      setFeedback({ type: "error", message: "Business logo must be smaller than 5MB." });
      return;
    }

    setPendingCropLogoFile(file);
  };

  const handleConfirmCroppedLogo = async (croppedFile: File) => {
    if (!business?.id) return;
    setPendingCropLogoFile(null);

    const preview = URL.createObjectURL(croppedFile);
    setPreviewLogo(preview);

    try {
      setLogoUploadProgress(15);
      const res = await uploadImageWithProgress({
        file: croppedFile,
        type: "business_logo",
        businessId: business.id,
        onProgress: (p) => setLogoUploadProgress(p),
      });

      setBizForm((prev) => ({ ...prev, logo_url: res.url }));
      setBusiness((prev) => (prev ? { ...prev, logo_url: res.url } : prev));
      setPreviewLogo(null);
      setLogoUploadProgress(null);
      setFeedback({ type: "success", message: "Circle business logo uploaded and saved instantly!" });
    } catch (err: any) {
      setPreviewLogo(null);
      setLogoUploadProgress(null);
      setFeedback({ type: "error", message: err.message || "Failed to upload business logo. Existing logo preserved." });
    } finally {
      try {
        URL.revokeObjectURL(preview);
      } catch {}
    }
  };

  const handleRemoveLogo = async () => {
    if (!business?.id) return;
    setSaving(true);
    setFeedback(null);
    try {
      const { db } = getFirebaseClient();
      if (db) {
        await updateDoc(doc(db, "businesses", business.id), {
          logo_url: "",
          logoUrl: "",
          updated_at: new Date().toISOString(),
        });
      }
      setBizForm((prev) => ({ ...prev, logo_url: "" }));
      setPreviewLogo(null);
      setFeedback({ type: "success", message: "Business logo removed." });
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message || "Failed to remove logo." });
    } finally {
      setSaving(false);
    }
  };

  // Handle Owner Photo Upload
  const handleOwnerPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser?.uid) return;

    setFeedback(null);
    if (file.size > 5 * 1024 * 1024) {
      setFeedback({ type: "error", message: "Owner profile photo must be smaller than 5MB." });
      return;
    }

    const preview = URL.createObjectURL(file);
    setPreviewOwnerPhoto(preview);

    try {
      setOwnerAvatarProgress(15);
      const res = await uploadImageWithProgress({
        file,
        type: "owner_profile",
        userId: currentUser.uid,
        onProgress: (p) => setOwnerAvatarProgress(p),
      });

      setOwnerForm((prev) => ({ ...prev, photoURL: res.url }));
      setPreviewOwnerPhoto(null);
      setOwnerAvatarProgress(null);
      setFeedback({ type: "success", message: "Owner profile photo updated successfully!" });
    } catch (err: any) {
      setPreviewOwnerPhoto(null);
      setOwnerAvatarProgress(null);
      setFeedback({ type: "error", message: err.message || "Failed to upload owner photo." });
    } finally {
      e.target.value = "";
      try {
        URL.revokeObjectURL(preview);
      } catch {}
    }
  };

  const handleRemoveOwnerPhoto = async () => {
    if (!currentUser?.uid) return;
    setSaving(true);
    setFeedback(null);
    try {
      const { db } = getFirebaseClient();
      if (db) {
        await updateDoc(doc(db, "users", currentUser.uid), {
          ownerPhotoURL: "",
          photoURL: "",
          avatar_url: "",
          updatedAt: new Date().toISOString(),
        });
      }
      setOwnerForm((prev) => ({ ...prev, photoURL: "" }));
      setPreviewOwnerPhoto(null);
      setFeedback({ type: "success", message: "Owner profile photo removed." });
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message || "Failed to remove photo." });
    } finally {
      setSaving(false);
    }
  };

  // Master Save Handler
  const handleSaveAllSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!business?.id) return;

    setSaving(true);
    setFeedback(null);

    const { db } = getFirebaseClient();
    if (!db) {
      setFeedback({ type: "error", message: "Database connection unavailable." });
      setSaving(false);
      return;
    }

    try {
      const cleanSlug = generateSlug(bizForm.slug || bizForm.name);

      // Verify slug uniqueness if slug changed
      if (cleanSlug !== business.slug) {
        const slugQuery = query(collection(db, "businesses"), where("slug", "==", cleanSlug));
        const slugSnap = await getDocs(slugQuery);
        if (!slugSnap.empty && slugSnap.docs[0].id !== business.id) {
          setFeedback({
            type: "error",
            message: `The booking link slug '${cleanSlug}' is already taken. Please choose another.`,
          });
          setSaving(false);
          return;
        }
      }

      // Validate Google Maps link if provided
      const rawMapUrl = locForm.google_maps_url.trim();
      let normalizedMapUrl: string | null = null;
      if (rawMapUrl) {
        normalizedMapUrl = normalizeGoogleMapsUrl(rawMapUrl);
        if (!normalizedMapUrl) {
          setFeedback({
            type: "error",
            message: "Please enter a valid Google Maps link (e.g. https://maps.app.goo.gl/... or https://www.google.com/maps/...).",
          });
          setSaving(false);
          return;
        }
      }

      if (locationMode === "map_link" && !normalizedMapUrl) {
        setFeedback({
          type: "error",
          message: "Please paste a valid Google Maps link or switch to Enter Manually.",
        });
        setSaving(false);
        return;
      }
      if (locationMode === "manual" && !locForm.address.trim() && !locForm.city.trim()) {
        setFeedback({
          type: "error",
          message: "Please enter your business street address and city.",
        });
        setSaving(false);
        return;
      }

      const parsedLat = locForm.latitude ? parseFloat(locForm.latitude) : NaN;
      const parsedLng = locForm.longitude ? parseFloat(locForm.longitude) : NaN;
      const latNum = Number.isFinite(parsedLat) ? parsedLat : null;
      const lngNum = Number.isFinite(parsedLng) ? parsedLng : null;

      const extractedHint = normalizedMapUrl ? extractPlaceHintFromGoogleMapsUrl(normalizedMapUrl) : null;
      const nowIso = new Date().toISOString();

      // 1. Update Business Record
      const updatedBusinessData = {
        name: bizForm.name.trim(),
        slug: cleanSlug,
        category: bizForm.category.trim(),
        email: bizForm.email.trim(),
        phone: bizForm.phone.trim(),
        description: bizForm.description.trim(),
        website: bizForm.website.trim(),
        timezone: bizForm.timezone,
        logo_url: bizForm.logo_url,
        logoUrl: null,

        google_maps_url: locationMode === "map_link" ? normalizedMapUrl : null,
        googleMapsUrl: locationMode === "map_link" ? normalizedMapUrl : null,
        address: locForm.address.trim() || extractedHint || "",
        area: locForm.area.trim(),
        landmark: locForm.landmark.trim(),
        city: locForm.city.trim(),
        district: locForm.district.trim(),
        state: locForm.state.trim(),
        postal_code: locForm.postal_code.trim(),
        country: locForm.country.trim(),
        ...(latNum !== null && lngNum !== null
          ? {
              latitude: latNum,
              longitude: lngNum,
              coordinate_verified: true,
              coordinate_source:
                locationMode === "map_link" ? "google_maps_pin" : "address_geocode",
            }
          : {}),
        discovery_enabled: discoveryEnabled,

        slot_interval_minutes: rulesForm.slot_interval_minutes,
        buffer_minutes: rulesForm.buffer_minutes,
        min_advance_hours: rulesForm.min_advance_hours,
        max_advance_days: rulesForm.max_advance_days,
        cancellation_notice_hours: rulesForm.cancellation_notice_hours,
        confirmation_mode: rulesForm.confirmation_mode,
        publicBookingStatus: rulesForm.publicBookingStatus,
        max_customers_per_slot: Math.min(100, Math.max(1, Math.floor(Number(rulesForm.max_customers_per_slot) || 2))),
        maxCustomersPerSlot: Math.min(100, Math.max(1, Math.floor(Number(rulesForm.max_customers_per_slot) || 2))),

        updated_at: nowIso,
        updatedAt: nowIso,
      };

      const slotLimitRes = await authFetch("/api/business/slot-limit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: business.id,
          maxCustomersPerSlot: updatedBusinessData.max_customers_per_slot,
        }),
      }).catch(() => null);
      if (slotLimitRes && !slotLimitRes.ok) {
        const errJson = await slotLimitRes.json().catch(() => ({}));
        throw new Error(errJson.message || errJson.error || "Failed to update slot customer limit.");
      }

      try {
        const patchRes = await authFetch("/api/business/context", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ businessId: business.id, updates: updatedBusinessData }),
        });
        if (!patchRes.ok) {
          throw new Error("API fallback");
        }
        const patchJson = await patchRes.json().catch(() => null);
        if (patchJson?.updates) {
          Object.assign(updatedBusinessData, patchJson.updates);
          setLocForm((prev) => ({
            ...prev,
            address: patchJson.updates.address ?? prev.address,
            area: patchJson.updates.area ?? prev.area,
            city: patchJson.updates.city ?? prev.city,
            district: patchJson.updates.district ?? prev.district,
            state: patchJson.updates.state ?? prev.state,
            postal_code: patchJson.updates.postal_code ?? prev.postal_code,
            latitude:
              patchJson.updates.latitude !== undefined && patchJson.updates.latitude !== null
                ? String(patchJson.updates.latitude)
                : prev.latitude,
            longitude:
              patchJson.updates.longitude !== undefined && patchJson.updates.longitude !== null
                ? String(patchJson.updates.longitude)
                : prev.longitude,
          }));
          const savedAddr = [
            patchJson.updates.address ?? locForm.address,
            patchJson.updates.area ?? locForm.area,
            patchJson.updates.city ?? locForm.city,
            patchJson.updates.district ?? locForm.district,
            patchJson.updates.state ?? locForm.state,
            patchJson.updates.postal_code ?? locForm.postal_code,
          ]
            .filter(Boolean)
            .join(", ");
          if (savedAddr && patchJson.updates.coordinate_verified) {
            setResolvedLocationPreview(savedAddr);
          }
        }
      } catch {
        try {
          await updateDoc(doc(db, "businesses", business.id), updatedBusinessData);
        } catch {
          throw new Error("Failed to save business settings.");
        }
      }
      setBusiness((prev) => (prev ? ({ ...prev, ...updatedBusinessData } as any) : null));

      // 2. Update Owner Record
      if (currentUser?.uid) {
        await updateDoc(doc(db, "users", currentUser.uid), {
          fullName: ownerForm.fullName.trim(),
          phone: ownerForm.phone.trim(),
          updatedAt: nowIso,
        }).catch(() => {});
      }

      setBizForm((prev) => ({ ...prev, slug: cleanSlug }));
      setFeedback({ type: "success", message: "All business settings, logo, and location saved successfully!" });
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message || "Failed to save settings." });
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = () => {
    if (typeof window !== "undefined" && bizForm.slug) {
      const fullUrl = `${window.location.origin}/book/${bizForm.slug}`;
      navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[500px] text-slate-500 dark:text-navy-400">
        <LoadingText label="Loading" className="font-mono text-xs" />
      </div>
    );
  }

  const currentDisplayLogo = previewLogo || bizForm.logo_url;
  const currentDisplayOwnerPhoto = previewOwnerPhoto || ownerForm.photoURL;

  const handleVerifyManualAddress = async () => {
    if (verifyingLocation) return;
    if (!locForm.address.trim() && !locForm.area.trim() && !locForm.city.trim() && !locForm.postal_code.trim()) {
      setFeedback({ type: "error", message: "Enter street, area, PIN code, or city first." });
      return;
    }
    setVerifyingLocation(true);
    setFeedback(null);
    try {
      const res = await authFetch("/api/business/resolve-maps-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "manual",
          address: locForm.address.trim(),
          area: locForm.area.trim(),
          postalCode: locForm.postal_code.trim(),
          city: locForm.city.trim(),
          district: locForm.district.trim(),
          state: locForm.state.trim(),
          country: locForm.country.trim() || "India",
        }),
      });
      const data = await res.json().catch(() => null);
      if (data?.verified && data?.coords) {
        setLocForm((prev) => ({
          ...prev,
          latitude: String(data.coords.latitude),
          longitude: String(data.coords.longitude),
          area: prev.area.trim() || data.area || "",
          city: prev.city.trim() || data.city || "",
          district: prev.district.trim() || data.district || "",
          state: prev.state.trim() || data.state || "",
          postal_code: prev.postal_code.trim() || data.postalCode || "",
        }));
        setResolvedLocationPreview(data.formattedAddress || "Verified address confirmed");
        setFeedback({ type: "success", message: "Address verified! Click Save Settings to apply." });
      } else {
        setResolvedLocationPreview(null);
        setFeedback({
          type: "error",
          message:
            data?.message || "Could not verify this address. Check street, area, PIN code, and city.",
        });
      }
    } catch {
      setFeedback({ type: "error", message: "Unable to verify address right now." });
    } finally {
      setVerifyingLocation(false);
    }
  };

  const handleGoogleMapsUrlChange = (rawVal: string) => {
    const parsedCoords = parseGoogleMapsCoords(rawVal);
    const placeHint = extractPlaceHintFromGoogleMapsUrl(rawVal);
    setResolvedLocationPreview(placeHint || null);
    setLocForm((prev) => ({
      ...prev,
      google_maps_url: rawVal,
      latitude: parsedCoords ? String(parsedCoords.latitude) : "",
      longitude: parsedCoords ? String(parsedCoords.longitude) : "",
      ...(placeHint && !prev.address.trim() ? { address: placeHint } : {}),
    }));

    if (rawVal.trim() && isValidGoogleMapsUrl(rawVal)) {
      setVerifyingLocation(true);
      authFetch("/api/business/resolve-maps-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "map_link", url: rawVal.trim() }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!d) return;
          if (d.formattedAddress) setResolvedLocationPreview(d.formattedAddress);
          if (!d.coords) return;
          setLocForm((prev) => {
            if (prev.google_maps_url.trim() !== rawVal.trim()) return prev;
            return {
              ...prev,
              latitude: String(d.coords.latitude),
              longitude: String(d.coords.longitude),
              address: d.address || prev.address,
              area: d.area || prev.area,
              city: d.city || prev.city,
              district: d.district || prev.district,
              state: d.state || prev.state,
              postal_code: d.postalCode || prev.postal_code,
              country: d.country || prev.country,
            };
          });
        })
        .catch(() => {})
        .finally(() => setVerifyingLocation(false));
    }
  };

  const handleSignOut = async () => {
    try {
      const { auth } = getFirebaseClient();
      if (auth) {
        const { signOut } = await import("firebase/auth");
        await signOut(auth);
      }
    } catch (e) {}

    if (typeof document !== "undefined") {
      document.cookie = "visroslot_session=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT";
      document.cookie = "slotora_session=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    }

    try {
      if (typeof window !== "undefined") {
        window.localStorage.removeItem("visroslot_session");
        window.localStorage.removeItem("slotora_session");
        window.sessionStorage.removeItem("visroslot_logo_3tap_v1");
      }
    } catch (e) {}

    try {
      await fetch("/auth/logout", { method: "POST", headers: { Accept: "application/json" } });
    } catch (e) {}

    if (typeof window !== "undefined") {
      window.location.replace("/login?logout=true");
    }
  };

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-12">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-navy-800">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-xl sm:text-2xl md:text-3xl font-black uppercase text-slate-900 dark:text-white break-words">
              Settings & Location
            </h1>
            {isOwner && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-gold-400 text-navy-950 shadow-xs">
                OWNER ACCESS
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-navy-400 mt-1">
            Manage your commercial identity, custom logo, business location, and owner credentials
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
          {business && (
            <button
              onClick={handleSaveAllSettings}
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-gold-400 hover:brightness-105 active:scale-95 text-navy-950 text-xs font-mono font-bold shadow-sm flex items-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin text-navy-950" /> : <Save className="w-4 h-4" />}
              <span>{saving ? "Saving Changes..." : "Save Settings"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSignOut}
            className="px-4 py-2.5 rounded-xl bg-white dark:bg-navy-900 border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-mono font-bold shadow-xs flex items-center gap-2 transition-all cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Log Out</span>
          </button>
        </div>
      </div>

      {/* Global Feedback Banner */}
      {feedback && (
        <div
          className={`p-4 rounded-2xl text-xs flex items-center gap-3 ${
            feedback.type === "success"
              ? "bg-emerald-50 border border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-700 dark:text-emerald-200"
              : "bg-red-50 border border-red-200 text-red-800 dark:bg-red-950/40 dark:border-red-700 dark:text-red-200"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
          )}
          <span className="font-semibold">{feedback.message}</span>
        </div>
      )}

      {/* Tabs Selector */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-navy-800 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab("business")}
          className={`px-4 py-2 rounded-xl text-xs font-mono font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === "business"
              ? "bg-[#101A2B] text-white dark:bg-gold-400 dark:text-navy-950 shadow-xs"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-navy-900"
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>Business Details & Logo</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("location")}
          className={`px-4 py-2 rounded-xl text-xs font-mono font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === "location"
              ? "bg-[#101A2B] text-white dark:bg-gold-400 dark:text-navy-950 shadow-xs"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-navy-900"
          }`}
        >
          <MapPin className="w-3.5 h-3.5" />
          <span>Business Location</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("owner")}
          className={`px-4 py-2 rounded-xl text-xs font-mono font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === "owner"
              ? "bg-[#101A2B] text-white dark:bg-gold-400 dark:text-navy-950 shadow-xs"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-navy-900"
          }`}
        >
          <User className="w-3.5 h-3.5" />
          <span>Owner Profile</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("rules")}
          className={`px-4 py-2 rounded-xl text-xs font-mono font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === "rules"
              ? "bg-[#101A2B] text-white dark:bg-gold-400 dark:text-navy-950 shadow-xs"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-navy-900"
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Booking Settings</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("privacy")}
          className={`px-4 py-2 rounded-xl text-xs font-mono font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === "privacy"
              ? "bg-[#046A38] text-white dark:bg-[#9EF6B6] dark:text-[#043D2E] shadow-xs"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-navy-900"
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Privacy &amp; Data (DPDP)</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("updates");
            checkForClientUpdates(true);
          }}
          className={`px-4 py-2 rounded-xl text-xs font-mono font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === "updates"
              ? "bg-[#046A38] text-white dark:bg-[#9EF6B6] dark:text-[#043D2E] shadow-xs"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-navy-900"
          }`}
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>App Updates</span>
          {(needsNativeShellUpgrade ||
            (clientShellType !== "web" &&
              ((liveVersionInfo?.webVersion && installedWebVersion !== liveVersionInfo.webVersion) ||
                (liveVersionInfo?.releaseId && installedReleaseId && installedReleaseId !== liveVersionInfo.releaseId)))) && (
              <span className="w-2 h-2 rounded-full bg-amber-400" title="Update available" />
            )}
        </button>
      </div>

      {/* TAB 1: Business Details & Custom Logo */}
      {activeTab === "business" && (
        <div className="space-y-6">
          {/* Logo Management Box */}
          <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 shadow-sm space-y-6">
            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Camera className="w-4 h-4 text-[#C49A46]" />
                <span>Business Brand Logo</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Upload your independent commercial logo. This logo appears dynamically on your public booking page, confirmation receipts, and customer appointment views.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-6 pt-2">
              {/* Logo Preview Container (Circle) */}
              <div className="w-28 h-28 rounded-full bg-[#F7F5F0] dark:bg-navy-950 border-2 border-slate-200 dark:border-navy-700 flex items-center justify-center shadow-sm overflow-hidden shrink-0">
                {currentDisplayLogo ? (
                  <img
                    src={currentDisplayLogo}
                    alt={bizForm.name || "Business Logo"}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="text-center p-2 text-slate-400 text-xs font-mono">
                    <Building2 className="w-8 h-8 mx-auto mb-1 text-slate-300 dark:text-navy-600" />
                    <span>No Logo</span>
                  </div>
                )}
              </div>

              {/* Upload Controls */}
              <div className="space-y-3">
                <input
                  type="file"
                  ref={logoInputRef}
                  onChange={handleLogoUpload}
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                />

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="px-4 py-2 rounded-xl text-xs font-mono font-bold bg-[#101A2B] text-white dark:bg-white dark:text-navy-950 hover:brightness-105 transition-all flex items-center gap-2 cursor-pointer shadow-xs"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{bizForm.logo_url ? "Change Logo" : "Upload Logo"}</span>
                  </button>

                  {bizForm.logo_url && (
                    <button
                      type="button"
                      onClick={handleRemoveLogo}
                      disabled={saving}
                      className="px-4 py-2 rounded-xl text-xs font-mono font-bold text-red-600 border border-red-200 dark:border-red-900/60 hover:bg-red-50 dark:hover:bg-red-950/40 transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>

                {logoUploadProgress !== null && (
                  <div className="w-48 space-y-1">
                    <div className="w-full bg-slate-100 dark:bg-navy-950 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-gold-500 h-full transition-all duration-200"
                        style={{ width: `${logoUploadProgress}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono text-slate-400">Uploading {logoUploadProgress}%</span>
                  </div>
                )}

                <p className="text-[11px] text-slate-400">
                  Accepts PNG, JPG, or WebP up to 5MB. Crop &amp; adjust into a circle before instant upload.
                </p>
              </div>
            </div>
          </div>

          {/* Business Details Form */}
          <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 shadow-sm space-y-5">
            <div className="pb-3 border-b border-slate-100 dark:border-navy-800">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Commercial Profile Details
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Information displayed to customers on your public booking page.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                  Business Name
                </label>
                <input
                  type="text"
                  required
                  value={bizForm.name}
                  onChange={(e) => setBizForm({ ...bizForm, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                  Business Category
                </label>
                <select
                  value={bizForm.category}
                  onChange={(e) => setBizForm({ ...bizForm, category: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
                >
                  {businessCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              {/* Public Booking Slug */}
              <div className="md:col-span-2">
                <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                  Public Booking Link Slug
                </label>
                <div className="flex items-center">
                  <span className="px-3 py-2.5 text-xs font-mono bg-slate-100 dark:bg-navy-950 text-slate-500 border border-r-0 border-slate-200 dark:border-navy-700 rounded-l-xl">
                    {typeof window !== "undefined" ? window.location.host : "visroslot.com"}/book/
                  </span>
                  <input
                    type="text"
                    required
                    value={bizForm.slug}
                    onChange={(e) => setBizForm({ ...bizForm, slug: generateSlug(e.target.value) })}
                    className="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-r-xl"
                  />
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="ml-2 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-navy-700 text-xs font-mono flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-navy-800"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? "Copied" : "Copy"}</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                  Public Phone
                </label>
                <input
                  type="tel"
                  value={bizForm.phone}
                  onChange={(e) => setBizForm({ ...bizForm, phone: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                  Public Contact Email
                </label>
                <input
                  type="email"
                  value={bizForm.email}
                  onChange={(e) => setBizForm({ ...bizForm, email: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                  Website URL (Optional)
                </label>
                <input
                  type="url"
                  placeholder="https://yourwebsite.com"
                  value={bizForm.website}
                  onChange={(e) => setBizForm({ ...bizForm, website: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                  Business Description
                </label>
                <textarea
                  rows={3}
                  value={bizForm.description}
                  onChange={(e) => setBizForm({ ...bizForm, description: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Location & Interactive Map */}
      {activeTab === "location" && (
        <div className="space-y-6">
          <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-navy-800">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#C49A46]" />
                  <span>Business Location (Google Maps Link or Manual Entry)</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Paste your Google Maps link or enter your physical address manually so customers can get directions.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                <div className="inline-flex rounded-xl bg-slate-100 dark:bg-navy-950 p-1 border border-slate-200 dark:border-navy-700">
                  <button
                    type="button"
                    onClick={() => {
                      setLocationMode("map_link");
                      setResolvedLocationPreview(null);
                      setLocForm((prev) => ({ ...prev, latitude: "", longitude: "" }));
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                      locationMode === "map_link"
                        ? "bg-white dark:bg-navy-800 text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    Google Maps Link
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLocationMode("manual");
                      setResolvedLocationPreview(null);
                      setLocForm((prev) => ({
                        ...prev,
                        google_maps_url: "",
                        latitude: "",
                        longitude: "",
                      }));
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                      locationMode === "manual"
                        ? "bg-white dark:bg-navy-800 text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    Enter Manually
                  </button>
                </div>
              </div>
            </div>

            {locationMode === "map_link" ? (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 space-y-2.5">
                  <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold">
                    Google Maps Share / Place Link
                  </label>
                  <input
                    type="url"
                    required
                    placeholder="https://maps.app.goo.gl/... or https://www.google.com/maps/place/..."
                    value={locForm.google_maps_url}
                    onChange={(e) => handleGoogleMapsUrlChange(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-700 rounded-xl"
                  />
                  {verifyingLocation ? (
                    <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Resolving business location from Google Maps link...</span>
                    </p>
                  ) : locForm.google_maps_url.trim() ? (
                    isValidGoogleMapsUrl(locForm.google_maps_url) ? (
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {resolvedLocationPreview
                            ? `Confirmed Location: ${resolvedLocationPreview}`
                            : "Google Maps link verified — address will be stored automatically on save."}
                        </span>
                      </p>
                    ) : (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                        Please paste a valid Google Maps link (maps.app.goo.gl or google.com/maps/...).
                      </p>
                    )
                  ) : (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Open Google Maps → tap Share → Copy Link and paste here. Coordinates are verified internally and never shown publicly.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                    Building / Shop / Street
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Building no., shop, street"
                    value={locForm.address}
                    onChange={(e) => {
                      setResolvedLocationPreview(null);
                      setLocForm({ ...locForm, address: e.target.value, latitude: "", longitude: "" });
                    }}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                    Area / Locality
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. H.B. Colony, Madhapur"
                    value={locForm.area}
                    onChange={(e) => {
                      setResolvedLocationPreview(null);
                      setLocForm({ ...locForm, area: e.target.value, latitude: "", longitude: "" });
                    }}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                    Landmark (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="Near Metro Station / Temple / Mall"
                    value={locForm.landmark}
                    onChange={(e) => {
                      setResolvedLocationPreview(null);
                      setLocForm({ ...locForm, landmark: e.target.value, latitude: "", longitude: "" });
                    }}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                    Postal Code / PIN
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="e.g. 500040"
                    value={locForm.postal_code}
                    onChange={(e) => {
                      setResolvedLocationPreview(null);
                      setLocForm({
                        ...locForm,
                        postal_code: e.target.value.replace(/\D/g, "").slice(0, 6),
                        latitude: "",
                        longitude: "",
                      });
                    }}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                    City
                  </label>
                  <input
                    type="text"
                    required
                    value={locForm.city}
                    onChange={(e) => {
                      setResolvedLocationPreview(null);
                      setLocForm({ ...locForm, city: e.target.value, latitude: "", longitude: "" });
                    }}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                    District
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Hyderabad, Medchal–Malkajgiri"
                    value={locForm.district}
                    onChange={(e) => {
                      setResolvedLocationPreview(null);
                      setLocForm({ ...locForm, district: e.target.value, latitude: "", longitude: "" });
                    }}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                    State / Province
                  </label>
                  <input
                    type="text"
                    value={locForm.state}
                    onChange={(e) => {
                      setResolvedLocationPreview(null);
                      setLocForm({ ...locForm, state: e.target.value, latitude: "", longitude: "" });
                    }}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                    Country
                  </label>
                  <input
                    type="text"
                    value={locForm.country}
                    onChange={(e) => {
                      setResolvedLocationPreview(null);
                      setLocForm({ ...locForm, country: e.target.value, latitude: "", longitude: "" });
                    }}
                    className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
                  />
                </div>

                <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleVerifyManualAddress}
                    disabled={verifyingLocation}
                    className="px-4 py-2 rounded-xl border border-[#046A38] text-[#046A38] dark:text-[#9EF6B6] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#DDF3E5]/40 cursor-pointer disabled:opacity-60"
                  >
                    {verifyingLocation ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MapPin className="w-3.5 h-3.5" />}
                    <span>{verifyingLocation ? "Verifying Address..." : "Confirm & Verify Address"}</span>
                  </button>
                  {resolvedLocationPreview && (
                    <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Confirmed: {resolvedLocationPreview}</span>
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2 p-4 rounded-2xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      Show My Business in Nearby Discovery
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-mono uppercase font-semibold ${
                        verificationStatus === "approved"
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                          : verificationStatus === "rejected" || verificationStatus === "suspended"
                          ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                          : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                      }`}
                    >
                      Verification: {verificationStatus}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono uppercase font-semibold bg-slate-200/70 dark:bg-navy-800 text-slate-700 dark:text-slate-300">
                      Profile: {publicProfileStatus}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    ON: Eligible customers can discover your business when at least one active service and confirmed address exist. OFF: Hides from Discovery while keeping your direct booking link active.
                  </p>
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white shrink-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={discoveryEnabled}
                    onChange={(e) => setDiscoveryEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[#046A38] rounded"
                  />
                  <span>{discoveryEnabled ? "ON" : "OFF"}</span>
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Owner Profile */}
      {activeTab === "owner" && (
        <div className="space-y-6">
          <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 shadow-sm space-y-6">
            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <User className="w-4 h-4 text-[#C49A46]" />
                <span>Business Owner Identity</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Your personal owner credentials. This identity is kept strictly separate from your public commercial business logo.
              </p>
            </div>

            {/* Owner Photo Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-6 pt-2">
              <div className="w-24 h-24 rounded-full bg-[#F7F5F0] dark:bg-navy-950 border-2 border-slate-200 dark:border-navy-700 flex items-center justify-center shadow-sm overflow-hidden shrink-0">
                {currentDisplayOwnerPhoto ? (
                  <img
                    src={currentDisplayOwnerPhoto}
                    alt={ownerForm.fullName || "Owner"}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="text-2xl font-display font-black text-[#C49A46]">
                    {(ownerForm.fullName || ownerForm.email || "O").charAt(0).toUpperCase()}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <input
                  type="file"
                  ref={ownerAvatarInputRef}
                  onChange={handleOwnerPhotoUpload}
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                />

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => ownerAvatarInputRef.current?.click()}
                    className="px-4 py-2 rounded-xl text-xs font-mono font-bold bg-[#101A2B] text-white dark:bg-white dark:text-navy-950 hover:brightness-105 transition-all flex items-center gap-2 cursor-pointer shadow-xs"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{ownerForm.photoURL ? "Change Photo" : "Upload Photo"}</span>
                  </button>

                  {ownerForm.photoURL && (
                    <button
                      type="button"
                      onClick={handleRemoveOwnerPhoto}
                      disabled={saving}
                      className="px-4 py-2 rounded-xl text-xs font-mono font-bold text-red-600 border border-red-200 dark:border-red-900/60 hover:bg-red-50 dark:hover:bg-red-950/40 transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>

                {ownerAvatarProgress !== null && (
                  <div className="w-48 space-y-1">
                    <div className="w-full bg-slate-100 dark:bg-navy-950 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-gold-500 h-full transition-all duration-200"
                        style={{ width: `${ownerAvatarProgress}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono text-slate-400">Uploading {ownerAvatarProgress}%</span>
                  </div>
                )}

                <p className="text-[11px] text-slate-400">
                  Accepts JPEG, PNG, WebP up to 5MB.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-100 dark:border-navy-800">
              <div>
                <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                  Owner Full Name
                </label>
                <input
                  type="text"
                  required
                  value={ownerForm.fullName}
                  onChange={(e) => setOwnerForm({ ...ownerForm, fullName: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                  Direct Mobile Number
                </label>
                <input
                  type="tel"
                  value={ownerForm.phone}
                  onChange={(e) => setOwnerForm({ ...ownerForm, phone: e.target.value })}
                  placeholder={`e.g. ${randomExample.phone}`}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl font-mono"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                  Master Account Email (Verified)
                </label>
                <input
                  type="email"
                  disabled
                  value={ownerForm.email}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-100 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 rounded-xl font-mono text-slate-500 cursor-not-allowed"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Booking Settings */}
      {activeTab === "rules" && (
        <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 shadow-sm space-y-6">
          <div className="pb-3 border-b border-slate-100 dark:border-navy-800">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#C49A46]" />
              <span>Booking Settings & Operating Policies</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Configure slot intervals, buffer times, and public booking status.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                Public Booking Link Status
              </label>
              <select
                value={rulesForm.publicBookingStatus}
                onChange={(e) => setRulesForm({ ...rulesForm, publicBookingStatus: e.target.value })}
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl font-mono font-bold"
              >
                <option value="ACTIVE">ACTIVE (Accepting Bookings)</option>
                <option value="PAUSED">PAUSED (Temporarily Suspended)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                Slot Interval
              </label>
              <select
                value={rulesForm.slot_interval_minutes}
                onChange={(e) => setRulesForm({ ...rulesForm, slot_interval_minutes: parseInt(e.target.value, 10) })}
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
              >
                <option value={15}>15 minutes interval</option>
                <option value={30}>30 minutes interval</option>
                <option value={45}>45 minutes interval</option>
                <option value={60}>60 minutes interval</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                Buffer Time Between Appointments
              </label>
              <select
                value={rulesForm.buffer_minutes}
                onChange={(e) => setRulesForm({ ...rulesForm, buffer_minutes: parseInt(e.target.value, 10) })}
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
              >
                <option value={0}>No buffer</option>
                <option value={5}>5 minutes buffer</option>
                <option value={10}>10 minutes buffer</option>
                <option value={15}>15 minutes buffer</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                Minimum Advance Notice
              </label>
              <select
                value={rulesForm.min_advance_hours}
                onChange={(e) => setRulesForm({ ...rulesForm, min_advance_hours: parseInt(e.target.value, 10) })}
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
              >
                <option value={0}>Instant / Same-hour (0 hrs)</option>
                <option value={1}>1 hour in advance</option>
                <option value={2}>2 hours in advance</option>
                <option value={4}>4 hours in advance</option>
                <option value={24}>24 hours (1 day) in advance</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                Maximum Advance Booking Window
              </label>
              <select
                value={rulesForm.max_advance_days}
                onChange={(e) => setRulesForm({ ...rulesForm, max_advance_days: parseInt(e.target.value, 10) })}
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
              >
                <option value={7}>Up to 7 days ahead</option>
                <option value={14}>Up to 14 days ahead</option>
                <option value={30}>Up to 30 days ahead</option>
                <option value={60}>Up to 60 days ahead</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-mono uppercase text-slate-700 dark:text-slate-300 font-bold mb-1">
                Cancellation Window
              </label>
              <select
                value={rulesForm.cancellation_notice_hours}
                onChange={(e) => setRulesForm({ ...rulesForm, cancellation_notice_hours: parseInt(e.target.value, 10) })}
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-700 rounded-xl"
              >
                <option value={2}>Allow cancel up to 2 hours before</option>
                <option value={4}>Allow cancel up to 4 hours before</option>
                <option value={12}>Allow cancel up to 12 hours before</option>
                <option value={24}>Allow cancel up to 24 hours before</option>
              </select>
            </div>

            <div className="md:col-span-2 p-4 sm:p-5 rounded-2xl bg-[#FAF9F3] dark:bg-navy-950 border border-[#D8DED8] dark:border-navy-800 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <label className="block text-xs font-mono uppercase text-[#046A38] dark:text-[#9EF6B6] font-bold">
                    Maximum Customers Per Time Slot
                  </label>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Controls how many customers can book the same time slot. Once full, the slot locks and hides automatically. Changes apply to future bookings without affecting existing appointments.
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-[#046A38]/10 text-[#046A38] dark:text-[#9EF6B6] font-mono text-xs font-bold shrink-0 self-start sm:self-center">
                  {rulesForm.max_customers_per_slot} {rulesForm.max_customers_per_slot === 1 ? "Customer" : "Customers"} / Slot
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {[1, 2, 3, 4, 5, 10].map((preset) => {
                  const active = rulesForm.max_customers_per_slot === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRulesForm({ ...rulesForm, max_customers_per_slot: preset })}
                      className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold border transition-all cursor-pointer ${
                        active
                          ? "bg-[#046A38] text-white border-[#046A38] shadow-xs"
                          : "bg-white dark:bg-navy-900 text-slate-700 dark:text-slate-200 border-[#D8DED8] dark:border-navy-700 hover:border-[#046A38]"
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
                <div className="flex items-center gap-2 ml-0 sm:ml-2">
                  <span className="text-[11px] font-mono text-slate-500">Custom:</span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={rulesForm.max_customers_per_slot}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      setRulesForm({
                        ...rulesForm,
                        max_customers_per_slot: Number.isFinite(val) ? Math.min(100, Math.max(1, val)) : 1,
                      });
                    }}
                    className="w-20 px-3 py-2 text-xs font-mono font-bold bg-white dark:bg-navy-900 border border-[#D8DED8] dark:border-navy-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-[#046A38]"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Privacy, Data & DPDP Compliance */}
      {activeTab === "privacy" && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
            <div className="pb-4 border-b border-slate-100 dark:border-navy-800 flex items-center justify-between">
              <div>
                <span className="text-xs font-mono uppercase tracking-wider text-[#046A38] dark:text-[#9EF6B6] font-bold">
                  DPDP Act 2023 &amp; Rules 2025
                </span>
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                  Tenant Data Protection &amp; Privacy Rights
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Manage your data isolation controls, export your customer records, or request account erasure.
                </p>
              </div>
              <ShieldCheck className="w-8 h-8 text-[#046A38] dark:text-[#9EF6B6] shrink-0" />
            </div>

            {/* Architecture Disclosures */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800">
                <div className="font-bold text-slate-900 dark:text-white">Tenant Isolation</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Multi-tenant Cloud Firestore security rules prevent cross-business data access.</div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800">
                <div className="font-bold text-slate-900 dark:text-white">Encryption Standard</div>
                <div className="text-[11px] text-slate-500 mt-0.5">All customer and appointment data is encrypted in transit (TLS 1.3) and at rest (AES-256).</div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800">
                <div className="font-bold text-slate-900 dark:text-white">Subscription Expiry Safety</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Expired plans pause public booking links without deleting customer profiles or appointment history.</div>
              </div>
            </div>

            {/* Business Owner Privacy Responsibilities */}
            <div className="p-4 sm:p-5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-navy-800 space-y-2.5 text-xs">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                Business Owner Privacy &amp; Access Control Responsibilities
              </h3>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                As a business owner collecting client information via your booking link and CRM, you act as the Data Fiduciary determining why customer appointment records and staff notes are collected for your business, while VISRO SLOT acts as a Data Processor on your behalf to provide scheduling, notifications, and storage infrastructure.
              </p>
              <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-300">
                <li>Use role-based permissions in <Link href="/app/staff" className="text-[#046A38] dark:text-[#9EF6B6] underline font-semibold">Staff Roster</Link> to restrict private customer notes and exports.</li>
                <li>Never record unnecessary sensitive personal details in internal staff notes.</li>
                <li>Respond promptly to customer access, correction, or deletion inquiries, or coordinate with VISRO&apos;s Privacy Desk via <Link href="/grievance-redressal" className="text-[#046A38] dark:text-[#9EF6B6] underline font-semibold">Grievance Redressal</Link>.</li>
              </ul>
              <div className="flex flex-wrap gap-3 pt-1 font-semibold text-[#046A38] dark:text-[#9EF6B6]">
                <Link href="/privacy-policy" target="_blank" className="underline">Privacy Policy</Link>
                <Link href="/terms" target="_blank" className="underline">Terms &amp; Conditions</Link>
                <Link href="/data-deletion" target="_blank" className="underline">Data Deletion &amp; Retention</Link>
                <Link href="/cookie-policy" target="_blank" className="underline">Cookie Policy</Link>
              </div>
            </div>

            {/* Action 1: Export My Business Data */}
            <div className="p-4 rounded-xl bg-[#FAF9F3] dark:bg-navy-950 border border-[#D8DED8] dark:border-navy-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  Download Tenant Data (Right to Access - Section 11)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Download a machine-readable JSON archive containing your configured services, staff rosters, business metadata, and operating rules.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const exportPayload = {
                    business,
                    exported_at: new Date().toISOString(),
                    tenant_id: business?.id,
                    data_fiduciary: "VISROSLOT",
                    statutory_standard: "DPDP Act 2023 Section 11",
                  };
                  const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `visroslot-tenant-export-${business?.slug || "backup"}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="px-4 py-2 rounded-lg bg-[#046A38] hover:bg-[#03522b] text-white text-xs font-bold transition-all shadow-xs shrink-0 cursor-pointer"
              >
                Download Data Archive (JSON)
              </button>
            </div>

            {/* Action 2: Link to Statutory Requests Portal */}
            <div className="p-4 rounded-xl bg-[#FAF9F3] dark:bg-navy-950 border border-[#D8DED8] dark:border-navy-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  Submit Statutory Privacy Request
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Exercise statutory rights to correct records, withdraw consent, or lodge a formal grievance with the Data Protection Officer.
                </p>
              </div>
              <Link
                href="/privacy/requests"
                target="_blank"
                className="px-4 py-2 rounded-lg border border-[#046A38] text-[#046A38] dark:text-[#9EF6B6] hover:bg-[#046A38]/10 text-xs font-bold transition-all shrink-0"
              >
                Open DPDP Rights Portal →
              </Link>
            </div>

            {/* Action 3: Account Erasure & Deletion */}
            <div className="p-4 sm:p-5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20 space-y-3">
              <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400">
                <Trash2 className="w-4 h-4 shrink-0" />
                <h3 className="font-bold text-sm">
                  Request Business Account Deletion (Right to Erasure - Section 12)
                </h3>
              </div>
              <p className="text-xs text-rose-800/80 dark:text-rose-300/80 leading-relaxed">
                Deactivating your account immediately pauses your public booking URL, suspends active schedules, and anonymizes your personal contact information. As mandated by Section 8(7) of the DPDP Act, historical financial invoices and tax audit transactions are retained for 7 years under Indian tax regulations.
              </p>
              <button
                type="button"
                onClick={async () => {
                  const confirmDel = window.confirm(
                    "Are you sure you want to delete and anonymize your business account? This will pause your public booking page and cannot be undone."
                  );
                  if (!confirmDel) return;

                  try {
                    setSaving(true);
                    const res = await authFetch("/api/privacy/delete-account", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                    });
                    const data = await res.json();
                    if (!res.ok) throw new Error(data.error || "Failed to process account deletion.");

                    alert("Your account has been deactivated and anonymized in compliance with DPDP Section 12.");
                    window.location.href = "/";
                  } catch (e: any) {
                    alert(e.message || "Could not complete deletion.");
                  } finally {
                    setSaving(false);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
              >
                Request Account Erasure &amp; Anonymization
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Save Trigger */}
      {business && (
        <div className="pt-4 flex items-center justify-between">
          <Link
            href="/app/overview"
            className="text-xs font-mono text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            ← Back to Overview
          </Link>

          <button
            onClick={handleSaveAllSettings}
            disabled={saving}
            className="px-8 py-3.5 rounded-full bg-gold-400 hover:brightness-105 active:scale-95 text-navy-950 text-xs font-mono font-bold shadow-md flex items-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin text-navy-950" /> : <Save className="w-4 h-4" />}
            <span>{saving ? "Saving All Changes..." : "Save All Settings"}</span>
          </button>
        </div>
      )}

      {/* Account Session & Logout Card */}
      {/* TAB 6: App Updates */}
      {activeTab === "updates" && (() => {
        const latestWeb = liveVersionInfo?.webVersion || installedWebVersion;
        const latestReleaseId = liveVersionInfo?.releaseId || installedReleaseId;
        const hasNewUpdate = Boolean(
          needsNativeShellUpgrade ||
            (clientShellType !== "web" &&
              ((installedReleaseId && latestReleaseId && installedReleaseId !== latestReleaseId) ||
                (installedWebVersion && latestWeb && installedWebVersion !== latestWeb)))
        );

        const applyClientUpdateNow = async () => {
          setApplyingUpdate(true);
          setUpdateCheckMessage(`Updating directly inside the app to v${latestWeb}...`);
          await applyInPlaceAppUpdate(
            liveVersionInfo?.webVersion ? String(liveVersionInfo.webVersion) : undefined,
            liveVersionInfo?.releaseId ? String(liveVersionInfo.releaseId) : undefined
          );
          if (liveVersionInfo?.webVersion) {
            setInstalledWebVersion(String(liveVersionInfo.webVersion));
          }
          if (liveVersionInfo?.releaseId) {
            setInstalledReleaseId(String(liveVersionInfo.releaseId));
          }
          setUpdateCheckMessage(`Updated to v${latestWeb}! Reloading cleanly...`);
          window.setTimeout(() => {
            window.location.reload();
          }, 300);
        };

        return (
          <div className="space-y-5">
            <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 shadow-xs space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <RefreshCw className="w-5 h-5 text-[#046A38] dark:text-[#C6A15B]" />
                    App Updates & Notifications
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    The website always uses the latest version automatically. In the PC &amp; Android apps, small updates install in-place without reinstalling.
                  </p>
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                    hasNewUpdate
                      ? "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30"
                      : "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30"
                  }`}
                >
                  {hasNewUpdate ? "Update Available" : "Up to Date"}
                </span>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-navy-800/60 border border-slate-200 dark:border-navy-700">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Installed Version
                  </p>
                  <p className="text-base font-bold text-slate-900 dark:text-white mt-1">
                    v{installedWebVersion || liveVersionInfo?.webVersion || "1.0.0"}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 capitalize">
                    Platform: {clientShellType === "pc" ? "PC App (.exe)" : clientShellType === "android" ? "Android App (.apk)" : "Web / PWA"}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 dark:bg-navy-800/60 border border-slate-200 dark:border-navy-700">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Latest Published
                  </p>
                  <p className="text-base font-bold text-slate-900 dark:text-white mt-1">
                    v{latestWeb || "1.0.0"}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {liveVersionInfo?.releaseTitle || "Live cloud release"}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 dark:bg-navy-800/60 border border-slate-200 dark:border-navy-700">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    PC & Android Builds
                  </p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                    PC v{liveVersionInfo?.exeVersionNum ?? 2} / APK v{liveVersionInfo?.apkVersionCode ?? 2}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Updated UI loads automatically
                  </p>
                </div>
              </div>

              {liveVersionInfo?.releaseNotes && (
                <div className="p-4 rounded-xl bg-[#046A38]/5 dark:bg-[#046A38]/20 border border-[#046A38]/20 text-xs text-slate-700 dark:text-slate-200">
                  <p className="font-semibold text-[#046A38] dark:text-[#C6A15B] mb-1">
                    Latest Release Notes
                  </p>
                  <p>{liveVersionInfo.releaseNotes}</p>
                </div>
              )}

              {updateCheckMessage && (
                <p className="text-xs font-medium text-[#046A38] dark:text-[#C6A15B]">
                  {updateCheckMessage}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => checkForClientUpdates(true)}
                  disabled={checkingUpdates}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdates ? "animate-spin" : ""}`} />
                  {checkingUpdates ? "Checking..." : "Check for Updates"}
                </button>

                <button
                  type="button"
                  onClick={applyClientUpdateNow}
                  disabled={applyingUpdate}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#046A38] hover:bg-[#03542C] text-white text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {applyingUpdate ? "Updating..." : hasNewUpdate ? "Update App Now" : "Refresh App Cache"}
                </button>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#046A38]/10 flex items-center justify-center shrink-0">
                    <Bell className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B]" />
                  </div>
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      Major Update Alerts Only
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      New features sync silently without popups; enable alerts only when a major VISROSLOT release is published.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const next = !autoNotifyUpdates;
                    setAutoNotifyUpdates(next);
                    localStorage.setItem(AUTO_NOTIFY_UPDATES_KEY, next ? "true" : "false");
                    if (next && "Notification" in window && Notification.permission === "default") {
                      await Notification.requestPermission().catch(() => undefined);
                    }
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                    autoNotifyUpdates
                      ? "bg-emerald-500 text-white"
                      : "bg-slate-100 dark:bg-navy-800 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {autoNotifyUpdates ? "Enabled" : "Disabled"}
                </button>
              </div>

              {!isInstalledAppShell && clientShellType === "web" && (
                <div className="pt-4 border-t border-slate-100 dark:border-navy-800 flex flex-wrap items-center gap-3">
                  <a
                    href={liveVersionInfo?.pcDownloadUrl || "/downloads/visroslot.exe"}
                    download="visroslot.exe"
                    onClick={() => markPlatformDownloaded("pc")}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-navy-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-navy-800 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download for PC
                  </a>
                  <a
                    href={liveVersionInfo?.macDownloadUrl || "/api/download?platform=mac"}
                    download={liveVersionInfo?.macDmgAvailable ? "VISRO.dmg" : "VISRO-Mac.zip"}
                    onClick={() => markPlatformDownloaded("mac")}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-navy-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-navy-800 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download for Mac
                  </a>
                  <a
                    href={liveVersionInfo?.androidDownloadUrl || "/downloads/visroslot.apk"}
                    download="visroslot.apk"
                    onClick={() => markPlatformDownloaded("android")}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-navy-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-navy-800 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download for Android
                  </a>
                  <a
                    href={liveVersionInfo?.iosDownloadUrl || "/api/download?platform=ios"}
                    download="VISRO-iOS.mobileconfig"
                    onClick={() => markPlatformDownloaded("ios")}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-navy-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-navy-800 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download for iOS
                  </a>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-navy-800 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Account Session
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Signed in as {currentUser?.email || ownerForm.email || "Business Owner"}. Sign out securely on this device.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={async () => {
              const confirmed = window.confirm(
                "Sign out of all active browser sessions and devices for this account?"
              );
              if (!confirmed) return;
              try {
                await authFetch("/api/auth/logout-all", { method: "POST" });
              } catch (e) {}
              await handleSignOut();
            }}
            className="px-4 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-mono font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <ShieldAlert className="w-4 h-4" />
            <span>Log Out All Devices</span>
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-mono font-bold shadow-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Log Out of Account</span>
          </button>
        </div>
      </div>

      <OwnerSmsSettingsPanel />

      <CircleLogoCropModal
        file={pendingCropLogoFile}
        onCancel={() => setPendingCropLogoFile(null)}
        onConfirm={handleConfirmCroppedLogo}
      />
    </div>
  );
}
