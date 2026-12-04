import QRCode from "qrcode";

/**
 * Resolves valid IANA timezone (business timezone or local browser fallback).
 */
export function resolveEffectiveTimezone(preferredTimezone?: string | null): string {
  const localTz =
    typeof Intl !== "undefined"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
      : "UTC";
  if (!preferredTimezone || typeof preferredTimezone !== "string" || !preferredTimezone.trim()) {
    return localTz;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: preferredTimezone.trim() }).format(new Date());
    return preferredTimezone.trim();
  } catch {
    return localTz;
  }
}

/**
 * Reads hour/minute/second in the given timezone safely (DST-aware).
 */
export function getZonedClockParts(
  date: Date = new Date(),
  timeZone?: string | null
): { hour: number; minute: number; second: number; timeZone: string } {
  const tz = resolveEffectiveTimezone(timeZone);
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(date);

    const read = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
    const rawHour = read("hour");
    return {
      hour: rawHour === 24 ? 0 : rawHour,
      minute: read("minute"),
      second: read("second"),
      timeZone: tz,
    };
  } catch {
    return {
      hour: date.getHours(),
      minute: date.getMinutes(),
      second: date.getSeconds(),
      timeZone: tz,
    };
  }
}

/**
 * Computes time-aware greeting phrase using exact bands:
 * 05:00-11:59 Good morning
 * 12:00-16:59 Good afternoon
 * 17:00-20:59 Good evening
 * 21:00-04:59 Good night
 */
export function getRealTimeGreeting(
  date: Date = new Date(),
  timeZone?: string | null
): "Good morning" | "Good afternoon" | "Good evening" | "Good night" {
  const { hour } = getZonedClockParts(date, timeZone);
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  if (hour >= 17 && hour < 21) return "Good evening";
  return "Good night";
}

/**
 * Returns formatted long date in target timezone (e.g. "Thursday, 3 December 2026").
 */
export function formatGreetingDate(
  date: Date = new Date(),
  timeZone?: string | null
): string {
  const tz = resolveEffectiveTimezone(timeZone);
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(date);
  } catch {
    return date.toDateString();
  }
}

/**
 * Calculates exact milliseconds until the next greeting or date boundary
 * (00:00, 05:00, 12:00, 17:00, 21:00 in the effective timezone) to trigger
 * automatic updates cleanly without polling.
 */
export function getMsUntilNextGreetingBoundary(
  date: Date = new Date(),
  timeZone?: string | null
): number {
  const { hour, minute, second } = getZonedClockParts(date, timeZone);
  const currentSecOfDay = hour * 3600 + minute * 60 + second;
  const boundaryHours = [5, 12, 17, 21, 24];
  const nextHour = boundaryHours.find((b) => b * 3600 > currentSecOfDay) || 24;
  const deltaSeconds = Math.max(1, nextHour * 3600 - currentSecOfDay);
  return deltaSeconds * 1000 + 250;
}

/**
 * Builds owner headline & optional secondary business welcome safely.
 */
export function buildOwnerDashboardGreeting({
  ownerFullName,
  businessName,
  date = new Date(),
  timeZone,
}: {
  ownerFullName?: string | null;
  businessName?: string | null;
  date?: Date;
  timeZone?: string | null;
}): {
  headline: string;
  secondaryLine: string | null;
  dateLabel: string;
} {
  const phrase = getRealTimeGreeting(date, timeZone);
  const cleanFirst = (ownerFullName || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)[0] || "";
  const safeFirst =
    cleanFirst && !["undefined", "null"].includes(cleanFirst.toLowerCase())
      ? cleanFirst
      : "";
  const cleanBiz =
    (businessName || "").trim() &&
    !["undefined", "null"].includes((businessName || "").trim().toLowerCase())
      ? (businessName || "").trim()
      : "";

  let headline = "Welcome back";
  let secondaryLine: string | null = null;

  if (safeFirst) {
    headline = `${phrase}, ${safeFirst}!`;
    if (cleanBiz) {
      secondaryLine = `Welcome back to ${cleanBiz}.`;
    }
  } else if (cleanBiz) {
    headline = `${phrase}, ${cleanBiz}!`;
  }

  return {
    headline,
    secondaryLine,
    dateLabel: formatGreetingDate(date, timeZone),
  };
}

