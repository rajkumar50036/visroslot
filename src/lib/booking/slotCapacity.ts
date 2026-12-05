export const DEFAULT_MAX_CUSTOMERS_PER_SLOT = 2;
export const MAX_CUSTOMERS_PER_SLOT_UPPER_BOUND = 100;
export const SLOT_LIMIT_PRESETS = [1, 2, 3, 4, 5, 10] as const;
export const DEFAULT_BUSINESS_TIMEZONE = "Asia/Kolkata";

/**
 * Resolves the business's configured per-slot customer capacity.
 * Defaults to 2 clients per time slot when unconfigured.
 */
export function resolveMaxCustomersPerSlot(
  businessData?: Record<string, any> | null
): number {
  const raw =
    businessData?.max_customers_per_slot ?? businessData?.maxCustomersPerSlot;
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed >= 1) {
    return Math.min(
      MAX_CUSTOMERS_PER_SLOT_UPPER_BOUND,
      Math.max(1, Math.floor(parsed))
    );
  }
  return DEFAULT_MAX_CUSTOMERS_PER_SLOT;
}

/**
 * Validates and returns the business's IANA timezone, defaulting to Asia/Kolkata.
 */
export function resolveBusinessTimezone(
  businessData?: Record<string, any> | null
): string {
  const candidate = String(businessData?.timezone || "").trim();
  if (!candidate) return DEFAULT_BUSINESS_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return DEFAULT_BUSINESS_TIMEZONE;
  }
}

/**
 * Dynamically reads the current wall-clock date & minutes in the target timezone (default Asia/Kolkata).
 */
export function getZonedNowParts(
  timeZone = DEFAULT_BUSINESS_TIMEZONE,
  now = new Date()
): {
  dateStr: string;
  minutesFromMidnight: number;
  hour: number;
  minute: number;
} {
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    const parts = formatter.formatToParts(now);
    const get = (type: string) =>
      parts.find((p) => p.type === type)?.value || "";
    const year = get("year");
    const month = get("month");
    const day = get("day");
    const hourRaw = Number(get("hour"));
    const hour = hourRaw === 24 ? 0 : hourRaw;
    const minute = Number(get("minute"));

    if (year && month && day && Number.isFinite(hour) && Number.isFinite(minute)) {
      return {
        dateStr: `${year}-${month}-${day}`,
        minutesFromMidnight: hour * 60 + minute,
        hour,
        minute,
      };
    }
  } catch {
    // Fallback below to explicit IST UTC+5:30 offset
  }

  const istOffsetMs = (5 * 60 + 30) * 60 * 1000;
  const istNow = new Date(
    now.getTime() + now.getTimezoneOffset() * 60000 + istOffsetMs
  );
  const y = istNow.getFullYear();
  const m = String(istNow.getMonth() + 1).padStart(2, "0");
  const d = String(istNow.getDate()).padStart(2, "0");
  const hour = istNow.getHours();
  const minute = istNow.getMinutes();

  return {
    dateStr: `${y}-${m}-${d}`,
    minutesFromMidnight: hour * 60 + minute,
    hour,
    minute,
  };
}

