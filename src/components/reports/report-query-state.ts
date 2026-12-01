import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import type { ReportFilters } from "../../types/reports";

const DEFAULT_TIME_ZONE = "Asia/Manila";

function validTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return value;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

function validDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value
    ? null
    : value;
}

export function dateInTimeZone(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

/** Return the current report date, including an optional shifted business day. */
export function reportDateInTimeZone(
  date: Date,
  timeZone: string,
  businessDayStartHour: 0 | 21 = 0,
) {
  const calendarDate = dateInTimeZone(date, timeZone);
  if (businessDayStartHour === 0) return calendarDate;

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const hour = Number(values.hour);
  const minute = Number(values.minute);
  const second = Number(values.second);

  // Backend's 9 PM key shifts by 2:59:59: 21:00:00 stays on the current
  // calendar date, while 21:00:01 starts the next reporting date.
  const afterBoundary = hour > businessDayStartHour ||
    (hour === businessDayStartHour && (minute > 0 || second > 0));
  return afterBoundary ? shiftDate(calendarDate, 1) : calendarDate;
}

function shiftDate(value: string, days: number) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function defaultRange(
  timeZone: string,
  businessDayStartHour: 0 | 21,
  defaultDays: number,
) {
  const today = reportDateInTimeZone(new Date(), timeZone, businessDayStartHour);
  return { from: shiftDate(today, -(defaultDays - 1)), to: today };
}

function parseReportFilters(params: URLSearchParams, defaultDays: number): ReportFilters {
  const timeZone = validTimeZone(params.get("timeZone") || DEFAULT_TIME_ZONE);
  const businessDayStartHour: 0 | 21 = params.get("businessDayStartHour") === "21" ? 21 : 0;
  const defaults = defaultRange(timeZone, businessDayStartHour, defaultDays);
  const today = reportDateInTimeZone(new Date(), timeZone, businessDayStartHour);
  const from = validDate(params.get("from")) || defaults.from;
  const requestedTo = validDate(params.get("to")) || defaults.to;
  const to = requestedTo > today ? today : requestedTo;
  const safeFrom = from > today ? today : from;
  const agentId = params.get("agentId") || undefined;
  return {
    from: safeFrom <= to ? safeFrom : to,
    to,
    timeZone,
    pageIds: [...new Set(params.getAll("pageIds"))],
    businessDayStartHour,
    ...(agentId ? { agentId } : {}),
  };
}

function writeReportFilters(
  current: URLSearchParams,
  next: ReportFilters,
) {
  const params = new URLSearchParams(current);
  params.set("from", next.from);
  params.set("to", next.to);
  params.set("timeZone", next.timeZone);
  params.delete("pageIds");
  next.pageIds.forEach((pageId) => params.append("pageIds", pageId));
  if (next.businessDayStartHour !== undefined) {
    params.set("businessDayStartHour", String(next.businessDayStartHour));
  } else {
    params.delete("businessDayStartHour");
  }
  if (next.agentId) params.set("agentId", next.agentId);
  else params.delete("agentId");
  return params;
}

export function useReportFilters(defaultDays = 7) {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(
    () => parseReportFilters(searchParams, defaultDays),
    [defaultDays, searchParams],
  );
  const update = useCallback(
    (patch: Partial<ReportFilters>) => {
      const current = parseReportFilters(searchParams, defaultDays);
      const merged = { ...current, ...patch };
      const preset = currentPreset(current);
      const reportCalendarChanged =
        merged.timeZone !== current.timeZone ||
        merged.businessDayStartHour !== current.businessDayStartHour;
      if (reportCalendarChanged && preset !== "custom") {
        Object.assign(
          merged,
          periodForPreset(preset, merged.timeZone, merged.businessDayStartHour),
        );
      }
      const today = reportDateInTimeZone(
        new Date(),
        merged.timeZone,
        merged.businessDayStartHour,
      );
      merged.from = merged.from > today ? today : merged.from;
      merged.to = merged.to > today ? today : merged.to;
      if (merged.from > merged.to) merged.to = merged.from;
      setSearchParams(writeReportFilters(searchParams, merged), { replace: true });
    },
    [defaultDays, searchParams, setSearchParams],
  );
  return { filters, update };
}

export function currentPreset(filters: ReportFilters) {
  const today = reportDateInTimeZone(
    new Date(),
    filters.timeZone,
    filters.businessDayStartHour,
  );
  if (filters.to !== today) return "custom";
  if (filters.from === today) return "today";
  if (filters.from === shiftDate(today, -6)) return "7";
  if (filters.from === shiftDate(today, -29)) return "30";
  return "custom";
}

export function periodForPreset(
  preset: string,
  timeZone: string,
  businessDayStartHour: 0 | 21 = 0,
) {
  const today = reportDateInTimeZone(new Date(), timeZone, businessDayStartHour);
  const days = preset === "today" ? 0 : preset === "30" ? 29 : 6;
  return { from: shiftDate(today, -days), to: today };
}

export function buildHandoffsUrl(filters: ReportFilters) {
  const params = new URLSearchParams({
    from: filters.from,
    to: filters.to,
    timeZone: filters.timeZone,
  });
  filters.pageIds.forEach((pageId) => params.append("pageIds", pageId));
  return `/reports/agent-handoffs?${params.toString()}`;
}
