import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const platformParam = (request.nextUrl.searchParams.get("platform") || "").toLowerCase();
  if (platformParam !== "pc" && platformParam !== "android") {
    return NextResponse.json(
      { error: "Invalid platform. Supported values: pc, android." },
      { status: 400 }
    );
  }

  const targetPath =
    platformParam === "pc" ? "/downloads/VISROSLOT-PC.exe" : "/downloads/VISROSLOT-Android.apk";
  return NextResponse.redirect(new URL(targetPath, request.url), 302);
}
