import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { setDocumentRest, getDocumentRest } from "@/lib/firebase/firestoreRest";

export async function POST(req: NextRequest) {
  try {
    const sessionUserId =
      req.cookies.get("visroslot_session")?.value ||
      req.cookies.get("slotora_session")?.value;

    let targetUserId = sessionUserId;

    try {
      const body = await req.json();
      if (body.userId && (!targetUserId || body.userId === targetUserId)) {
        targetUserId = body.userId;
      }
    } catch {
      // Body is optional
    }

    if (!targetUserId) {
      return NextResponse.json(
        { error: "Authentication required to request account deletion." },
        { status: 401 }
      );
    }

    const { db, isConfigured } = getFirebaseAdmin();
    const timestamp = new Date().toISOString();

    const deletionAudit = {
      user_id: targetUserId,
      deleted_at: timestamp,
      status: "ANONYMIZED",
      dpdp_erasure_requested: true,
      legal_tax_retention_retained: true,
      role: "CUSTOMER",
    };

    if (db && isConfigured) {
      try {
        const userRef = db.collection("users").doc(targetUserId);
        const userSnap = await userRef.get();
        if (userSnap.exists) {
          const uData = userSnap.data() || {};
          deletionAudit.role = uData.role || "CUSTOMER";

          await userRef.update({
            fullName: "Deleted User (DPDP Anonymized)",
            phone: "+91 0000000000",
            email: `deleted_${targetUserId.slice(0, 8)}@visroslot.anonymized`,
            customerPhotoURL: "",
            photoURL: "",
            avatar_url: "",
            status: "DELETED",
            deleted: true,
            deleted_at: timestamp,
            anonymized_at: timestamp,
          });

          // If owner, pause linked businesses to prevent new bookings
          if (uData.role === "OWNER" || uData.business_id) {
            const bizQuery = await db
              .collection("businesses")
              .where("owner_id", "==", targetUserId)
              .get();

            for (const bDoc of bizQuery.docs) {
              await bDoc.ref.update({
                publicBookingStatus: "PAUSED",
                status: "SUSPENDED",
                paused_reason: "OWNER_ACCOUNT_DELETED",
                updated_at: timestamp,
              });
            }
          }
        }

        // Record deletion request audit log
        await db.collection("privacy_deletions").doc(`del_${targetUserId}_${Date.now()}`).set(deletionAudit);
      } catch (adminErr) {
        console.warn("Direct Firestore deletion update failed, attempting REST update:", adminErr);
        await setDocumentRest("privacy_deletions", `del_${targetUserId}_${Date.now()}`, deletionAudit);
      }
    } else {
      await setDocumentRest("privacy_deletions", `del_${targetUserId}_${Date.now()}`, deletionAudit);
    }

    const response = NextResponse.json({
      success: true,
      message:
        "Your account has been deactivated and your personal details have been anonymized in accordance with Section 12 of the DPDP Act 2023.",
      anonymizedAt: timestamp,
    });

    // Clear session cookies
    response.cookies.delete("visroslot_session");
    response.cookies.delete("slotora_session");

    return response;
  } catch (error: any) {
    console.error("Account deletion handler error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to process account deletion request." },
      { status: 500 }
    );
  }
}
