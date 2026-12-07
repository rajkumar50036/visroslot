"use client";

import { getFirebaseClient } from "@/lib/firebase/client";

let lastSyncedUid: string | null = null;
let lastSyncedAt = 0;
let inFlightSync: Promise<boolean> | null = null;

/**
 * Mints/refreshes the server-verified HttpOnly session cookie (`visroslot_user_sig`)
 * from a live Firebase User's ID Token.
 */
export interface SessionProfilePayload {
  fullName?: string;
  phone?: string;
  photoURL?: string;
  accountType?: "owner" | "customer";
  authProvider?: "google" | "email";
  dpdpConsent?: boolean;
}

export async function syncServerSessionCookie(
  user?: { uid: string; getIdToken: (forceRefresh?: boolean) => Promise<string> } | null,
  forceRefresh = false,
  profile?: SessionProfilePayload,
  turnstileToken?: string,
  handoffId?: string
): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const activeUser = user || getFirebaseClient().auth?.currentUser || null;
  if (!activeUser) return false;

  const now = Date.now();
  if (!forceRefresh && lastSyncedUid === activeUser.uid && now - lastSyncedAt < 5 * 60_000) {
    return true;
  }
  if (inFlightSync) return inFlightSync;

  inFlightSync = (async () => {
    try {
      const idToken = await activeUser.getIdToken(forceRefresh);
      if (!idToken) return false;
      const payload: Record<string, any> = { idToken };
      if (profile) payload.profile = profile;
      if (turnstileToken) payload.turnstileToken = turnstileToken;
      if (handoffId) payload.handoffId = handoffId;
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        lastSyncedUid = activeUser.uid;
        lastSyncedAt = Date.now();
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      inFlightSync = null;
    }
  })();

  return inFlightSync;
}

export async function clearServerSessionCookie(): Promise<void> {
  lastSyncedUid = null;
  lastSyncedAt = 0;
  try {
    await fetch("/api/auth/session", { method: "DELETE", credentials: "include" });
  } catch {
    // Best-effort clear
  }
}

async function waitForAuthUser(timeoutMs = 1500) {
  const { auth } = getFirebaseClient();
  if (!auth) return null;
  if (auth.currentUser) return auth.currentUser;

  return new Promise<any>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        unsub();
        resolve(auth.currentUser || null);
      }
    }, timeoutMs);
    const unsub = auth.onAuthStateChanged((u) => {
      if (!settled && u) {
        settled = true;
        clearTimeout(timer);
        unsub();
        resolve(u);
      }
    });
  });
}

/**
 * Authenticated fetch wrapper for client dashboard & onboarding API calls.
 * Attaches a live Firebase ID Token (`Authorization: Bearer <jwt>`) and credentials cookie.
 */
export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || undefined);

  try {
    const user = await waitForAuthUser();
    if (user && !headers.has("Authorization")) {
      const idToken = await user.getIdToken();
      if (idToken) {
        headers.set("Authorization", `Bearer ${idToken}`);
      }
    }
  } catch {
    // Cookie session still accompanies request via credentials: "include"
  }

  return fetch(input, {
    ...init,
    headers,
    credentials: init.credentials || "include",
  });
}
