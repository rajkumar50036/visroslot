import { NextRequest, NextResponse } from "next/server";
import { verifySuperAdminSession } from "@/lib/auth/superAdmin";
import { getFirebaseAdmin } from "@/lib/firebase/admin";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const authCheck = await verifySuperAdminSession(req);
  if (!authCheck.isAuthorized) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "Super Admin authorization required." },
      { status: 401 }
    );
  }

  const { db } = getFirebaseAdmin();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const snap = await db.collection("contact_messages").get();
    const allMessages = (snap.docs || [])
      .map((d: any) => ({ id: d.id, ...d.data() }))
      .sort((a: any, b: any) => String(b.created_at || "").localeCompare(String(a.created_at || "")));

    let newCount = 0;
    let unreadCount = 0;
    let readCount = 0;
    let resolvedCount = 0;

    for (const msg of allMessages) {
      const st = String(msg.status || "NEW").toUpperCase();
      const readSt = String(msg.read_status || "UNREAD").toUpperCase();
      if (st === "NEW") newCount++;
      if (readSt === "UNREAD") unreadCount++;
      else readCount++;
      if (st === "RESOLVED") resolvedCount++;
    }

    const { searchParams } = new URL(req.url);
    const filter = (searchParams.get("filter") || "all").toLowerCase();
    const search = (searchParams.get("search") || "").toLowerCase().trim();

    let filtered = allMessages;
    if (filter === "new") {
      filtered = filtered.filter((m: any) => String(m.status || "NEW").toUpperCase() === "NEW");
    } else if (filter === "unread") {
      filtered = filtered.filter((m: any) => String(m.read_status || "UNREAD").toUpperCase() === "UNREAD");
    } else if (filter === "read") {
      filtered = filtered.filter((m: any) => String(m.read_status || "UNREAD").toUpperCase() === "READ");
    } else if (filter === "resolved") {
      filtered = filtered.filter((m: any) => String(m.status || "").toUpperCase() === "RESOLVED");
    }

    if (search) {
      const searchDigits = search.replace(/\D/g, "");
      filtered = filtered.filter((m: any) => {
        const nameMatch = String(m.customer_name || "").toLowerCase().includes(search);
        const phoneMatch = String(m.phone || "").toLowerCase().includes(search);
        const digitsMatch =
          searchDigits.length >= 3 && String(m.phone_digits || "").includes(searchDigits);
        return nameMatch || phoneMatch || digitsMatch;
      });
    }

    return NextResponse.json({
      success: true,
      counts: {
        total: allMessages.length,
        newCount,
        unreadCount,
        readCount,
        resolvedCount,
      },
      messages: filtered,
    });
  } catch (err: any) {
    console.error("[Admin Messages GET Error]:", err);
    return NextResponse.json({ error: "Failed to load contact messages." }, { status: 500 });
  }
}
