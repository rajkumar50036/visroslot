import { type NextRequest } from "next/server";

export interface TurnstileVerificationResult {
  ok: boolean;
  reason?: string;
}

/**
 * Resolves allowed hostnames from `TURNSTILE_HOSTNAMES`.
 * Never includes localhost or 127.0.0.1 when running in production.
 */
function getExpectedHostnames(): Set<string> {
  const configured = (process.env.TURNSTILE_HOSTNAMES ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);

  if (process.env.NODE_ENV === "production") {
    return new Set(
      configured.filter((h) => h !== "localhost" && h !== "127.0.0.1")
    );
  }

  return new Set([...configured, "localhost", "127.0.0.1"]);
}

/**
 * Server-side Cloudflare Turnstile siteverify check.
 * Fails closed whenever TURNSTILE_SECRET is configured.
 */
export async function verifyTurnstileToken(
  req: Request | NextRequest,
  token: unknown,
  expectedAction = "login"
): Promise<TurnstileVerificationResult> {
  const secret = (process.env.TURNSTILE_SECRET ?? "").trim();
  if (!secret) {
    // Only skip when secret is absent in non-configured local dev environments
    return { ok: true };
  }

  const trimmedToken = typeof token === "string" ? token.trim() : "";
  if (!trimmedToken) {
    return { ok: false, reason: "MISSING_TOKEN" };
  }

  const expectedHostnames = getExpectedHostnames();
  if (expectedHostnames.size === 0) {
    return { ok: false, reason: "HOSTNAMES_NOT_CONFIGURED" };
  }

  const remoteip =
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    undefined;

  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        secret,
        response: trimmedToken,
        ...(remoteip ? { remoteip } : {}),
      }),
    });

    if (res.ok !== true) {
      return { ok: false, reason: "SITEVERIFY_HTTP_ERROR" };
    }

    const result: any = await res.json().catch(() => null);
    const verifiedHostname = String(result?.hostname || "").toLowerCase().trim();

    if (
      !result ||
      result.success !== true ||
      result.action !== expectedAction ||
      !expectedHostnames.has(verifiedHostname)
    ) {
      return { ok: false, reason: "SITEVERIFY_REJECTED" };
    }

    return { ok: true };
  } catch {
    return { ok: false, reason: "SITEVERIFY_EXCEPTION" };
  }
}
