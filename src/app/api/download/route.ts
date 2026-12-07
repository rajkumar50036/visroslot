import { NextRequest, NextResponse } from "next/server";
import { VISRO_APP_VERSION } from "@/lib/appVersion";

export async function GET(request: NextRequest) {
  const platformParam = (request.nextUrl.searchParams.get("platform") || "").toLowerCase();
  if (platformParam !== "pc" && platformParam !== "mac" && platformParam !== "android") {
    return NextResponse.json(
      { error: "Invalid platform. Supported values: pc, mac, android." },
      { status: 400 }
    );
  }

  if (platformParam === "mac" && !VISRO_APP_VERSION.macDmgAvailable) {
    return NextResponse.json(
      {
        available: false,
        platform: "mac",
        message:
          "macOS .dmg installer must be built on a macOS host. On Mac, open https://visroslot.com in Safari and click File -> Add to Dock (or Chrome -> Install App).",
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );
  }

  const targetPath =
    platformParam === "pc"
      ? `/downloads/visroslot.exe?v=${encodeURIComponent(VISRO_APP_VERSION.exeVersion)}`
      : platformParam === "mac"
      ? `/downloads/VISRO.dmg?v=${encodeURIComponent(VISRO_APP_VERSION.webVersion)}`
      : `/downloads/visroslot.apk?v=${encodeURIComponent(VISRO_APP_VERSION.apkVersionName)}`;

  return NextResponse.redirect(new URL(targetPath, request.url), {
    status: 302,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
