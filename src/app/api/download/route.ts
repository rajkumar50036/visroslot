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

  const assetConfig =
    platformParam === "pc"
      ? {
          path: "/downloads/visroslot.exe",
          query: `?v=${encodeURIComponent(VISRO_APP_VERSION.exeVersion)}`,
          filename: "visroslot.exe",
          contentType: "application/vnd.microsoft.portable-executable",
        }
      : platformParam === "mac"
      ? VISRO_APP_VERSION.macDmgAvailable
        ? {
            path: "/downloads/VISRO.dmg",
            query: `?v=${encodeURIComponent(VISRO_APP_VERSION.webVersion)}`,
            filename: "VISRO.dmg",
            contentType: "application/x-apple-diskimage",
          }
        : {
            path: "/downloads/VISRO-Mac.zip",
            query: `?v=${encodeURIComponent(VISRO_APP_VERSION.webVersion)}`,
            filename: "VISRO-Mac.zip",
            contentType: "application/zip",
          }
      : platformParam === "ios"
      ? {
          path: "/downloads/VISRO-iOS.mobileconfig",
          query: `?v=${encodeURIComponent(VISRO_APP_VERSION.webVersion)}`,
          filename: "VISRO-iOS.mobileconfig",
          contentType: "application/x-apple-aspen-config; charset=utf-8",
        }
      : {
          path: "/downloads/visroslot.apk",
          query: `?v=${encodeURIComponent(VISRO_APP_VERSION.apkVersionName)}`,
          filename: "visroslot.apk",
          contentType: "application/vnd.android.package-archive",
        };

  // Serve directly from Cloudflare Worker ASSETS binding with strict MIME & attachment headers when available
  try {
    const cfCtx = (globalThis as any)[Symbol.for("__cloudflare-context__")];
    const assetsBinding = cfCtx?.env?.ASSETS;
    if (assetsBinding && typeof assetsBinding.fetch === "function") {
      const assetUrl = new URL(assetConfig.path, request.url);
      const assetRes = await assetsBinding.fetch(new Request(assetUrl.toString()));
      if (assetRes.ok) {
        const headers = new Headers();
        headers.set("Content-Type", assetConfig.contentType);
        headers.set("Content-Disposition", `attachment; filename="${assetConfig.filename}"`);
        headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
        const contentLen = assetRes.headers.get("Content-Length");
        if (contentLen) headers.set("Content-Length", contentLen);
        return new NextResponse(assetRes.body, {
          status: 200,
          headers,
        });
      }
    }
  } catch {
    // Fallback cleanly to redirect below
  }

  return NextResponse.redirect(new URL(`${assetConfig.path}${assetConfig.query}`, request.url), {
    status: 302,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
