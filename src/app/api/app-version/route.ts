import { NextResponse } from "next/server";
import { VISRO_APP_VERSION } from "@/lib/appVersion";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    {
      success: true,
      ...VISRO_APP_VERSION,
      pcDownloadUrl: `https://visroslot.pages.dev${VISRO_APP_VERSION.pcDownloadPath}`,
      androidDownloadUrl: `https://visroslot.pages.dev${VISRO_APP_VERSION.androidDownloadPath}`,
    },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        "CDN-Cache-Control": "no-store",
      },
    }
  );
}
