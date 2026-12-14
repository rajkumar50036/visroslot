"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Menu,
  X,
  Building2,
  Compass,
  LogOut,
  ChevronDown,
  Phone,
  ArrowRight,
  UserCheck,
} from "lucide-react";
import {
  VisroSlotLogo,
  VISRO_PHONE,
  VISRO_PHONE_TEL,
} from "@/components/brand/VisroSlotLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { BackNavButton } from "@/components/navigation/BackNavButton";

interface UserSession {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  isOwner: boolean;
  isPaid: boolean;
  hasBusiness: boolean;
  businessSlug?: string;
}

export default function Navbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [userSession, setUserSession] = useState<UserSession | null>(null);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);

  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          setIsScrolled(window.scrollY > 12);
          ticking = false;
        });
        ticking = true;
      }
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    const hasCookie =
      typeof document !== "undefined" &&
      (document.cookie.includes("visroslot_session=") ||
        document.cookie.includes("slotora_session="));

    if (!hasCookie) {
      setUserSession(null);
      return;
    }

    let unsubscribe = () => {};
    import("@/lib/firebase/client")
      .then(({ getFirebaseClient }) => {
        const { auth, db } = getFirebaseClient();
        if (auth) {
          import("firebase/auth").then(({ onAuthStateChanged }) => {
            unsubscribe = onAuthStateChanged(auth, async (user) => {
            if (user) {
              const email = user.email?.toLowerCase() || "";
              const isOwner =
                email === "rajkumar50036@gmail.com" ||
                user.uid === "vMZQTGlYSfM8adohQAZmSE3cNX02";

              let isPaid = isOwner;
              let hasBusiness = false;
              let businessSlug = isOwner ? "visroslot-hq" : "";

              if (db) {
                try {
                  const {
                    collection,
                    query,
                    where,
                    getDocs,
                    doc,
                    getDoc,
                  } = await import("firebase/firestore");

                  const userSnap = await getDoc(doc(db, "users", user.uid));
                  if (userSnap.exists()) {
                    const uData = userSnap.data();
                    if (
                      uData.lifetime_free ||
                      uData.is_owner ||
                      uData.is_paid ||
                      uData.subscription_status === "active"
                    ) {
                      isPaid = true;
                    }
                  }

                  const busSnap = await getDocs(
                    query(
                      collection(db, "businesses"),
                      where("owner_id", "==", user.uid)
                    )
                  );
                  if (!busSnap.empty) {
                    hasBusiness = true;
                    const bData = busSnap.docs[0].data();
                    businessSlug = bData.slug || "";
                    if (bData.lifetime_free) isPaid = true;

                    if (!isPaid) {
                      const subSnap = await getDocs(
                        query(
                          collection(db, "subscriptions"),
                          where("business_id", "==", busSnap.docs[0].id)
                        )
                      );
                      if (!subSnap.empty) {
                        const sData = subSnap.docs[0].data();
                        if (
                          sData.status === "ACTIVE" &&
                          sData.plan_id !== "free"
                        ) {
                          isPaid = true;
                        }
                      }
                    }
                  }
                } catch (e) {
                  console.warn("Navbar user context fallback:", (e as any)?.code || e);
                }
              }

              setUserSession({
                uid: user.uid,
                email: user.email || "",
                displayName:
                  user.displayName || user.email?.split("@")[0] || "Account",
                photoURL: user.photoURL || undefined,
                isOwner,
                isPaid,
                hasBusiness,
                businessSlug,
              });
            } else {
              setUserSession(null);
            }
          });
          });
        }
      })
      .catch((e) => {
        console.warn("Firebase client unavailable in Navbar:", e);
      });

    return () => unsubscribe();
  }, []);

  const handleSignOut = async () => {
    try {
      const { getFirebaseClient } = await import("@/lib/firebase/client");
      const { auth } = getFirebaseClient();
      if (auth) {
        const { signOut } = await import("firebase/auth");
        await signOut(auth);
      }
    } catch (e) {
      console.error("Error signing out:", e);
    }

    if (typeof document !== "undefined") {
      document.cookie =
        "visroslot_session=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT";
      document.cookie =
        "slotora_session=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    }
    try {
      window.localStorage.removeItem("visroslot_has_account");
    } catch {}
    await import("@/lib/auth/clientAuthFetch")
      .then(({ clearServerSessionCookie }) => clearServerSessionCookie())
      .catch(() => {});

    setUserSession(null);
    setProfileDropdownOpen(false);
    setMobileMenuOpen(false);
    window.location.href = "/?logout=true";
  };

  const navLinks = [
    { label: "Home", href: "/" },
    { label: "Discover", href: "/discover" },
    { label: "For Businesses", href: "/for-businesses" },
    { label: "Pricing", href: "/for-businesses#pricing" },
  ];

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 transition-colors duration-200 border-b ${
        isScrolled
          ? "bg-[#FFFFFF] dark:bg-[#0E1513] border-[#E8EDE9] dark:border-[#22322D]"
          : "bg-[#F8FAF8] dark:bg-[#0E1513] border-[#E8EDE9]/80 dark:border-[#22322D]"
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="h-16 flex items-center justify-between gap-4">
          {/* Back Arrow + Logo */}
          <div className="flex items-center gap-2.5">
            <BackNavButton variant="header" />
            <VisroSlotLogo size="md" href="/" />
          </div>

          {/* Desktop Navigation — Inter Weight 500 */}
          <nav className="hidden lg:flex items-center gap-8">
            {navLinks.map((link) => (
              <Link
                key={link.label}
                href={link.href}
                className="text-sm font-medium text-[#66736A] dark:text-[#A6B5AD] hover:text-[#202923] dark:hover:text-[#F2F4F2] transition-colors duration-150 py-1"
              >
                {link.label}
              </Link>
            ))}
          </nav>

          {/* Right Actions */}
          <div className="hidden lg:flex items-center gap-3">
            <a
              href={VISRO_PHONE_TEL}
              className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-sm font-medium text-[#66736A] dark:text-[#A6B5AD] hover:text-[#046A38] dark:hover:text-[#F2F4F2] transition-colors duration-150 tabular-nums"
              title="Call VISROSLOT Support"
            >
              <Phone className="w-3.5 h-3.5 text-[#046A38] dark:text-[#C6A15B]" />
              <span>{VISRO_PHONE}</span>
            </a>

            <ThemeToggle variant="compact" size="sm" />

            {userSession ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                  className="flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-lg bg-[#FFFFFF] hover:bg-[#F8FAF8] dark:bg-[#141F1C] dark:hover:bg-[#1B2A26] border border-[#E8EDE9] dark:border-[#22322D] transition-colors duration-150 text-left cursor-pointer"
                >
                  {userSession.photoURL ? (
                    <img
                      src={userSession.photoURL}
                      alt=""
                      className="w-6 h-6 rounded-md object-cover"
                    />
                  ) : (
                    <div className="w-6 h-6 rounded-md bg-[#046A38] text-[#FFFFFF] font-semibold text-xs flex items-center justify-center">
                      {userSession.displayName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span className="text-sm font-medium text-[#202923] dark:text-[#F2F4F2] max-w-[120px] truncate">
                    {userSession.displayName}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-[#66736A] dark:text-[#A6B5AD]" />
                </button>

                {profileDropdownOpen && (
                  <div className="absolute right-0 mt-2 w-60 rounded-xl bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E8EDE9] dark:border-[#22322D] shadow-lg py-2 z-50 text-sm">
                    <div className="px-4 py-2.5 border-b border-[#E8EDE9] dark:border-[#22322D]">
                      <p className="font-semibold text-[#202923] dark:text-[#F2F4F2] truncate">
                        {userSession.displayName}
                      </p>
                      <p className="text-xs text-[#66736A] dark:text-[#A6B5AD] truncate mt-0.5">
                        {userSession.email}
                      </p>
                    </div>

                    <div className="py-1">
                      {userSession.hasBusiness ? (
                        <Link
                          href="/app/overview"
                          onClick={() => setProfileDropdownOpen(false)}
                          className="flex items-center gap-2.5 px-4 py-2 text-[#202923] dark:text-[#F2F4F2] hover:bg-[#F8FAF8] dark:hover:bg-[#1B2A26] transition-colors"
                        >
                          <Building2 className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B]" />
                          <span>Owner Dashboard</span>
                        </Link>
                      ) : (
                        <Link
                          href="/for-businesses#pricing"
                          onClick={() => setProfileDropdownOpen(false)}
                          className="flex items-center gap-2.5 px-4 py-2 text-[#202923] dark:text-[#F2F4F2] hover:bg-[#F8FAF8] dark:hover:bg-[#1B2A26] transition-colors"
                        >
                          <Building2 className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B]" />
                          <span>List Your Business / Plans</span>
                        </Link>
                      )}

                      <Link
                        href="/discover"
                        onClick={() => setProfileDropdownOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2 text-[#046A38] dark:text-[#9EF6B6] hover:bg-[#F8FAF8] dark:hover:bg-[#1B2A26] transition-colors font-medium"
                      >
                        <Compass className="w-4 h-4" />
                        <span>Customer Directory</span>
                      </Link>

                      <Link
                        href="/profile"
                        onClick={() => setProfileDropdownOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2 text-[#202923] dark:text-[#F2F4F2] hover:bg-[#F8FAF8] dark:hover:bg-[#1B2A26] transition-colors"
                      >
                        <UserCheck className="w-4 h-4 text-[#66736A] dark:text-[#A6B5AD]" />
                        <span>Profile &amp; Appointments</span>
                      </Link>
                    </div>

                    <div className="pt-1 border-t border-[#E8EDE9] dark:border-[#22322D]">
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors text-left cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2.5">
                <Link
                  href="/login"
                  className="text-sm font-medium text-[#202923] dark:text-[#F2F4F2] hover:text-[#046A38] dark:hover:text-[#C6A15B] px-3 py-2 rounded-lg transition-colors duration-150"
                >
                  Login
                </Link>
                <Link
                  href="/for-businesses"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#046A38] hover:bg-[#034D2B] dark:bg-[#FFFFFF] dark:hover:bg-[#F8FAF8] text-[#FFFFFF] dark:text-[#202923] text-sm font-medium transition-colors duration-150"
                >
                  <span>For Businesses</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}
          </div>

          {/* Mobile Controls */}
          <div className="flex items-center gap-2 lg:hidden">
            <ThemeToggle variant="compact" size="sm" />

            {userSession ? (
              <Link
                href={userSession.hasBusiness ? "/app/overview" : "/profile"}
                className="flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-lg bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E8EDE9] dark:border-[#22322D]"
                title="My Profile"
              >
                {userSession.photoURL ? (
                  <img
                    src={userSession.photoURL}
                    alt=""
                    className="w-5 h-5 rounded object-cover"
                  />
                ) : (
                  <div className="w-5 h-5 rounded bg-[#046A38] text-white font-semibold text-[11px] flex items-center justify-center">
                    {userSession.displayName.charAt(0).toUpperCase()}
                  </div>
                )}
                <span className="text-xs font-medium text-[#202923] dark:text-[#F2F4F2] max-w-[70px] truncate">
                  Account
                </span>
              </Link>
            ) : (
              <Link
                href="/login"
                className="px-3 py-1.5 rounded-lg bg-[#046A38] text-[#FFFFFF] text-xs font-medium hover:bg-[#034D2B] transition-colors whitespace-nowrap shrink-0"
              >
                Login
              </Link>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg text-[#202923] dark:text-[#F2F4F2] hover:bg-[#E8EDE9]/60 dark:hover:bg-[#141F1C] transition-colors cursor-pointer"
              aria-label="Toggle Menu"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#FFFFFF] dark:bg-[#0E1513] border-b border-[#E8EDE9] dark:border-[#22322D] px-4 pt-3 pb-6 space-y-4">
          <nav className="flex flex-col space-y-1">
            {navLinks.map((link) => (
              <Link
                key={link.label}
                href={link.href}
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-lg text-sm font-medium text-[#202923] dark:text-[#F2F4F2] hover:bg-[#F8FAF8] dark:hover:bg-[#141F1C]"
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="pt-3 border-t border-[#E8EDE9] dark:border-[#22322D] space-y-3">
            <a
              href={VISRO_PHONE_TEL}
              className="flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-[#66736A] dark:text-[#A6B5AD] tabular-nums"
            >
              <Phone className="w-4 h-4 text-[#046A38] dark:text-[#C6A15B]" />
              <span>{VISRO_PHONE}</span>
            </a>

            {userSession ? (
              <div className="space-y-2">
                <Link
                  href={userSession.hasBusiness ? "/app/overview" : "/for-businesses#pricing"}
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#046A38] text-[#FFFFFF] text-sm font-medium"
                >
                  <Building2 className="w-4 h-4" />
                  <span>
                    {userSession.hasBusiness
                      ? "Open Dashboard"
                      : "Choose Your Plan"}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-rose-700 dark:text-rose-400 border border-[#E8EDE9] dark:border-[#22322D] text-sm font-medium cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-center px-4 py-2.5 rounded-lg border border-[#E8EDE9] dark:border-[#22322D] text-[#202923] dark:text-[#F2F4F2] text-sm font-medium"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#046A38] text-[#FFFFFF] text-sm font-medium"
                >
                  <span>Get Started</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
