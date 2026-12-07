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

  const overrideUpdatedMs = override?.updatedAt ? Date.parse(String(override.updatedAt)) : NaN;
  const staticUpdatedMs = Date.parse(VISRO_APP_VERSION.updatedAt);
  const useOverride = Boolean(
    override &&
      (!Number.isFinite(overrideUpdatedMs) || !Number.isFinite(staticUpdatedMs) || overrideUpdatedMs >= staticUpdatedMs)
  );
  const active = useOverride ? override : null;

  const webVersion = String(active?.webVersion || VISRO_APP_VERSION.webVersion);
  const exeVersionNum = Number(active?.exeVersionNum) || VISRO_APP_VERSION.exeVersionNum;
  const apkVersionCode = Number(active?.apkVersionCode) || VISRO_APP_VERSION.apkVersionCode;
  const minExeVersionNum = Number(active?.minExeVersionNum) || VISRO_APP_VERSION.minExeVersionNum;
  const minApkVersionCode = Number(active?.minApkVersionCode) || VISRO_APP_VERSION.minApkVersionCode;
  const isMajorUpdate = Boolean(active?.isMajorUpdate ?? VISRO_APP_VERSION.isMajorUpdate);
  const requiresNativeUpdate = Boolean(active?.requiresNativeUpdate ?? VISRO_APP_VERSION.requiresNativeUpdate);
  const releaseId = String(active?.releaseId || `${webVersion}_${exeVersionNum}_${apkVersionCode}`);

  return NextResponse.json(
    {
      success: true,
      ...VISRO_APP_VERSION,
      webVersion,
      exeVersionNum: Math.max(exeVersionNum, VISRO_APP_VERSION.exeVersionNum),
      apkVersionCode: Math.max(apkVersionCode, VISRO_APP_VERSION.apkVersionCode),
      minExeVersionNum,
      minApkVersionCode,
      isMajorUpdate,
      requiresNativeUpdate,
      releaseId,
      releaseTitle: String(active?.releaseTitle || `VISROSLOT v${webVersion}`),
      releaseNotes: String(active?.releaseNotes || VISRO_APP_VERSION.notes),
      updatedAt: String(active?.updatedAt || VISRO_APP_VERSION.updatedAt),
      pcDownloadUrl: `https://visroslot.com${VISRO_APP_VERSION.pcDownloadPath}`,
      macDownloadUrl: `https://visroslot.com${VISRO_APP_VERSION.macDownloadPath}`,
      iosDownloadUrl: `https://visroslot.com${VISRO_APP_VERSION.iosDownloadPath}`,
      androidDownloadUrl: `https://visroslot.com${VISRO_APP_VERSION.androidDownloadPath}`,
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
    const isMajorUpdate = Boolean(body.isMajorUpdate);
    const requiresNativeUpdate = Boolean(body.requiresNativeUpdate);
    const releaseId = `${webVersion}_${Date.now()}`;

    const payload = {
      webVersion,
      releaseTitle,
      releaseNotes,
      exeVersionNum: Math.max(exeVersionNum, VISRO_APP_VERSION.exeVersionNum),
      apkVersionCode: Math.max(apkVersionCode, VISRO_APP_VERSION.apkVersionCode),
      minExeVersionNum: requiresNativeUpdate
        ? Math.max(exeVersionNum, VISRO_APP_VERSION.exeVersionNum)
        : VISRO_APP_VERSION.minExeVersionNum,
      minApkVersionCode: requiresNativeUpdate
        ? Math.max(apkVersionCode, VISRO_APP_VERSION.apkVersionCode)
        : VISRO_APP_VERSION.minApkVersionCode,
      isMajorUpdate,
      requiresNativeUpdate,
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
      message: isMajorUpdate
        ? "Major update popup notification published to all active PC, Android, and Web clients."
        : "Automatic silent update published. Clients will receive new features without an update popup.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to publish app update." },
      { status: 500 }
    );
  }
}
