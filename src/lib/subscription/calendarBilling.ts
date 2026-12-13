/**
 * Calendar-month subscription billing utilities using Asia/Kolkata (IST, UTC+5:30).
 * Never uses fixed 30/31-day arithmetic.
 *
 * Examples:
 * - Jan 1  -> Feb 1
 * - Jan 31 -> Feb 28 (or Feb 29 in leap years)
 * - Mar 15 -> Apr 15
 * - Dec 31 -> Jan 31
 */

const IST_OFFSET_MS = 330 * 60 * 1000;

export function addCalendarMonthsIST(fromDate: Date = new Date(), months: number = 1): Date {
  // Shift to IST wall-clock components in UTC
  const istMs = fromDate.getTime() + IST_OFFSET_MS;
  const ist = new Date(istMs);

  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth(); // 0-based
  const day = ist.getUTCDate();
  const hours = ist.getUTCHours();
  const minutes = ist.getUTCMinutes();
  const seconds = ist.getUTCSeconds();
  const ms = ist.getUTCMilliseconds();

  const targetMonthIndex = month + months;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const targetMonth = ((targetMonthIndex % 12) + 12) % 12;

  // Last day of targetMonth
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, daysInTargetMonth);

  const targetIstMs = Date.UTC(
    targetYear,
    targetMonth,
    clampedDay,
    hours,
    minutes,
    seconds,
    ms
  );

  return new Date(targetIstMs - IST_OFFSET_MS);
}

export function formatISTDate(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}
