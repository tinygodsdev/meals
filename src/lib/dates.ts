import type { StatsPeriod } from "../types";
import { pluralRu } from "./text";

const MS_PER_DAY = 86_400_000;

export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseLocalDateToUtcMs(localDate: string): number {
  const [y, m, d] = localDate.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDaysToLocalDate(localDate: string, deltaDays: number): string {
  const utcMs = parseLocalDateToUtcMs(localDate) + deltaDays * MS_PER_DAY;
  const dt = new Date(utcMs);
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const day = String(dt.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function diffCalendarDays(fromLocalDate: string, toLocalDate: string): number {
  const fromMs = parseLocalDateToUtcMs(fromLocalDate);
  const toMs = parseLocalDateToUtcMs(toLocalDate);
  return Math.round((toMs - fromMs) / MS_PER_DAY);
}

/**
 * Checks whether a log's localDate falls in the selected stats period relative to todayLocalDate.
 * "7d" includes today and the 6 previous calendar days (7 days total).
 * "30d" includes today and the 29 previous calendar days (30 days total).
 */
export function isDateInPeriod(
  logLocalDate: string,
  period: StatsPeriod,
  todayLocalDate: string = getLocalDateString(),
): boolean {
  if (period === "all") return true;
  const lookbackDays = period === "7d" ? 6 : 29;
  const startDate = addDaysToLocalDate(todayLocalDate, -lookbackDays);
  return logLocalDate >= startDate && logLocalDate <= todayLocalDate;
}

export function formatRecencyLabel(
  lastLocalDate: string | null,
  todayLocalDate: string = getLocalDateString(),
): string {
  if (!lastLocalDate) return "Ещё нет отметок";
  const days = diffCalendarDays(lastLocalDate, todayLocalDate);
  if (days <= 0) return "Сегодня";
  if (days === 1) return "Вчера";
  return `${days} ${pluralRu(days, "день", "дня", "дней")} назад`;
}

const RU_MONTHS_GENITIVE = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
];

export function formatRussianDateHeading(
  localDate: string,
  todayLocalDate: string = getLocalDateString(),
): string {
  const diff = diffCalendarDays(localDate, todayLocalDate);
  const [y, m, d] = localDate.split("-").map(Number);
  const [todayY] = todayLocalDate.split("-").map(Number);
  const base = `${d} ${RU_MONTHS_GENITIVE[m - 1] ?? ""}${y !== todayY ? ` ${y}` : ""}`;
  if (diff === 0) return `Сегодня, ${base}`;
  if (diff === 1) return `Вчера, ${base}`;
  return base;
}

export function formatTimeHHMM(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return "";
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}
