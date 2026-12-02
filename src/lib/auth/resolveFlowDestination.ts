import { Firestore, doc, getDoc } from "firebase/firestore";
import { OWNER_EMAIL } from "@/lib/auth/userBusiness";
import { getOnboardingResumeState } from "@/lib/auth/onboardingResume";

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

  if (cleanEmail === OWNER_EMAIL) {
    return {
      destination: "/app/overview",
      role: "OWNER",
      hasPlan: true,
      hasBusiness: true,
    };
  }

  const userSnap = await getDoc(doc(db, "users", uid));
  const uData = userSnap.exists() ? userSnap.data() : null;

  if (uData?.role === "SUPER_ADMIN") {
    return {
      destination: "/super-admin",
      role: "SUPER_ADMIN",
      hasPlan: true,
      hasBusiness: true,
    };
  }

  if (preferredAccountType === "customer" || uData?.role === "CUSTOMER") {
    const safeNext = rawNext && rawNext.startsWith("/") ? rawNext : "/profile";
    return {
      destination: safeNext,
      role: "CUSTOMER",
      hasPlan: false,
      hasBusiness: false,
    };
  }

  const resume = await getOnboardingResumeState(db, uid, cleanEmail);
  const rawSubStatus = String(
    uData?.subscription_status || uData?.subscriptionStatus || ""
  ).toLowerCase();

  const hasPlan = Boolean(
    resume.hasSubscription ||
      resume.onboardingComplete ||
      uData?.payment_verified === true ||
      uData?.paymentVerified === true ||
      uData?.lifetime_free === true ||
      ["active", "trialing", "authenticated"].includes(rawSubStatus)
  );

  if (hasPlan) {
    if (resume.hasBusiness) {
      return {
        destination: "/app/overview",
        role: "OWNER",
        hasPlan: true,
        hasBusiness: true,
      };
    }
    return {
      destination: "/create-business-profile",
      role: "OWNER",
      hasPlan: true,
      hasBusiness: false,
    };
  }

  // Logged in but no active plan yet -> Next page after login (What/Why/Plans/FAQ)
  if (rawNext && rawNext.startsWith("/checkout")) {
    return {
      destination: rawNext,
      role: "OWNER",
      hasPlan: false,
      hasBusiness: resume.hasBusiness,
    };
  }

  return {
    destination: "/?welcome=1",
    role: "OWNER",
    hasPlan: false,
    hasBusiness: resume.hasBusiness,
  };
}
