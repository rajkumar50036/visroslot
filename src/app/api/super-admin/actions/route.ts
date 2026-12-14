import { NextResponse } from "next/server";
import { verifySuperAdminSession, logAdminAudit, SUPER_ADMIN_EMAIL } from "@/lib/auth/superAdmin";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { findLatestVerifiedCommercialPayment, normalizePlanId } from "@/lib/subscription/planEntitlements";

export async function POST(request: Request) {
  const authResult = await verifySuperAdminSession(request);
  if (!authResult.isAuthorized || !authResult.uid) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 403 });
  }

  const { db } = getFirebaseAdmin();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const body = await request.json();
    const { action, targetId: rawTargetId, businessId: bodyBizId, subscriptionId: bodySubId, userId: bodyUserId, data } = body;
    const targetId = rawTargetId || bodyBizId || bodySubId || bodyUserId || data?.targetId || "";

    const adminUid = authResult.uid;
    const adminEmail = authResult.email || SUPER_ADMIN_EMAIL;
    const nowIso = new Date().toISOString();

    const findUserBusinessDocs = async (uid: string) => {
      const snap = await db.collection("businesses").where("owner_id", "==", uid).get().catch(() => ({ docs: [] }));
      return snap.docs || [];
    };

    switch (action) {
      case "TOGGLE_BUSINESS_STATUS": {
        const businessRef = db.collection("businesses").doc(targetId);
        const docSnap = await businessRef.get();
        if (!docSnap.exists) {
          return NextResponse.json({ error: "Business not found." }, { status: 404 });
        }
        const bData = docSnap.data() || {};
        const isCurrentlyActive =
          String(bData.publicBookingStatus || bData.subscription_status || "ACTIVE").toUpperCase() === "ACTIVE";
        const newStatus = isCurrentlyActive ? "PAUSED" : "ACTIVE";

        await businessRef.update({
          subscription_status: isCurrentlyActive ? "paused" : "active",
          subscriptionStatus: newStatus,
          publicBookingStatus: newStatus,
          publicBookingPauseReason: isCurrentlyActive ? "ADMIN_PAUSED" : null,
          updated_at: nowIso,
          updatedAt: nowIso,
        });

        await logAdminAudit({
          admin_uid: adminUid,
          admin_email: adminEmail,
          action: "UPDATE_BUSINESS_STATUS",
          target_record: targetId,
          target_type: "business",
          outcome: "SUCCESS",
          metadata: { previous_status: bData.publicBookingStatus || bData.subscription_status, new_status: newStatus },
          ip_address: request.headers.get("x-forwarded-for") || "unknown",
        });

        return NextResponse.json({ success: true, newStatus });
      }

      case "EXTEND_SUBSCRIPTION": {
        const days = Number(data?.days || body.days) || 30;
        const subRef = db.collection("subscriptions").doc(targetId);
        const subSnap = await subRef.get();
        if (!subSnap.exists) {
          return NextResponse.json({ error: "Subscription record not found." }, { status: 404 });
        }
        const currentExp = subSnap.data()?.expires_at ? new Date(subSnap.data()?.expires_at) : new Date();
        const baseDate = currentExp > new Date() ? currentExp : new Date();
        const newExp = new Date(baseDate.getTime() + days * 86400000).toISOString();

        await subRef.update({
          expires_at: newExp,
          paid_through_date: newExp,
          paidThrough: newExp,
          nextRenewalAt: newExp,
          status: "active",
          subscriptionStatus: "ACTIVE",
          updated_at: nowIso,
        });

        // Also update corresponding business if linked
        const busId = subSnap.data()?.business_id || subSnap.data()?.businessId;
        if (busId) {
          await db.collection("businesses").doc(busId).update({
            subscription_expires_at: newExp,
            paid_through_date: newExp,
            subscription_status: "active",
            subscriptionStatus: "ACTIVE",
            publicBookingStatus: "ACTIVE",
            publicBookingPauseReason: null,
            updated_at: nowIso,
          }).catch(() => {});
        }

        await logAdminAudit({
          admin_uid: adminUid,
          admin_email: adminEmail,
          action: "EXTEND_SUBSCRIPTION_DAYS",
          target_record: targetId,
          target_type: "subscription",
          outcome: "SUCCESS",
          metadata: { added_days: days, new_expiry: newExp },
          ip_address: request.headers.get("x-forwarded-for") || "unknown",
        });

        return NextResponse.json({ success: true, newExpiry: newExp, newExpiresAt: newExp });
      }

      case "SUSPEND_USER":
      case "ACTIVATE_USER": {
        const userId = targetId;
        if (!userId) return NextResponse.json({ error: "User ID is required." }, { status: 400 });
        const suspend = action === "SUSPEND_USER";

        await db.collection("users").doc(userId).set(
          {
            suspended: suspend,
            accountStatus: suspend ? "SUSPENDED" : "ACTIVE",
            subscription_status: suspend ? "suspended" : "active",
            subscriptionStatus: suspend ? "SUSPENDED" : "ACTIVE",
            updatedAt: nowIso,
          },
          { merge: true }
        );

        const bizDocs = await findUserBusinessDocs(userId);
        for (const bd of bizDocs) {
          await bd.ref.update({
            publicBookingStatus: suspend ? "PAUSED" : "ACTIVE",
            publicBookingPauseReason: suspend ? "ADMIN_SUSPENDED" : null,
            subscription_status: suspend ? "suspended" : "active",
            subscriptionStatus: suspend ? "SUSPENDED" : "ACTIVE",
            updated_at: nowIso,
            updatedAt: nowIso,
          }).catch(() => {});
        }

        await logAdminAudit({
          admin_uid: adminUid,
          admin_email: adminEmail,
          action,
          target_record: userId,
          target_type: "user",
          outcome: "SUCCESS",
          metadata: { suspended: suspend, updatedBusinesses: bizDocs.length },
          ip_address: request.headers.get("x-forwarded-for") || "unknown",
        });

        return NextResponse.json({ success: true, suspended: suspend });
      }

      case "PAUSE_BOOKING_LINK":
      case "UNPAUSE_BOOKING_LINK": {
        const shouldPause = action === "PAUSE_BOOKING_LINK";
        const busId = data?.businessId || targetId;
        if (busId) {
          await db.collection("businesses").doc(busId).update({
            publicBookingStatus: shouldPause ? "PAUSED" : "ACTIVE",
            publicBookingPauseReason: shouldPause ? "ADMIN_PAUSED" : null,
            updated_at: nowIso,
            updatedAt: nowIso,
          });
        }
        await logAdminAudit({
          admin_uid: adminUid,
          admin_email: adminEmail,
          action,
          target_record: busId,
          target_type: "business",
          outcome: "SUCCESS",
          metadata: { publicBookingStatus: shouldPause ? "PAUSED" : "ACTIVE" },
          ip_address: request.headers.get("x-forwarded-for") || "unknown",
        });
        return NextResponse.json({ success: true, publicBookingStatus: shouldPause ? "PAUSED" : "ACTIVE" });
      }

      case "SET_USER_PLAN": {
        const userId = targetId;
        const planMode = String(data?.plan || "business"); // professional | business | lifetime_free | trial
        const isLifetime = planMode === "lifetime_free";
        const isTrial = planMode === "trial";
        const canonicalPlan = isLifetime || planMode === "business" ? "business" : "professional";
        const daysToAdd = isLifetime ? 3650 : isTrial ? 7 : 30;
        let expIso = new Date(Date.now() + daysToAdd * 86400000).toISOString();

        const bizDocs = data?.businessId
          ? [await db.collection("businesses").doc(data.businessId).get()].filter((d: any) => d.exists)
          : await findUserBusinessDocs(userId);
        const primaryBizId = bizDocs[0]?.id || data?.businessId || null;

        let isOwnerAccount = false;
        let hasVerifiedPayment = isLifetime;

        if (userId) {
          const uSnap = await db.collection("users").doc(userId).get().catch(() => null);
          const uEmail = String(uSnap?.data()?.email || "").toLowerCase().trim();
          if (uEmail === SUPER_ADMIN_EMAIL.toLowerCase()) {
            isOwnerAccount = true;
            hasVerifiedPayment = true;
          }
        }

        if (!isLifetime && !isTrial && !isOwnerAccount) {
          const latestPay = await findLatestVerifiedCommercialPayment(db, {
            businessId: primaryBizId,
            userId: userId || null,
          });
          if (latestPay?.created_at) {
            const cycleDays =
              String(latestPay.billing_period || latestPay.billing_cycle || "").toLowerCase() === "yearly"
                ? 365
                : 30;
            const payDate = new Date(latestPay.created_at);
            const payExpMs = payDate.getTime() + cycleDays * 86400 * 1000;
            if (Number.isFinite(payExpMs) && payExpMs > Date.now()) {
              const payAmt = Number(latestPay.amount || 0);
              const payPlan = normalizePlanId(latestPay.plan, payAmt);
              if (canonicalPlan === "professional" && payAmt >= 499) {
                hasVerifiedPayment = true;
                expIso = new Date(payExpMs).toISOString();
              } else if (
                canonicalPlan === "business" &&
                (payAmt >= 999 || (payPlan === "business" && payAmt >= 500))
              ) {
                hasVerifiedPayment = true;
                expIso = new Date(payExpMs).toISOString();
              }
            }
          }

          if (!hasVerifiedPayment && primaryBizId) {
            const sSnap = await db
              .collection("subscriptions")
              .where("business_id", "==", primaryBizId)
              .get()
              .catch(() => ({ docs: [] }));
            for (const sd of sSnap.docs || []) {
              const s = sd.data() || {};
              const st = String(s.subscriptionStatus || s.status || "").toUpperCase();
              const subExp = s.paid_through_date || s.paidThrough || s.expires_at;
              const subExpMs = subExp ? new Date(subExp).getTime() : NaN;
              const subPlan = normalizePlanId(s.plan || s.plan_id, s.amount, s.is_unlimited);
              const subHasProof = Boolean(
                s.payment_verification_status === "verified" ||
                  s.razorpay_payment_id ||
                  s.razorpay_subscription_id ||
                  Number(s.paid_amount || 0) >= 499
              );
              if (
                (st === "ACTIVE" || st === "AUTHENTICATED") &&
                s.is_trial !== true &&
                subHasProof &&
                (!subExp || (Number.isFinite(subExpMs) && subExpMs > Date.now())) &&
                (canonicalPlan === "professional" || subPlan === "business")
              ) {
                hasVerifiedPayment = true;
                if (subExp) expIso = new Date(subExp).toISOString();
                break;
              }
            }
          }
        }

        const unlockAccess = isLifetime || isTrial || hasVerifiedPayment;
        const isUnlimited = (isLifetime || canonicalPlan === "business") && unlockAccess;
        const maxStaff = isLifetime ? 999 : isTrial ? 1 : canonicalPlan === "business" ? 10 : 3;
        const bookingQuota = isTrial ? 10 : canonicalPlan === "business" || isLifetime ? null : 300;
        const advancedAnalyticsUnlocked = (isLifetime || canonicalPlan === "business") && unlockAccess;
        const statusUpper = isTrial ? "TRIALING" : unlockAccess ? "ACTIVE" : "PAYMENT_PENDING";
        const linkStatus = unlockAccess ? "ACTIVE" : "PAUSED";
        const pauseReason = unlockAccess
          ? null
          : canonicalPlan === "business"
          ? "UPGRADE_PAYMENT_REQUIRED"
          : "PAYMENT_VERIFICATION_REQUIRED";

        if (userId) {
          await db.collection("users").doc(userId).set(
            {
              plan: canonicalPlan,
              lifetime_free: isLifetime || isOwnerAccount,
              is_unlimited: isUnlimited,
              max_staff: maxStaff,
              booking_quota: bookingQuota,
              advanced_analytics_unlocked: advancedAnalyticsUnlocked,
              accountStatus: unlockAccess ? statusUpper : "PAYMENT_PENDING",
              subscription_status: statusUpper.toLowerCase(),
              subscriptionStatus: statusUpper,
              payment_verified: hasVerifiedPayment,
              paymentVerified: hasVerifiedPayment,
              paid_through_date: unlockAccess ? expIso : null,
              updatedAt: nowIso,
            },
            { merge: true }
          );
        }

        for (const bd of bizDocs) {
          await bd.ref.update({
            plan: canonicalPlan,
            lifetime_free: isLifetime || isOwnerAccount,
            is_unlimited: isUnlimited,
            max_staff: maxStaff,
            booking_quota: bookingQuota,
            advanced_analytics_unlocked: advancedAnalyticsUnlocked,
            is_trial: isTrial,
            trial_ends_at: isTrial ? expIso : null,
            subscription_expires_at: unlockAccess ? expIso : null,
            paid_through_date: unlockAccess ? expIso : null,
            subscription_status: statusUpper.toLowerCase(),
            subscriptionStatus: statusUpper,
            payment_verified: hasVerifiedPayment,
            paymentVerified: hasVerifiedPayment,
            sharing_link_unlocked: unlockAccess,
            sharingLinkUnlocked: unlockAccess,
            publicBookingStatus: linkStatus,
            publicBookingPauseReason: pauseReason,
            booking_quota_reached: false,
            updated_at: nowIso,
            updatedAt: nowIso,
          }).catch(() => {});

          const sSnap = await db.collection("subscriptions").where("business_id", "==", bd.id).get().catch(() => ({ docs: [] }));
          for (const sd of sSnap.docs || []) {
            await sd.ref.update({
              plan: canonicalPlan,
              plan_id: canonicalPlan,
              lifetime_free: isLifetime || isOwnerAccount,
              is_unlimited: isUnlimited,
              is_trial: isTrial,
              status: statusUpper.toLowerCase(),
              subscriptionStatus: statusUpper,
              expires_at: unlockAccess ? expIso : null,
              paid_through_date: unlockAccess ? expIso : null,
              paidThrough: unlockAccess ? expIso : null,
              nextRenewalAt: unlockAccess ? expIso : null,
              updated_at: nowIso,
            }).catch(() => {});
          }
        }

        await logAdminAudit({
          admin_uid: adminUid,
          admin_email: adminEmail,
          action: "SET_USER_PLAN",
          target_record: userId || data?.businessId,
          target_type: "user",
          outcome: "SUCCESS",
          metadata: {
            planMode,
            canonicalPlan,
            isLifetime,
            isTrial,
            hasVerifiedPayment,
            linkStatus,
            maxStaff,
            bookingQuota,
            advancedAnalyticsUnlocked,
            expIso,
          },
          ip_address: request.headers.get("x-forwarded-for") || "unknown",
        });

        return NextResponse.json({
          success: true,
          plan: canonicalPlan,
          paymentVerified: hasVerifiedPayment,
          paused: !unlockAccess,
          expiresAt: unlockAccess ? expIso : null,
          unlockedFeatures: {
            maxStaff,
            bookingQuota: bookingQuota ?? "UNLIMITED",
            advancedAnalytics: advancedAnalyticsUnlocked,
            publicBookingStatus: linkStatus,
          },
          message: unlockAccess
            ? `Verified ${canonicalPlan} plan active — booking link unlocked (${maxStaff === 999 ? "Unlimited" : maxStaff} staff).`
            : `No verified payment found for ${canonicalPlan} plan — booking link paused and plan features locked until payment is verified.`,
        });
      }

      case "EXTEND_USER_DAYS": {
        const userId = targetId;
        const days = Number(data?.days) || 30;
        const expIso = new Date(Date.now() + days * 86400000).toISOString();

        if (userId) {
          await db.collection("users").doc(userId).set(
            {
              accountStatus: "ACTIVE",
              subscription_status: "active",
              subscriptionStatus: "ACTIVE",
              paid_through_date: expIso,
              updatedAt: nowIso,
            },
            { merge: true }
          );
        }

        const bizDocs = data?.businessId
          ? [await db.collection("businesses").doc(data.businessId).get()].filter((d: any) => d.exists)
          : await findUserBusinessDocs(userId);

        for (const bd of bizDocs) {
          const bData = bd.data() || {};
          const curExp = bData.subscription_expires_at ? new Date(bData.subscription_expires_at) : new Date();
          const base = curExp > new Date() ? curExp : new Date();
          const nextIso = new Date(base.getTime() + days * 86400000).toISOString();

          await bd.ref.update({
            subscription_expires_at: nextIso,
            paid_through_date: nextIso,
            subscription_status: "active",
            subscriptionStatus: "ACTIVE",
            publicBookingStatus: "ACTIVE",
            publicBookingPauseReason: null,
            updated_at: nowIso,
            updatedAt: nowIso,
          }).catch(() => {});

          const sSnap = await db.collection("subscriptions").where("business_id", "==", bd.id).get().catch(() => ({ docs: [] }));
          for (const sd of sSnap.docs || []) {
            await sd.ref.update({
              expires_at: nextIso,
              paid_through_date: nextIso,
              paidThrough: nextIso,
              nextRenewalAt: nextIso,
              status: "active",
              subscriptionStatus: "ACTIVE",
              updated_at: nowIso,
            }).catch(() => {});
          }
        }

        await logAdminAudit({
          admin_uid: adminUid,
          admin_email: adminEmail,
          action: "EXTEND_USER_DAYS",
          target_record: userId || data?.businessId,
          target_type: "user",
          outcome: "SUCCESS",
          metadata: { days },
          ip_address: request.headers.get("x-forwarded-for") || "unknown",
        });

        return NextResponse.json({ success: true, daysAdded: days });
      }

      case "UNLOCK_PLAN":
      case "CHANGE_PLAN": {
        const busId = targetId || data?.businessId;
        const newPlan = data?.plan || "business";
        const isUnlimited = newPlan === "business" || data?.isUnlimited !== false;

        const businessRef = db.collection("businesses").doc(busId);
        const docSnap = await businessRef.get();
        if (!docSnap.exists) {
          return NextResponse.json({ error: "Business not found." }, { status: 404 });
        }

        await businessRef.update({
          plan: newPlan,
          is_unlimited: isUnlimited,
          booking_quota_reached: false,
          subscription_status: "active",
          subscriptionStatus: "ACTIVE",
          publicBookingStatus: "ACTIVE",
          publicBookingPauseReason: null,
          updated_at: nowIso,
        });

        await logAdminAudit({
          admin_uid: adminUid,
          admin_email: adminEmail,
          action: "UNLOCK_OR_CHANGE_PLAN",
          target_record: busId,
          target_type: "business",
          outcome: "SUCCESS",
          metadata: { new_plan: newPlan, is_unlimited: isUnlimited },
          ip_address: request.headers.get("x-forwarded-for") || "unknown",
        });

        return NextResponse.json({ success: true, plan: newPlan, isUnlimited });
      }

      case "SET_BUSINESS_VERIFICATION": {
        const busId = targetId || data?.businessId;
        const rawVer = String(data?.verificationStatus || body.verificationStatus || "pending").toLowerCase();
        if (!["pending", "approved", "rejected", "suspended"].includes(rawVer)) {
          return NextResponse.json({ error: "Invalid verification status." }, { status: 400 });
        }
        const businessRef = db.collection("businesses").doc(busId);
        const docSnap = await businessRef.get();
        if (!docSnap.exists) {
          return NextResponse.json({ error: "Business not found." }, { status: 404 });
        }

        const updates: Record<string, any> = {
          verification_status: rawVer,
          verified_at: rawVer === "approved" ? nowIso : null,
          verified_by: rawVer === "approved" ? adminUid : null,
          updated_at: nowIso,
          updatedAt: nowIso,
        };
        if (rawVer === "approved") {
          updates.public_profile_status = "approved";
        } else if (rawVer === "suspended" || rawVer === "rejected") {
          updates.public_profile_status = rawVer;
        }
        await businessRef.update(updates);

        await logAdminAudit({
          admin_uid: adminUid,
          admin_email: adminEmail,
          action: "SET_BUSINESS_VERIFICATION",
          target_record: busId,
          target_type: "business",
          outcome: "SUCCESS",
          metadata: { verification_status: rawVer },
          ip_address: request.headers.get("x-forwarded-for") || "unknown",
        });

        return NextResponse.json({ success: true, verification_status: rawVer });
      }

      case "SET_PUBLIC_PROFILE_STATUS": {
        const busId = targetId || data?.businessId;
        const rawPub = String(data?.publicProfileStatus || body.publicProfileStatus || "approved").toLowerCase();
        if (!["pending", "approved", "rejected", "suspended"].includes(rawPub)) {
          return NextResponse.json({ error: "Invalid public profile status." }, { status: 400 });
        }
        const businessRef = db.collection("businesses").doc(busId);
        const docSnap = await businessRef.get();
        if (!docSnap.exists) {
          return NextResponse.json({ error: "Business not found." }, { status: 404 });
        }

        const discoveryEnabled =
          typeof data?.discoveryEnabled === "boolean"
            ? data.discoveryEnabled
            : rawPub === "approved"
            ? true
            : docSnap.data()?.discovery_enabled === true;

        await businessRef.update({
          public_profile_status: rawPub,
          discovery_enabled: discoveryEnabled,
          updated_at: nowIso,
          updatedAt: nowIso,
        });

        await logAdminAudit({
          admin_uid: adminUid,
          admin_email: adminEmail,
          action: "SET_PUBLIC_PROFILE_STATUS",
          target_record: busId,
          target_type: "business",
          outcome: "SUCCESS",
          metadata: { public_profile_status: rawPub, discovery_enabled: discoveryEnabled },
          ip_address: request.headers.get("x-forwarded-for") || "unknown",
        });

        return NextResponse.json({ success: true, public_profile_status: rawPub, discovery_enabled: discoveryEnabled });
      }

      case "REVIEW_STORE_SUGGESTION": {
        const sugId = targetId || data?.suggestionId;
        const nextStatus = String(data?.status || body.status || "pending_review").toLowerCase();
        if (!["pending_review", "approved_for_outreach", "rejected", "duplicate"].includes(nextStatus)) {
          return NextResponse.json({ error: "Invalid suggestion review status." }, { status: 400 });
        }
        const sugRef = db.collection("store_suggestions").doc(sugId);
        const sugSnap = await sugRef.get();
        if (!sugSnap.exists) {
          return NextResponse.json({ error: "Store suggestion not found." }, { status: 404 });
        }

        await sugRef.update({
          status: nextStatus,
          admin_notes: data?.adminNotes ? String(data.adminNotes).slice(0, 300) : null,
          reviewed_by: adminEmail,
          reviewed_at: nowIso,
          updated_at: nowIso,
        });

        await logAdminAudit({
          admin_uid: adminUid,
          admin_email: adminEmail,
          action: "REVIEW_STORE_SUGGESTION",
          target_record: sugId,
          target_type: "system",
          outcome: "SUCCESS",
          metadata: { type: "store_suggestion", status: nextStatus },
          ip_address: request.headers.get("x-forwarded-for") || "unknown",
        });

        return NextResponse.json({ success: true, status: nextStatus });
      }

      default:
        return NextResponse.json({ error: "Unknown administrative action." }, { status: 400 });
    }
  } catch (err: any) {
    console.error("Admin action failed:", err);
    return NextResponse.json({ error: err.message || "Action failed." }, { status: 500 });
  }
}
