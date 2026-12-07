import { NextRequest, NextResponse } from "next/server";
import { VISRO_APP_VERSION } from "@/lib/appVersion";

export async function GET(request: NextRequest) {
  const platformParam = (request.nextUrl.searchParams.get("platform") || "").toLowerCase();
  if (
    platformParam !== "pc" &&
    platformParam !== "mac" &&
    platformParam !== "ios" &&
    platformParam !== "android"
  ) {
    return NextResponse.json(
      { error: "Invalid platform. Supported values: pc, mac, ios, android." },
      { status: 400 }
    );
  }

  const targetPath =
    platformParam === "pc"
      ? `/downloads/visroslot.exe?v=${encodeURIComponent(VISRO_APP_VERSION.exeVersion)}`
      : platformParam === "mac"
      ? VISRO_APP_VERSION.macDmgAvailable
        ? `/downloads/VISRO.dmg?v=${encodeURIComponent(VISRO_APP_VERSION.webVersion)}`
        : `/downloads/VISRO-Mac.zip?v=${encodeURIComponent(VISRO_APP_VERSION.webVersion)}`
      : platformParam === "ios"
      ? `/downloads/VISRO-iOS.mobileconfig?v=${encodeURIComponent(VISRO_APP_VERSION.webVersion)}`
      : `/downloads/visroslot.apk?v=${encodeURIComponent(VISRO_APP_VERSION.apkVersionName)}`;

  return NextResponse.redirect(new URL(targetPath, request.url), {
    status: 302,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