/**
 * Formats the local wall-clock time for live greeting display.
 */
export function formatLiveClockTime(
  date: Date = new Date(),
  timeZone?: string | null
): string {
  const tz = resolveEffectiveTimezone(timeZone);
  return date.toLocaleTimeString("en-IN", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

/**
 * Opens WhatsApp share composer with the store booking URL and message.
 */
export function openWhatsAppShare(url: string, businessName?: string) {
  if (typeof window === "undefined" || !url) return;
  const label = businessName ? `${businessName}` : "our business";
  const text = `Book your appointment online with ${label} on VISROSLOT: ${url}`;
  window.open(
    `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`,
    "_blank",
    "noopener,noreferrer"
  );
}

/**
 * Triggers native Web Share API when available, or executes fallback handler.
 */
export async function triggerBookingShare({
  url,
  businessName,
  onFallback,
}: {
  url: string;
  businessName?: string;
  onFallback?: () => void;
}): Promise<boolean> {
  if (!url) return false;
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({
        title: `${businessName || "VISROSLOT"} Appointment Booking`,
        text: `Book your appointment online with ${businessName || "us"} on VISROSLOT:`,
        url,
      });
      return true;
    } catch (err: any) {
      if (err?.name === "AbortError") {
        return true;
      }
    }
  }
  if (onFallback) {
    onFallback();
  } else {
    openWhatsAppShare(url, businessName);
  }
  return false;
}

/**
 * Generates a high-resolution PNG store QR code poster and downloads it locally.
 */
export async function downloadStoreQrPng({
  url,
  businessName,
  slug,
}: {
  url: string;
  businessName?: string;
  slug?: string | null;
}): Promise<void> {
  if (typeof window === "undefined" || !url) return;

  const qrDataUrl = await QRCode.toDataURL(url, {
    width: 680,
    margin: 2,
    errorCorrectionLevel: "H",
    color: {
      dark: "#123C30",
      light: "#FFFFFF",
    },
  });

  const canvas = document.createElement("canvas");
  const width = 900;
  const height = 1080;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // White card backdrop
  ctx.fillStyle = "#FAF9F6";
  ctx.fillRect(0, 0, width, height);

  // Outer emerald accent border
  ctx.strokeStyle = "#123C30";
  ctx.lineWidth = 10;
  ctx.strokeRect(24, 24, width - 48, height - 48);

  // Header strip
  ctx.fillStyle = "#123C30";
  ctx.fillRect(24, 24, width - 48, 130);

  ctx.fillStyle = "#C6A15B";
  ctx.font = "bold 24px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("VISROSLOT INSTANT BOOKING", width / 2, 76);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 36px sans-serif";
  const safeName = (businessName || "Our Store").slice(0, 32);
  ctx.fillText(safeName, width / 2, 126);

  // White QR inner frame
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(100, 190, 700, 700);
  ctx.strokeStyle = "#E6EBE5";
  ctx.lineWidth = 4;
  ctx.strokeRect(100, 190, 700, 700);

  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Failed to render QR code image"));
    img.src = qrDataUrl;
  });
  ctx.drawImage(img, 120, 210, 660, 660);

  // Footer text
  ctx.fillStyle = "#123C30";
  ctx.font = "bold 30px sans-serif";
  ctx.fillText("Scan QR Code to Book Your Slot", width / 2, 952);

  ctx.fillStyle = "#4B5751";
  ctx.font = "22px monospace";
  const cleanUrl = url.replace(/^https?:\/\//, "");
  ctx.fillText(cleanUrl.slice(0, 56), width / 2, 998);

  const fileName = `visroslot-qr-${(slug || "store").replace(/[^a-z0-9-_]/gi, "-")}.png`;

  await new Promise<void>((resolve) => {
    canvas.toBlob(
      (blob) => {
        const triggerDownload = (href: string, revoke?: boolean) => {
          const link = document.createElement("a");
          link.href = href;
          link.download = fileName;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          if (revoke) {
            window.setTimeout(() => URL.revokeObjectURL(href), 1500);
          }
          resolve();
        };

        if (blob) {
          triggerDownload(URL.createObjectURL(blob), true);
        } else {
          triggerDownload(canvas.toDataURL("image/png"), false);
        }
      },
      "image/png",
      1
    );
  });
}
