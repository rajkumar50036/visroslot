import { NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase/admin";
import { verifyPostTrialDeductionAndEnforcePause } from "@/lib/subscription/autopayLifecycle";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import {
  countOverlappingActiveAppointments,
  DEFAULT_MAX_CUSTOMERS_PER_SLOT,
  format12Hour,
  formatSpotsRemainingLabel,
  isSlotExpired,
  minutesToTime,
  normalizeDateString,
  resolveBusinessTimezone,
  resolveMaxCustomersPerSlot,
  timeToMinutes,
} from "@/lib/booking/slotCapacity";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const rl = await checkDistributedRateLimit({
    prefix: "book_slots_read",
    req: request,
    limit: 60,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "RATE_LIMITED", message: "Too many slot availability requests. Please slow down." },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(request.url);
  const businessId = searchParams.get("businessId");
  const serviceId = searchParams.get("serviceId");
  const dateStr = searchParams.get("date"); // YYYY-MM-DD or DD-MM-YYYY
  const staffId = searchParams.get("staffId");
  const requestedDuration = searchParams.get("serviceDuration");
  const excludeAppointmentId = searchParams.get("excludeAppointmentId");

  if (!businessId || !dateStr) {
    return NextResponse.json(
      { error: "Missing required query parameters: businessId, date" },
      { status: 400 }
    );
  }

  const normalizedDate = normalizeDateString(dateStr);
  const [year, month, day] = normalizedDate.split("-").map(Number);
  const targetDate = new Date(Date.UTC(year, month - 1, day));
  const dayOfWeek = targetDate.getUTCDay(); // 0 = Sunday, 1 = Monday...

  const { db, isConfigured } = getFirebaseAdmin();
  if (!db || !isConfigured) {
    return NextResponse.json(
      { error: "DB_UNAVAILABLE", message: "Real-time slot service is currently unavailable." },
      { status: 503 }
    );
  }

  const targetBusinessId = businessId;

  try {
    const dateMatches = Array.from(new Set([normalizedDate, dateStr]));

    // Parallel fetch: Business, Service, Holidays, Hours, Breaks, Staff, and Appointments all in ONE concurrent round-trip!
    const [busDoc, srvDoc, holidaySnap, hoursSnap, breaksSnap, staffSnap, apptsSnap] = await Promise.all([
      db.collection("businesses").doc(targetBusinessId).get(),
      serviceId ? db.collection("services").doc(serviceId).get() : Promise.resolve(null as any),
      db
        .collection("business_holidays")
        .where("business_id", "==", targetBusinessId)
        .where("holiday_date", "in", [normalizedDate, dateStr])
        .limit(1)
        .get()
        .catch(() => ({ empty: true, docs: [] } as any)),
      db
        .collection("business_hours")
        .where("business_id", "==", targetBusinessId)
        .where("day_of_week", "==", dayOfWeek)
        .limit(1)
        .get()
        .catch(() => ({ empty: true, docs: [] } as any)),
      db
        .collection("business_breaks")
        .where("business_id", "==", targetBusinessId)
        .where("day_of_week", "==", dayOfWeek)
        .get()
        .catch(() => ({ docs: [] } as any)),
      db
        .collection("staff")
        .where("business_id", "==", targetBusinessId)
        .where("is_active", "!=", false)
        .get()
        .catch(() => ({ docs: [] } as any)),
      db
        .collection("appointments")
        .where("business_id", "==", targetBusinessId)
        .where("appointment_date", "in", dateMatches)
        .where("status", "in", ["CONFIRMED", "PENDING"])
        .get()
        .catch(() => ({ docs: [] } as any)),
    ]);

    if (!busDoc || !busDoc.exists) {
      return NextResponse.json({ error: "Business not found or inactive" }, { status: 404 });
    }
    const business = busDoc.data()!;
    if (business.is_active === false) {
      return NextResponse.json({ error: "Business is inactive" }, { status: 404 });
    }
    const enforcement = await verifyPostTrialDeductionAndEnforcePause({
      db,
      businessId: targetBusinessId,
      syncWithRazorpay: true,
    });
    if (enforcement.paused) {
      return NextResponse.json(
        {
          error: "BOOKINGS_PAUSED",
          message: "Bookings are currently paused for this business.",
          reason: enforcement.pauseReason || "RENEWAL_PENDING",
        },
        { status: 403 }
      );
    }

    let duration = 30;
    if (srvDoc && srvDoc.exists) {
      const service = srvDoc.data()!;
      if (service.is_active === false) {
        return NextResponse.json({ error: "Service is inactive" }, { status: 404 });
      }
      duration = service.duration_minutes || service.duration || 30;
    } else if (requestedDuration) {
      duration = parseInt(requestedDuration, 10) || 30;
    }

    const interval = business.slot_interval_minutes || 30;
    const maxCustomersPerSlot = resolveMaxCustomersPerSlot(business);
    const timeZone = resolveBusinessTimezone(business);
    const minAdvanceMinutes = Math.max(0, Number(business.min_advance_minutes ?? 0) || 0);
    const bufferMinutes = Math.max(0, Number(business.buffer_minutes ?? 0) || 0);

    // 3. Check for Holiday
    if (!holidaySnap.empty) {
      return NextResponse.json(
        {
          available: false,
          reason: `Business is closed for holiday: ${holidaySnap.docs[0].data().reason || "Public Holiday"}`,
          slots: [],
          maxCustomersPerSlot,
        },
        { headers: { "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate" } }
      );
    }

    // 4. Fetch Operating Hours for dayOfWeek (fallback to 09:00 - 19:00 if not configured)
    let openTimeStr = "09:00:00";
    let closeTimeStr = "19:00:00";

    if (!hoursSnap.empty) {
      const operatingHours = hoursSnap.docs[0].data();
      if (operatingHours.is_open === false) {
        return NextResponse.json(
          {
            available: false,
            reason: "Business is closed on this day of the week.",
            slots: [],
            maxCustomersPerSlot,
          },
          { headers: { "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate" } }
        );
      }
      openTimeStr = operatingHours.open_time || "09:00:00";
      closeTimeStr = operatingHours.close_time || "19:00:00";
    }

    const openMin = timeToMinutes(openTimeStr);
    const closeMin = timeToMinutes(closeTimeStr);

    const breakRanges = breaksSnap.docs.map((d: any) => {
      const data = d.data();
      return {
        start: timeToMinutes(data.start_time),
        end: timeToMinutes(data.end_time),
      };
    });

    const activeStaffList = staffSnap.docs.map((d: any) => ({
      id: d.id,
      name: d.data().name || "Specialist",
      role: d.data().role_title || d.data().role || "Staff Member",
    }));

    const isSpecificStaff = Boolean(staffId && staffId !== "any" && staffId !== "all");
    if (isSpecificStaff) {
      const selectedStaffDoc = staffSnap.docs.find((d: any) => d.id === staffId)?.data();
      if (selectedStaffDoc) {
        if (
          Array.isArray(selectedStaffDoc.service_ids) &&
          selectedStaffDoc.service_ids.length > 0 &&
          !selectedStaffDoc.service_ids.includes(serviceId)
        ) {
          return NextResponse.json(
            { available: false, reason: "Selected specialist does not perform this service.", slots: [], maxCustomersPerSlot },
            { headers: { "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate" } }
          );
        }
        if (Array.isArray(selectedStaffDoc.leave_dates) && selectedStaffDoc.leave_dates.includes(normalizedDate)) {
          return NextResponse.json(
            { available: false, reason: "Selected specialist is on leave on this date.", slots: [], maxCustomersPerSlot },
            { headers: { "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate" } }
          );
        }
        const staffDay = selectedStaffDoc.weekly_hours?.[String(dayOfWeek)];
        if (staffDay) {
          if (staffDay.is_open === false) {
            return NextResponse.json(
              { available: false, reason: "Selected specialist is off on this day.", slots: [], maxCustomersPerSlot },
              { headers: { "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate" } }
            );
          }
          if (staffDay.open_time) openTimeStr = staffDay.open_time;
          if (staffDay.close_time) closeTimeStr = staffDay.close_time;
        }
        if (Array.isArray(selectedStaffDoc.breaks)) {
          for (const sb of selectedStaffDoc.breaks) {
            if (sb?.start_time && sb?.end_time) {
              breakRanges.push({
                start: timeToMinutes(sb.start_time),
                end: timeToMinutes(sb.end_time),
              });
            }
          }
        }
        const partialBlocks = [
          ...(Array.isArray(selectedStaffDoc.partial_leaves) ? selectedStaffDoc.partial_leaves : []),
          ...(Array.isArray(selectedStaffDoc.unavailable_periods) ? selectedStaffDoc.unavailable_periods : []),
        ];
        for (const pb of partialBlocks) {
          if (pb?.is_active !== false && pb?.date === normalizedDate && pb?.start_time && pb?.end_time) {
            breakRanges.push({
              start: timeToMinutes(pb.start_time),
              end: timeToMinutes(pb.end_time),
            });
          }
        }
      }
    }
    const activeAppts = apptsSnap.docs
      .map((d: any) => ({ id: d.id, ...d.data() }))
      .filter((a: any) => !excludeAppointmentId || a.id !== excludeAppointmentId)
      .filter((a: any) => !isSpecificStaff || !a.staff_id || a.staff_id === staffId);

    // 7. Enforce live current time in Asia/Kolkata + advance booking notice
    const minAdvanceHours = Number(business?.min_advance_hours ?? 0);
    const expiryInfo = isSlotExpired({
      appointmentDate: normalizedDate,
      slotStartMin: 0,
      timeZone,
      minAdvanceHours,
    });
    if (expiryInfo.isPastDate) {
      return NextResponse.json(
        { slots: [], businessHours: null, reason: "PAST_DATE", maxCustomersPerSlot },
        { headers: { "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate" } }
      );
    }

    const maxAdvanceDays = Number(business?.max_advance_days ?? 60);
    const targetDateObj = new Date(`${normalizedDate}T00:00:00+05:30`);
    const todayDateObj = new Date(`${expiryInfo.todayStr}T00:00:00+05:30`);
    const diffDaysFromToday = Math.round((targetDateObj.getTime() - todayDateObj.getTime()) / 86400000);
    if (maxAdvanceDays > 0 && diffDaysFromToday > maxAdvanceDays) {
      return NextResponse.json(
        {
          slots: [],
          businessHours: { openTime: openTimeStr, closeTime: closeTimeStr },
          reason: "BEYOND_ADVANCE_LIMIT",
          maxCustomersPerSlot,
        },
        { headers: { "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate" } }
      );
    }

    // 8. Generate Candidate Slots (hide expired and hide locked/full >= maxCustomersPerSlot)
    const availableSlots = [];
    for (let cur = openMin; cur + duration <= closeMin; cur += interval) {
      const slotStart = cur;
      const slotEnd = cur + duration;

      // Hide past / expired time slots relative to current real-world Asia/Kolkata time
      if (expiryInfo.isToday && slotStart <= expiryInfo.earliestAllowedMin) {
        continue;
      }

      // Check break collisions
      const inBreak = breakRanges.some((b: any) => slotStart < b.end && slotEnd > b.start);
      if (inBreak) continue;

      // Enforce per-slot customer capacity limit (default 2, customizable per business) + bufferMinutes
      const { bookedCount } = countOverlappingActiveAppointments(
        activeAppts,
        slotStart,
        slotEnd,
        bufferMinutes
      );
      const remainingSpots = Math.max(0, maxCustomersPerSlot - bookedCount);

      // Automatically lock & remove fully booked slots from customer booking screen
      if (remainingSpots <= 0) {
        continue;
      }

      availableSlots.push({
        startTime: minutesToTime(slotStart),
        endTime: minutesToTime(slotEnd),
        formattedTime: format12Hour(slotStart),
        available: true,
        bookedCount,
        maxCapacity: maxCustomersPerSlot,
        remainingSpots,
        statusLabel: formatSpotsRemainingLabel(remainingSpots, maxCustomersPerSlot),
      });
    }

    return NextResponse.json(
      {
        available: true,
        businessId,
        date: dateStr,
        timezone: timeZone,
        serviceDuration: duration,
        maxCustomersPerSlot,
        slots: availableSlots,
        staff: activeStaffList,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
          Pragma: "no-cache",
        },
      }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to calculate available slots" },
      { status: 500 }
    );
  }
}
