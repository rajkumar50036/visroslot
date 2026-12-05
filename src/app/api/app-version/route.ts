import { NextRequest, NextResponse } from "next/server";
import { VISRO_APP_VERSION } from "@/lib/appVersion";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { verifySuperAdminSession, logAdminAudit } from "@/lib/auth/superAdmin";

export const dynamic = "force-dynamic";

export async function GET() {
  let override: Record<string, any> | null = null;
  try {
    const { db, isConfigured } = getFirebaseAdmin();
    if (db && isConfigured) {
      const snap = await db.collection("app_release").doc("global").get();
      if (snap.exists) {
        override = snap.data() || null;
      }
    }
  } catch {
    // Non-blocking fallback to static VISRO_APP_VERSION
  }

  const webVersion = String(override?.webVersion || VISRO_APP_VERSION.webVersion);
  const exeVersionNum = Number(override?.exeVersionNum) || VISRO_APP_VERSION.exeVersionNum;
  const apkVersionCode = Number(override?.apkVersionCode) || VISRO_APP_VERSION.apkVersionCode;
  const releaseId = String(override?.releaseId || `${webVersion}_${exeVersionNum}_${apkVersionCode}`);

  return NextResponse.json(
    {
      success: true,
      ...VISRO_APP_VERSION,
      webVersion,
      exeVersionNum: Math.max(exeVersionNum, VISRO_APP_VERSION.exeVersionNum),
      apkVersionCode: Math.max(apkVersionCode, VISRO_APP_VERSION.apkVersionCode),
      releaseId,
      releaseTitle: String(override?.releaseTitle || `VISROSLOT v${webVersion}`),
      releaseNotes: String(override?.releaseNotes || VISRO_APP_VERSION.notes),
      updatedAt: String(override?.updatedAt || VISRO_APP_VERSION.updatedAt),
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

/**
 * Super Admin endpoint to publish an instant live update announcement/version bump
 * to all connected PC, Android, and Web clients.
 */
export async function POST(req: NextRequest) {
  const auth = await verifySuperAdminSession(req);
  if (!auth.isAuthorized) {
    return NextResponse.json({ error: "Unauthorized: Owner access required." }, { status: 403 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { db, isConfigured } = getFirebaseAdmin();
    if (!db || !isConfigured) {
      return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
    }

    const nowIso = new Date().toISOString();
    const webVersion = String(body.webVersion || VISRO_APP_VERSION.webVersion).trim();
    const releaseTitle = String(body.releaseTitle || `VISROSLOT Update v${webVersion}`).trim().slice(0, 120);
    const releaseNotes = String(body.releaseNotes || VISRO_APP_VERSION.notes).trim().slice(0, 500);
    const exeVersionNum = Number(body.exeVersionNum) || VISRO_APP_VERSION.exeVersionNum;
    const apkVersionCode = Number(body.apkVersionCode) || VISRO_APP_VERSION.apkVersionCode;
    const releaseId = `${webVersion}_${Date.now()}`;

    const payload = {
      webVersion,
      releaseTitle,
      releaseNotes,
      exeVersionNum: Math.max(exeVersionNum, VISRO_APP_VERSION.exeVersionNum),
      apkVersionCode: Math.max(apkVersionCode, VISRO_APP_VERSION.apkVersionCode),
      releaseId,
      updatedAt: nowIso,
      publishedBy: auth.email || auth.uid || "super_admin",
    };

    await db.collection("app_release").doc("global").set(payload, { merge: true });

    await logAdminAudit({
      admin_uid: auth.uid || "super_admin",
      admin_email: auth.email || "super_admin",
      action: "PUBLISH_APP_UPDATE",
      target_record: "app_release/global",
      target_type: "system",
      outcome: "SUCCESS",
      metadata: payload,
      ip_address: req.headers.get("x-forwarded-for") || "unknown",
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      release: payload,
      message: "Live update notification published to all active PC, Android, and Web clients.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to publish app update." },
      { status: 500 }
    );
  }
}
