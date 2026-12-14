import {
  countOverlappingActiveAppointments,
  format12Hour,
  formatSpotsRemainingLabel,
  getZonedNowParts,
  isSlotExpired,
  minutesToTime,
  normalizeDateString,
  resolveBusinessTimezone,
  resolveMaxCustomersPerSlot,
  timeToMinutes,
} from "@/lib/booking/slotCapacity";
import { DiscoveryConfirmedSlot } from "@/types/database";

export interface ComputedSlot {
  startTime: string;
  endTime: string;
  formattedTime: string;
  available: boolean;
  bookedCount: number;
  maxCapacity: number;
  remainingSpots: number;
  statusLabel: string;
}

export function generateAvailableSlotsForDate(params: {
  business: Record<string, any>;
  appointmentDate: string;
  durationMinutes: number;
  isHoliday: boolean;
  operatingHours?: { is_open?: boolean; open_time?: string; close_time?: string } | null;
  breaks: Array<{ start_time: string; end_time: string }>;
  activeAppointments: Array<{ start_time: string; end_time: string; staff_id?: string | null; id?: string }>;
}): ComputedSlot[] {
  const { business, appointmentDate, durationMinutes, isHoliday, operatingHours, breaks, activeAppointments } = params;
  if (isHoliday) return [];
  if (operatingHours && operatingHours.is_open === false) return [];

  const normalizedDate = normalizeDateString(appointmentDate);
  const timeZone = resolveBusinessTimezone(business);
  const maxCustomersPerSlot = resolveMaxCustomersPerSlot(business);
  const interval = Math.max(5, Number(business.slot_interval_minutes || 30));
  const duration = Math.max(5, Number(durationMinutes || 30));
  const minAdvanceHours = Number(business.min_advance_hours ?? 0);
  const maxAdvanceDays = Number(business.max_advance_days ?? 60);

  const expiryInfo = isSlotExpired({
    appointmentDate: normalizedDate,
    slotStartMin: 0,
    timeZone,
    minAdvanceHours,
  });
  if (expiryInfo.isPastDate) return [];

  const targetDateObj = new Date(`${normalizedDate}T00:00:00Z`);
  const todayDateObj = new Date(`${expiryInfo.todayStr}T00:00:00Z`);
  const diffDays = Math.round((targetDateObj.getTime() - todayDateObj.getTime()) / 86400000);
  if (maxAdvanceDays > 0 && diffDays > maxAdvanceDays) return [];

  const openMin = timeToMinutes(operatingHours?.open_time || "09:00:00");
  const closeMin = timeToMinutes(operatingHours?.close_time || "19:00:00");
  const breakRanges = breaks.map((b) => ({
    start: timeToMinutes(b.start_time),
    end: timeToMinutes(b.end_time),
  }));

  const slots: ComputedSlot[] = [];
  for (let cur = openMin; cur + duration <= closeMin; cur += interval) {
    const slotStart = cur;
    const slotEnd = cur + duration;

    if (expiryInfo.isToday && slotStart <= expiryInfo.earliestAllowedMin) {
      continue;
    }

    if (breakRanges.some((b) => slotStart < b.end && slotEnd > b.start)) {
      continue;
    }

    const { bookedCount } = countOverlappingActiveAppointments(activeAppointments, slotStart, slotEnd, 0);
    const remainingSpots = Math.max(0, maxCustomersPerSlot - bookedCount);
    if (remainingSpots <= 0) {
      continue;
    }

    slots.push({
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

  return slots;
}

function addDaysToDateStr(dateStr: string, offsetDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export interface BusinessDiscoveryAvailabilityResult {
  nextAvailableSlot: DiscoveryConfirmedSlot | null;
  isOpenNow: boolean | null;
  hoursLabel: string | null;
}

export async function findNextConfirmedSlotAndStatusForBusiness(
  db: any,
  business: Record<string, any>,
  durationMinutes = 30,
  daysToCheck = 3
): Promise<BusinessDiscoveryAvailabilityResult> {
  if (!db || !business?.id) {
    return { nextAvailableSlot: null, isOpenNow: null, hoursLabel: null };
  }
  if (business.is_active === false || String(business.publicBookingStatus || "").toUpperCase() === "PAUSED") {
    return { nextAvailableSlot: null, isOpenNow: false, hoursLabel: "Paused" };
  }

  const timeZone = resolveBusinessTimezone(business);
  const { dateStr: todayStr, minutesFromMidnight } = getZonedNowParts(timeZone);
  const targetDates = Array.from({ length: daysToCheck }, (_, idx) => addDaysToDateStr(todayStr, idx));

  const [hoursSnap, breaksSnap, holidaysSnap, apptsSnap] = await Promise.all([
    db.collection("business_hours").where("business_id", "==", business.id).get().catch(() => ({ docs: [] })),
    db.collection("business_breaks").where("business_id", "==", business.id).get().catch(() => ({ docs: [] })),
    db.collection("business_holidays").where("business_id", "==", business.id).get().catch(() => ({ docs: [] })),
    db
      .collection("appointments")
      .where("business_id", "==", business.id)
      .where("appointment_date", "in", targetDates)
      .get()
      .catch(() => ({ docs: [] })),
  ]);

  const hoursByDow = new Map<number, any>();
  for (const d of hoursSnap.docs || []) {
    const row = d.data();
    hoursByDow.set(Number(row.day_of_week), row);
  }

  const breaksByDow = new Map<number, Array<{ start_time: string; end_time: string }>>();
  for (const d of breaksSnap.docs || []) {
    const row = d.data();
    const dow = Number(row.day_of_week);
    if (!breaksByDow.has(dow)) breaksByDow.set(dow, []);
    breaksByDow.get(dow)!.push({ start_time: row.start_time, end_time: row.end_time });
  }

  const holidayDates = new Set<string>(
    (holidaysSnap.docs || []).map((d: any) => normalizeDateString(d.data()?.holiday_date || ""))
  );

  // Determine real open/closed status only when working hours or holiday records exist
  let isOpenNow: boolean | null = null;
  let hoursLabel: string | null = null;
  const [ty, tm, td] = todayStr.split("-").map(Number);
  const todayDow = new Date(Date.UTC(ty, tm - 1, td)).getUTCDay();
  const todayHours = hoursByDow.get(todayDow);

  if (holidayDates.has(todayStr)) {
    isOpenNow = false;
    hoursLabel = "Closed today · Holiday";
  } else if (todayHours) {
    if (todayHours.is_open === false) {
      isOpenNow = false;
      hoursLabel = "Closed today";
    } else if (todayHours.open_time && todayHours.close_time) {
      const openMin = timeToMinutes(todayHours.open_time);
      const closeMin = timeToMinutes(todayHours.close_time);
      if (minutesFromMidnight >= openMin && minutesFromMidnight < closeMin) {
        isOpenNow = true;
        hoursLabel = `Open now · Until ${format12Hour(closeMin)}`;
      } else if (minutesFromMidnight < openMin) {
        isOpenNow = false;
        hoursLabel = `Closed · Opens ${format12Hour(openMin)}`;
      } else {
        isOpenNow = false;
        hoursLabel = `Closed · ${format12Hour(openMin)}–${format12Hour(closeMin)}`;
      }
    }
  }

  const activeApptsByDate = new Map<string, any[]>();
  for (const d of apptsSnap.docs || []) {
    const row = d.data();
    const status = String(row?.status || "").toUpperCase();
    if (status !== "CONFIRMED" && status !== "PENDING") continue;
    const dKey = normalizeDateString(row?.appointment_date || "");
    if (!activeApptsByDate.has(dKey)) activeApptsByDate.set(dKey, []);
    activeApptsByDate.get(dKey)!.push({ id: d.id, ...row });
  }

  for (let i = 0; i < targetDates.length; i++) {
    const dateStr = targetDates[i];
    const [yy, mm, dd] = dateStr.split("-").map(Number);
    const dow = new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay();

    const slots = generateAvailableSlotsForDate({
      business,
      appointmentDate: dateStr,
      durationMinutes,
      isHoliday: holidayDates.has(dateStr),
      operatingHours: hoursByDow.get(dow) || null,
      breaks: breaksByDow.get(dow) || [],
      activeAppointments: activeApptsByDate.get(dateStr) || [],
    });

    if (slots.length > 0) {
      const first = slots[0];
      const dayLabel =
        i === 0
          ? "Today"
          : i === 1
          ? "Tomorrow"
          : new Date(`${dateStr}T00:00:00Z`).toLocaleDateString("en-IN", {
              month: "short",
              day: "numeric",
              timeZone: "UTC",
            });
      return {
        isOpenNow,
        hoursLabel,
        nextAvailableSlot: {
          date: dateStr,
          startTime: first.startTime,
          formattedTime: first.formattedTime,
          label: `${dayLabel}, ${first.formattedTime}`,
          remainingSpots: first.remainingSpots,
        },
      };
    }
  }

  return { nextAvailableSlot: null, isOpenNow, hoursLabel };
}

export async function findNextConfirmedSlotForBusiness(
  db: any,
  business: Record<string, any>,
  durationMinutes = 30,
  daysToCheck = 3
): Promise<DiscoveryConfirmedSlot | null> {
  const res = await findNextConfirmedSlotAndStatusForBusiness(db, business, durationMinutes, daysToCheck);
  return res.nextAvailableSlot;
}