export function timeToMinutes(t: string): number {
  const [h, m] = String(t || "09:00").split(":").map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

export function minutesToTime(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`;
}

export function format12Hour(min: number): string {
  let h = Math.floor(min / 60);
  const m = min % 60;
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12;
  h = h ? h : 12;
  return `${h}:${String(m).padStart(2, "0")} ${ampm}`;
}

/**
 * Normalizes YYYY-MM-DD and DD-MM-YYYY date strings to YYYY-MM-DD.
 */
export function normalizeDateString(dateStr: string): string {
  const parts = String(dateStr || "").split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return String(dateStr || "").trim();
  }
  const [year, month, day] =
    parts[0] > 1000 ? parts : [parts[2], parts[1], parts[0]];
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Compares candidate slot against live zoned current time + minimum advance notice.
 */
export function isSlotExpired({
  appointmentDate,
  slotStartMin,
  timeZone = DEFAULT_BUSINESS_TIMEZONE,
  minAdvanceHours = 0,
  now = new Date(),
}: {
  appointmentDate: string;
  slotStartMin: number;
  timeZone?: string;
  minAdvanceHours?: number;
  now?: Date;
}) {
  const normalizedDate = normalizeDateString(appointmentDate);
  const zonedNow = getZonedNowParts(timeZone, now);
  const isPastDate = normalizedDate < zonedNow.dateStr;
  const isToday = normalizedDate === zonedNow.dateStr;
  const earliestAllowedMin =
    zonedNow.minutesFromMidnight + Math.max(0, Number(minAdvanceHours) || 0) * 60;
  const isExpired =
    isPastDate || (isToday && slotStartMin <= earliestAllowedMin);

  return {
    normalizedDate,
    todayStr: zonedNow.dateStr,
    currentMinutes: zonedNow.minutesFromMidnight,
    earliestAllowedMin,
    isPastDate,
    isToday,
    isExpired,
  };
}

/**
 * Counts active overlapping appointments (`CONFIRMED` / `PENDING`) for capacity enforcement.
 */
export function countOverlappingActiveAppointments(
  docsOrItems: any[],
  slotStartMin: number,
  slotEndMin: number,
  bufferMinutes = 0,
  excludeAppointmentId?: string
): { bookedCount: number; overlappingItems: any[] } {
  const overlappingItems: any[] = [];
  const buf = Math.max(0, Number(bufferMinutes) || 0);

  for (const entry of docsOrItems || []) {
    const id = entry?.id;
    if (excludeAppointmentId && id === excludeAppointmentId) continue;

    const data = typeof entry?.data === "function" ? entry.data() : entry;
    if (!data) continue;

    const status = String(data.status || "CONFIRMED").toUpperCase();
    if (status === "CANCELLED" || status === "NO_SHOW") continue;

    const exStart = timeToMinutes(data.start_time || "09:00:00");
    const exEnd = data.end_time ? timeToMinutes(data.end_time) : exStart + 30;
    if (slotStartMin < exEnd + buf && slotEndMin > exStart - buf) {
      overlappingItems.push({ id, ...data });
    }
  }

  return {
    bookedCount: overlappingItems.length,
    overlappingItems,
  };
}

/**
 * Assigns an active staff member without exceeding the slot limit (round-robin / least busy).
 */
export function pickLeastBusyStaff(
  activeStaffList: Array<{ id: string; name: string }>,
  overlappingItems: any[],
  preferredStaffId?: string | null
): { id: string | null; name: string } {
  if (preferredStaffId && preferredStaffId !== "any" && preferredStaffId !== "all") {
    const matched = activeStaffList.find((s) => s.id === preferredStaffId);
    return {
      id: preferredStaffId,
      name: matched ? matched.name : "Specialist",
    };
  }

  if (!activeStaffList.length) {
    return { id: null, name: "Assigned Team Member" };
  }

  const loadByStaff = new Map<string, number>();
  for (const s of activeStaffList) {
    loadByStaff.set(s.id, 0);
  }
  for (const item of overlappingItems) {
    if (item?.staff_id && loadByStaff.has(item.staff_id)) {
      loadByStaff.set(item.staff_id, (loadByStaff.get(item.staff_id) || 0) + 1);
    }
  }

  let best = activeStaffList[0];
  let bestCount = loadByStaff.get(best.id) ?? 0;
  for (const s of activeStaffList) {
    const count = loadByStaff.get(s.id) ?? 0;
    if (count < bestCount) {
      best = s;
      bestCount = count;
    }
  }

  return { id: best.id, name: best.name || "Assigned Team Member" };
}

/**
 * Builds the customer-facing availability label for a slot.
 */
export function formatSpotsRemainingLabel(
  remainingSpots: number,
  maxCapacity: number
): string {
  if (remainingSpots <= 0) return "Fully Booked";
  if (remainingSpots === 1 && maxCapacity > 1) return "1 Spot Left";
  if (remainingSpots < maxCapacity) return `${remainingSpots} Spots Left`;
  return "Available";
}

/**
 * Summarizes per-slot active booking counts and automatically locked slots (>= maxCapacity).
 */
export function buildSlotLockSummary(
  activeAppointments: any[],
  maxCapacity: number
): { slotCounts: Record<string, number>; lockedSlots: string[] } {
  const slotCounts: Record<string, number> = {};
  for (const entry of activeAppointments || []) {
    const data = typeof entry?.data === "function" ? entry.data() : entry;
    if (!data) continue;
    const st = String(data.status || "CONFIRMED").toUpperCase();
    if (st === "CANCELLED" || st === "NO_SHOW") continue;
    const rawStart = String(data.start_time || "").trim();
    if (!rawStart) continue;
    const normalizedStart = rawStart.length === 5 ? `${rawStart}:00` : rawStart;
    slotCounts[normalizedStart] = (slotCounts[normalizedStart] || 0) + 1;
  }

  const lockedSlots = Object.entries(slotCounts)
    .filter(([, count]) => count >= maxCapacity)
    .map(([slotTime]) => slotTime);

  return { slotCounts, lockedSlots };
}

/**
 * Re-synchronizes `slot_locks/{businessId}_{date}` after cancellations or reschedules
 * so capacity is immediately restored whenever an appointment frees a spot.
 */
export async function syncDateSlotLock(
  db: any,
  businessId: string,
  appointmentDate: string,
  maxCapacityOverride?: number
): Promise<void> {
  if (!db || !businessId || !appointmentDate) return;
  try {
    const normalizedDate = normalizeDateString(appointmentDate);
    const lockRef = db
      .collection("slot_locks")
      .doc(`${businessId}_${normalizedDate}`);

    const [busDoc, apptsSnap, lockSnap] = await Promise.all([
      maxCapacityOverride !== undefined
        ? Promise.resolve(null)
        : db.collection("businesses").doc(businessId).get().catch(() => null),
      db
        .collection("appointments")
        .where("business_id", "==", businessId)
        .where("appointment_date", "==", normalizedDate)
        .where("status", "in", ["CONFIRMED", "PENDING"])
        .get()
        .catch(() => ({ docs: [] })),
      lockRef.get().catch(() => null),
    ]);

    const maxCapacity =
      maxCapacityOverride !== undefined
        ? maxCapacityOverride
        : resolveMaxCustomersPerSlot(busDoc?.exists ? busDoc.data() : null);

    const activeItems = (apptsSnap?.docs || []).map((d: any) =>
      typeof d.data === "function" ? d.data() : d
    );
    const { slotCounts, lockedSlots } = buildSlotLockSummary(
      activeItems,
      maxCapacity
    );
    const prevSeq = lockSnap?.exists ? Number(lockSnap.data()?.seq || 0) : 0;

    await lockRef.set({
      business_id: businessId,
      appointment_date: normalizedDate,
      seq: prevSeq + 1,
      max_customers_per_slot: maxCapacity,
      slot_counts: slotCounts,
      locked_slots: lockedSlots,
      updated_at: new Date().toISOString(),
    });
  } catch {
    // Non-fatal; availability queries still compute directly from appointments
  }
}
