import { Firestore, doc, getDoc } from "firebase/firestore";
import { OWNER_EMAIL } from "@/lib/auth/userBusiness";
import { getOnboardingResumeState } from "@/lib/auth/onboardingResume";
import { authFetch } from "@/lib/auth/clientAuthFetch";

export interface FlowDestinationResult {
  destination: string;
  role: "OWNER" | "CUSTOMER" | "SUPER_ADMIN";
  hasPlan: boolean;
  hasBusiness: boolean;
}

/**
 * Resolves the exact route a user should enter after logging in or visiting home,
 * aligned with the VISROSLOT user flowchart:
 * 1. Paid Owner with Business -> /app/overview
 * 2. Paid Owner without Business -> /create-business-profile
 * 3. Unpaid Owner -> / (Post-Login Overview, Plans & FAQ)
 * 4. Customer -> /profile (or requested booking link)
 */
export async function resolveFlowDestination(
  db: Firestore,
  uid: string,
  userEmail: string,
  preferredAccountType: "owner" | "customer" = "owner",
  rawNext?: string | null
): Promise<FlowDestinationResult> {
  const cleanEmail = (userEmail || "").toLowerCase().trim();
  const safeCustomerNext =
    rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//")
      ? rawNext
      : null;

  // Anyone (including existing Business Owners) signing in for Customer Directory goes to /discover
  if (preferredAccountType === "customer") {
    return {
      destination: safeCustomerNext || "/discover",
      role: cleanEmail === OWNER_EMAIL ? "OWNER" : "CUSTOMER",
      hasPlan: cleanEmail === OWNER_EMAIL,
      hasBusiness: cleanEmail === OWNER_EMAIL,
    };
  }

  if (cleanEmail === OWNER_EMAIL) {
    return {
      destination: "/app/overview",
      role: "OWNER",
      hasPlan: true,
      hasBusiness: true,
    };
  }

  let uData: Record<string, any> | null = null;
  try {
    const userSnap = await getDoc(doc(db, "users", uid));
    uData = userSnap.exists() ? userSnap.data() : null;
  } catch {
    uData = null;
  }

  if (uData?.role === "SUPER_ADMIN") {
    return {
      destination: "/super-admin",
      role: "SUPER_ADMIN",
      hasPlan: true,
      hasBusiness: true,
    };
  }

  let resume = await getOnboardingResumeState(db, uid, cleanEmail);
  const rawSubStatus = String(
    uData?.subscription_status || uData?.subscriptionStatus || ""
  ).toLowerCase();

  let hasPlan = Boolean(
    resume.hasSubscription ||
      resume.onboardingComplete ||
      uData?.payment_verified === true ||
      uData?.paymentVerified === true ||
      uData?.lifetime_free === true ||
      ["active", "trialing", "authenticated"].includes(rawSubStatus)
  );

  // Server-side fallback via /api/onboarding/resume in case client Firestore rules limit queries
  if ((!hasPlan || !resume.hasBusiness) && typeof window !== "undefined") {
    try {
      const apiRes = await authFetch("/api/onboarding/resume", { cache: "no-store" });
      if (apiRes.ok) {
        const apiData = await apiRes.json();
        if (apiData?.hasSubscription || apiData?.isSubscriptionActive) {
          hasPlan = true;
          if (apiData.hasBusiness) {
            resume = { ...resume, hasBusiness: true, hasSubscription: true };
          }
        }
      }
    } catch {}
  }

  if (hasPlan) {
    if (rawNext && rawNext.startsWith("/discover") && !rawNext.startsWith("//")) {
      return {
        destination: rawNext,
        role: "OWNER",
        hasPlan: true,
        hasBusiness: resume.hasBusiness,
      };
    }
    return {
      destination: "/app/overview",
      role: "OWNER",
      hasPlan: true,
      hasBusiness: resume.hasBusiness,
    };
  }

  // Logged in as owner (or existing customer upgrading to list their business) without active plan yet
  if (
    rawNext &&
    rawNext.startsWith("/") &&
    !rawNext.startsWith("//") &&
    (rawNext.startsWith("/pricing") ||
      rawNext.startsWith("/discover") ||
      rawNext.startsWith("/for-businesses"))
  ) {
    return {
      destination: rawNext,
      role: "OWNER",
      hasPlan: false,
      hasBusiness: resume.hasBusiness,
    };
  }

  return {
    destination: "/for-businesses?welcome=1#pricing",
    role: "OWNER",
    hasPlan: false,
    hasBusiness: resume.hasBusiness,
  };
}
