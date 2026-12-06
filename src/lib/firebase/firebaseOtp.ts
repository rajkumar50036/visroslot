import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  inMemoryPersistence,
  isSignInWithEmailLink,
  RecaptchaVerifier,
  sendSignInLinkToEmail,
  setPersistence,
  signInWithEmailLink,
  signInWithPhoneNumber,
  type Auth,
  type ConfirmationResult,
} from "firebase/auth";
import { firebaseConfig, isFirebaseConfigured } from "./client";

const OTP_VERIFIER_APP_NAME = "visro-otp-verifier";
export const FIREBASE_EMAIL_LINK_STORAGE_KEY = "visroslot_fb_email_link_target";

let secondaryApp: FirebaseApp | undefined;
let secondaryAuth: Auth | undefined;

/**
 * Returns an isolated in-memory Firebase Auth instance dedicated strictly to
 * OTP/Email-link verification so verifying a phone number or email link
 * never overwrites an already logged-in business owner session.
 */
export function getSecondaryOtpAuth(): Auth | null {
  if (typeof window === "undefined" || !isFirebaseConfigured()) return null;
  if (!secondaryApp) {
    const existing = getApps().find((a) => a.name === OTP_VERIFIER_APP_NAME);
    secondaryApp = existing || initializeApp(firebaseConfig, OTP_VERIFIER_APP_NAME);
    secondaryAuth = getAuth(secondaryApp);
    setPersistence(secondaryAuth, inMemoryPersistence).catch(() => {});
  }
  return secondaryAuth || null;
}

export function normalizeToE164(phone: string): string {
  const trimmed = String(phone || "").trim();
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+") && digits.length >= 10) {
    return `+${digits}`;
  }
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 11 && digits.startsWith("0") && /^[6-9]\d{9}$/.test(digits.slice(1))) {
    return `+91${digits.slice(1)}`;
  }
  if (digits.length === 12 && digits.startsWith("91")) {
    return `+${digits}`;
  }
  if (digits.length >= 10) {
    return `+${digits}`;
  }
  return "";
}

function mapFirebaseOtpError(err: any, channel: "phone" | "email"): string {
  const code = String(err?.code || "");
  if (code === "auth/operation-not-allowed") {
    return channel === "phone"
      ? "SMS OTP sign-in is not enabled on Firebase yet. Please verify with your signed-in account or Email verification."
      : "Email link sign-in is not enabled on Firebase yet. Please sign in to verify.";
  }
  if (code === "auth/billing-not-enabled" || code === "auth/quota-exceeded") {
    return "SMS quota is unavailable right now. Please verify using your signed-in account or Email verification.";
  }
  if (code === "auth/invalid-phone-number") {
    return "Please enter a valid 10-digit Indian mobile number or international number with country code.";
  }
  if (code === "auth/too-many-requests") {
    return "Too many verification attempts. Please wait a few minutes and try again.";
  }
  if (code === "auth/invalid-verification-code" || code === "auth/code-expired") {
    return "Invalid or expired 6-digit verification code. Please check and try again.";
  }
  return err?.message || "Verification failed. Please try again.";
}

let activeRecaptcha: RecaptchaVerifier | null = null;

export async function sendFirebasePhoneOtp(
  phone: string,
  containerId: string
): Promise<{ confirmationResult: ConfirmationResult; e164Phone: string }> {
  const auth = getSecondaryOtpAuth();
  if (!auth) {
    throw new Error("Firebase client configuration is unavailable.");
  }

  const e164Phone = normalizeToE164(phone);
  if (!e164Phone) {
    throw new Error("Enter a valid 10-digit mobile number.");
  }

  if (activeRecaptcha) {
    try {
      activeRecaptcha.clear();
    } catch {}
    activeRecaptcha = null;
  }

  const container = document.getElementById(containerId);
  if (container) {
    container.innerHTML = "";
  }

  try {
    activeRecaptcha = new RecaptchaVerifier(auth, containerId, {
      size: "invisible",
    });
    const confirmationResult = await signInWithPhoneNumber(auth, e164Phone, activeRecaptcha);
    return { confirmationResult, e164Phone };
  } catch (err: any) {
    if (activeRecaptcha) {
      try {
        activeRecaptcha.clear();
      } catch {}
      activeRecaptcha = null;
    }
    throw new Error(mapFirebaseOtpError(err, "phone"));
  }
}

export async function confirmFirebasePhoneOtp(
  confirmationResult: ConfirmationResult,
  otpCode: string
): Promise<{ idToken: string; uid: string; phoneNumber: string }> {
  const cleanCode = String(otpCode || "").replace(/\D/g, "").slice(0, 6);
  if (cleanCode.length !== 6) {
    throw new Error("Enter the complete 6-digit SMS verification code.");
  }

  try {
    const cred = await confirmationResult.confirm(cleanCode);
    const idToken = await cred.user.getIdToken(true);
    return {
      idToken,
      uid: cred.user.uid,
      phoneNumber: cred.user.phoneNumber || "",
    };
  } catch (err: any) {
    throw new Error(mapFirebaseOtpError(err, "phone"));
  }
}

export async function sendFirebaseEmailLinkVerification(
  email: string,
  continueUrl: string
): Promise<void> {
  const auth = getSecondaryOtpAuth();
  if (!auth) {
    throw new Error("Firebase client configuration is unavailable.");
  }
  const cleanEmail = String(email || "").trim().toLowerCase();
  try {
    await sendSignInLinkToEmail(auth, cleanEmail, {
      url: continueUrl,
      handleCodeInApp: true,
    });
    window.localStorage.setItem(FIREBASE_EMAIL_LINK_STORAGE_KEY, cleanEmail);
  } catch (err: any) {
    throw new Error(mapFirebaseOtpError(err, "email"));
  }
}

export async function completeFirebaseEmailLinkVerification(
  currentHref: string
): Promise<{ idToken: string; email: string } | null> {
  const auth = getSecondaryOtpAuth();
  if (!auth || typeof window === "undefined") return null;
  if (!isSignInWithEmailLink(auth, currentHref)) return null;

  const savedEmail = window.localStorage.getItem(FIREBASE_EMAIL_LINK_STORAGE_KEY) || "";
  if (!savedEmail) return null;

  const cred = await signInWithEmailLink(auth, savedEmail, currentHref);
  window.localStorage.removeItem(FIREBASE_EMAIL_LINK_STORAGE_KEY);
  const idToken = await cred.user.getIdToken(true);
  return {
    idToken,
    email: (cred.user.email || savedEmail).toLowerCase().trim(),
  };
}
