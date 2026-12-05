import { NextRequest, NextResponse } from "next/server";
import { VISRO_APP_VERSION } from "@/lib/appVersion";

export async function GET(request: NextRequest) {
  const platformParam = (request.nextUrl.searchParams.get("platform") || "").toLowerCase();
  if (platformParam !== "pc" && platformParam !== "android") {
    return NextResponse.json(
      { error: "Invalid platform. Supported values: pc, android." },
      { status: 400 }
    );
  }

  const targetPath =
    platformParam === "pc"
      ? `/downloads/visroslot.exe?v=${encodeURIComponent(VISRO_APP_VERSION.exeVersion)}`
      : `/downloads/visroslot.apk?v=${encodeURIComponent(VISRO_APP_VERSION.apkVersionName)}`;

  return NextResponse.redirect(new URL(targetPath, request.url), {
    status: 302,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
