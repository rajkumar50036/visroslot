import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { resolveAuthenticatedUser } from "@/lib/auth/serverAuth";
import { OWNER_EMAIL } from "@/lib/auth/userBusiness";
import { getDocumentRest, fetchCollectionRest } from "@/lib/firebase/firestoreRest";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { db } = getFirebaseAdmin();
    const authUser = await resolveAuthenticatedUser(req, db);

    if (!authUser) {
      return NextResponse.json(
        {
          authenticated: false,
          nextRoute: "/login",
        },
        { status: 401 }
      );
    }

    const uid = authUser.uid;
    let userData: any = authUser.userData;

    if (!userData) {
      if (db) {
        try {
          const userDoc = await db.collection("users").doc(uid).get();
          userData = userDoc.exists ? userDoc.data() : null;
        } catch {
          userData = await getDocumentRest("users", uid);
        }
      } else {
        userData = await getDocumentRest("users", uid);
      }
    }
    const userEmail = (userData?.email || authUser.email || "").toLowerCase().trim();

    const isPlatformOwner =
      userEmail === OWNER_EMAIL ||
      (userData?.role === "OWNER" && userData?.lifetime_free === true);

    if (isPlatformOwner) {
      return NextResponse.json({
        authenticated: true,
        uid,
        email: userEmail,
        isFounder: true,
        nextStep: "dashboard",
        nextRoute: "/app/overview",
        stepNumber: 8,
        hasSubscription: true,
        isSubscriptionActive: true,
      });
    }

    // Check business record
    let business: any = null;
    if (db) {
      try {
        let busSnap = await db.collection("businesses").where("owner_id", "==", uid).limit(1).get();
        if (busSnap.empty && userEmail) {
          busSnap = await db.collection("businesses").where("owner_email", "==", userEmail).limit(1).get();
        }
        business = !busSnap.empty ? { id: busSnap.docs[0].id, ...busSnap.docs[0].data() } : null;
      } catch (bErr) {
        console.warn("Admin bus fetch warning:", bErr);
      }
    }

    if (!business) {
      const allBiz = await fetchCollectionRest("businesses");
      business = allBiz.find(
        (b: any) =>
          b.owner_id === uid ||
          b.ownerUid === uid ||
          (userEmail && (b.owner_email || "").toLowerCase() === userEmail)
      );
    }

    // Check plan selection & subscription across all candidate subscription rows
    const rawUserSubStatus = String(
      userData?.subscription_status || userData?.subscriptionStatus || ""
    ).toLowerCase();
    const hasVerifiedUserSub = Boolean(
      userData?.lifetime_free === true ||
      userData?.payment_verified === true ||
      userData?.paymentVerified === true ||
      ["active", "trialing", "authenticated"].includes(rawUserSubStatus)
    );

    const candidateSubs: any[] = [];
    if (db) {
      try {
        if (business) {
          const subSnap = await db.collection("subscriptions").where("business_id", "==", business.id).get();
          subSnap.docs.forEach((d: any) => candidateSubs.push(d.data()));
        }
        const userSubSnap = await db.collection("subscriptions").where("user_id", "==", uid).get();
        userSubSnap.docs.forEach((d: any) => candidateSubs.push(d.data()));
        const uidSubSnap = await db.collection("subscriptions").where("uid", "==", uid).get();
        uidSubSnap.docs.forEach((d: any) => candidateSubs.push(d.data()));
      } catch (sErr) {
        console.warn("Admin sub fetch warning:", sErr);
      }
    }

    const isSubRecordActive = (sd: any) => {
      if (!sd) return false;
      const st = String(sd.status || sd.subscriptionStatus || "").toLowerCase();
      if (!["active", "trialing", "authenticated"].includes(st)) return false;
      const exp = sd.expires_at || sd.paidThrough || sd.accessEndsAt;
      if (exp && new Date(exp) < new Date()) return false;
      return true;
    };

    const subData: any = candidateSubs.find(isSubRecordActive) || null;
    const isSubActive = hasVerifiedUserSub || Boolean(subData);

    // Fallback: lookup business by linked ID on user or active subscription if needed
    if (!business && db) {
      const linkedBizId =
        userData?.businessId ||
        userData?.business_id ||
        subData?.business_id ||
        subData?.businessId;
      if (linkedBizId && !String(linkedBizId).startsWith("pending_")) {
        try {
          const bDoc = await db.collection("businesses").doc(String(linkedBizId)).get();
          if (bDoc.exists) {
            business = { id: bDoc.id, ...bDoc.data() };
          }
        } catch {}
      }
    }

    // Step 2: Plan Selection
    if (!isSubActive) {
      return NextResponse.json({
        authenticated: true,
        uid,
        email: userEmail,
        plan: userData?.plan || "professional",
        billingCycle: userData?.billing_cycle || "monthly",
        hasBusiness: Boolean(business?.id),
        hasSubscription: false,
        isSubscriptionActive: false,
        nextStep: "plan",
        nextRoute: "/onboarding?step=plan",
        stepNumber: 2,
      });
    }

    // Step 3: Business Profile
    if (!business || !business.slug) {
      return NextResponse.json({
        authenticated: true,
        uid,
        email: userEmail,
        plan: userData?.plan || subData?.plan || "professional",
        billingCycle: userData?.billing_cycle || "monthly",
        hasBusiness: Boolean(business?.id),
        hasSubscription: true,
        isSubscriptionActive: true,
        nextStep: "profile",
        nextRoute: "/app/overview",
        stepNumber: 3,
      });
    }

    // Check services, staff, and hours
    let hasServices = false;
    let hasStaff = false;
    let hasHours = false;

    if (db) {
      try {
        const [servicesSnap, staffSnap, hoursSnap] = await Promise.all([
          db.collection("services").where("business_id", "==", business.id).limit(1).get(),
          db.collection("staff").where("business_id", "==", business.id).limit(1).get(),
          db.collection("business_hours").where("business_id", "==", business.id).limit(1).get(),
        ]);
        hasServices = !servicesSnap.empty;
        hasStaff = !staffSnap.empty;
        hasHours = !hoursSnap.empty;
      } catch (checkErr) {
        console.warn("Admin check warning in resume:", checkErr);
      }
    } else {
      const [allServices, allStaff, allHours] = await Promise.all([
        fetchCollectionRest("services"),
        fetchCollectionRest("staff"),
        fetchCollectionRest("business_hours"),
      ]);
      hasServices = allServices.some((s: any) => s.business_id === business.id);
      hasStaff = allStaff.some((st: any) => st.business_id === business.id);
      hasHours = allHours.some((h: any) => h.business_id === business.id);
    }

    // Step 4: Services
    if (!hasServices) {
      return NextResponse.json({
        authenticated: true,
        uid,
        email: userEmail,
        plan: business.plan || userData?.plan || "professional",
        billingCycle: userData?.billing_cycle || "monthly",
        hasSubscription: true,
        isSubscriptionActive: isSubActive,
        hasBusiness: true,
        businessId: business.id,
        businessSlug: business.slug,
        businessName: business.name,
        nextStep: "services",
        nextRoute: "/onboarding?step=services",
        stepNumber: 4,
      });
    }

    // Step 5: Staff
    if (!hasStaff) {
      return NextResponse.json({
        authenticated: true,
        uid,
        email: userEmail,
        plan: business.plan || userData?.plan || "professional",
        billingCycle: userData?.billing_cycle || "monthly",
        hasSubscription: true,
        isSubscriptionActive: isSubActive,
        hasBusiness: true,
        businessId: business.id,
        businessSlug: business.slug,
        businessName: business.name,
        hasServices: true,
        nextStep: "staff",
        nextRoute: "/onboarding?step=staff",
        stepNumber: 5,
      });
    }

    // Step 6: Working Hours
    if (!hasHours) {
      return NextResponse.json({
        authenticated: true,
        uid,
        email: userEmail,
        plan: business.plan || userData?.plan || "professional",
        billingCycle: userData?.billing_cycle || "monthly",
        hasSubscription: true,
        isSubscriptionActive: isSubActive,
        hasBusiness: true,
        businessId: business.id,
        businessSlug: business.slug,
        businessName: business.name,
        hasServices: true,
        hasStaff: true,
        nextStep: "hours",
        nextRoute: "/onboarding?step=hours",
        stepNumber: 6,
      });
    }

    // If marked onboarding complete
    if (business.onboarding_complete || userData?.onboarding_complete) {
      return NextResponse.json({
        authenticated: true,
        uid,
        email: userEmail,
        plan: business.plan || userData?.plan || "professional",
        hasSubscription: true,
        isSubscriptionActive: isSubActive,
        hasBusiness: true,
        businessId: business.id,
        businessSlug: business.slug,
        businessName: business.name,
        hasServices: true,
        hasStaff: true,
        nextStep: "dashboard",
        nextRoute: "/app/overview",
        stepNumber: 8,
      });
    }

    // Step 8: Review & Finish
    return NextResponse.json({
      authenticated: true,
      uid,
      email: userEmail,
      plan: business.plan || userData?.plan || "professional",
      billingCycle: userData?.billing_cycle || "monthly",
      hasSubscription: true,
      isSubscriptionActive: isSubActive,
      hasBusiness: true,
      businessId: business.id,
      businessSlug: business.slug,
      businessName: business.name,
      hasServices: true,
      hasStaff: true,
      nextStep: "review",
      nextRoute: "/onboarding?step=review",
      stepNumber: 8,
    });
  } catch (err: any) {
    console.error("Error in onboarding resume endpoint:", err);
    return NextResponse.json({ error: "Failed to resolve resume state", details: err.message }, { status: 500 });
  }
}
