import { ScrollArea } from "../ui/scroll-area";
import { Select, SelectItem } from "../ui/select";
import { Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { getFacebookPages } from "../../lib/api";
import { useQuery } from "@tanstack/react-query";
import type { FacebookPageListResponseDto } from "../../types/api";
import type { ReportFilters } from "../../types/reports";
import { reportDateInTimeZone, currentPreset, periodForPreset } from "./report-query-state";

const TIME_ZONES = [
  "Asia/Manila",
  "Asia/Singapore",
  "UTC",
  "America/Los_Angeles",
  "America/New_York",
  "Europe/London",
];

const EMPTY_PAGES: FacebookPageListResponseDto = [];
const selectActivePages = (pages: FacebookPageListResponseDto) => pages.filter((page) => page.isActive);

function pageName(page: FacebookPageListResponseDto[number]) {
  return page.name;
}

type PageFilterProps = {
  selectedIds: string[];
  pages: FacebookPageListResponseDto;
  onChange: (pageIds: string[]) => void;
};

function PageFilter({ selectedIds, pages, onChange }: PageFilterProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const allSelected = pages.length > 0 && selectedIds.length === pages.length;
  const visiblePages = pages.filter((page) =>
    pageName(page).toLocaleLowerCase().includes(search.toLocaleLowerCase()),
  );
  const selectedPages = pages.filter((page) => selectedIds.includes(page.id));
  const label =
    selectedIds.length === 0 || allSelected
      ? "All active Pages"
      : selectedIds.length === 1
        ? selectedPages[0]?.name ?? "1 Page selected"
        : `${selectedIds.length} Pages selected`;

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div className="report-page-filter" ref={rootRef}>
      <button
        aria-expanded={open}
        className="report-page-filter-trigger"
        onClick={() => setOpen((value) => !value)}
        ref={triggerRef}
        type="button"
      >
        <span>Pages</span>
        <strong>{label}</strong>
        <ChevronDown aria-hidden="true" size={16} />
      </button>
      {open && (
        <div aria-label="Filter report by Pages" className="report-page-filter-popover" role="group">
          <div className="report-page-filter-actions">
            <button type="button" onClick={() => onChange(pages.map((page) => page.id))}>
              Select all
            </button>
            <button type="button" onClick={() => onChange([])}>
              Reset to all active Pages
            </button>
          </div>
          <label className="report-page-filter-search">
            <Search aria-hidden="true" size={15} />
            <span className="sr-only">Search Pages</span>
            <input
              onChange={(event: ChangeEvent<HTMLInputElement>) => setSearch(event.target.value)}
              placeholder="Search Pages"
              value={search}
            />
          </label>
          <ScrollArea className="report-page-filter-list">
            {visiblePages.map((page) => {
              const checked = selectedIds.length === 0 || selectedIds.includes(page.id);
              return (
                <label className="report-page-filter-option" key={page.id}>
                  <input
                    checked={checked}
                    onChange={(event) => {
                      if (event.target.checked) {
                        onChange([...selectedIds.filter((id) => id !== page.id), page.id]);
                      } else {
                        const base = selectedIds.length === 0 ? pages.map((item) => item.id) : selectedIds;
                        onChange(base.filter((id) => id !== page.id));
                      }
                    }}
                    type="checkbox"
                  />
                  <span>{page.name}</span>
                  {checked && <Check aria-hidden="true" size={14} />}
                </label>
              );
            })}
            {visiblePages.length === 0 && <p className="report-filter-empty">No Pages match that search.</p>}
          </ScrollArea>
          <button
            className="button button--small report-page-filter-done"
            onClick={() => {
              setOpen(false);
              triggerRef.current?.focus();
            }}
            type="button"
          >
            Done
          </button>
        </div>
      )}
    </div>
  );
}

type ReportFilterBarProps = {
  filters: ReportFilters;
  onChange: (patch: Partial<ReportFilters>) => void;
  showBusinessDay?: boolean;
  showAgent?: boolean;
  agents?: Array<{ agentId: string; agentName: string }>;
  pageLabel?: string;
};

export function ReportFilterBar({
  filters,
  onChange,
  showBusinessDay = false,
  showAgent = false,
  agents = [],
  pageLabel = "Pages",
}: ReportFilterBarProps) {
  const pagesQuery = useQuery({
    queryKey: ["facebook-pages"],
    queryFn: getFacebookPages,
    select: selectActivePages,
    refetchOnMount: "always",
    staleTime: 60_000,
  });
  const pages = pagesQuery.data ?? EMPTY_PAGES;
  const selectedPageIds = useMemo(
    () => filters.pageIds.filter((id) => pages.some((page) => page.id === id)),
    [filters.pageIds, pages],
  );

  useEffect(() => {
    if (pagesQuery.isSuccess && !pagesQuery.isFetching && selectedPageIds.length !== filters.pageIds.length) {
      onChange({ pageIds: selectedPageIds });
    }
  }, [filters.pageIds.length, onChange, pagesQuery.isFetching, pagesQuery.isSuccess, selectedPageIds]);

  const today = reportDateInTimeZone(
    new Date(),
    filters.timeZone,
    filters.businessDayStartHour,
  );
  const preset = currentPreset(filters);

  return (
    <section aria-label="Report filters" className="report-filter-bar">
      <div className="report-filter-field report-filter-period">
        <label htmlFor="report-date-preset">Date range</label>
        <Select
          id="report-date-preset"
          onValueChange={(value) => {
            if (value === "custom") return;
            onChange(
              periodForPreset(
                value,
                filters.timeZone,
                filters.businessDayStartHour,
              ),
            );
          }}
          value={preset}
        >
          <SelectItem value="today">Today</SelectItem>
          <SelectItem value="7">7 days</SelectItem>
          <SelectItem value="30">30 days</SelectItem>
          <SelectItem value="custom">Custom range</SelectItem>
        </Select>
      </div>
      <div className="report-date-inputs">
        <div className="report-filter-field">
          <label htmlFor="report-date-from">From</label>
          <input
            id="report-date-from"
            max={today}
            onChange={(event) => onChange({ from: event.target.value })}
            type="date"
            value={filters.from}
          />
        </div>
        <div className="report-filter-field">
          <label htmlFor="report-date-to">To</label>
          <input
            id="report-date-to"
            max={today}
            onChange={(event) => onChange({ to: event.target.value })}
            type="date"
            value={filters.to}
          />
        </div>
      </div>
      <div className="report-filter-field report-filter-timezone">
        <label htmlFor="report-time-zone">Reporting time zone</label>
        <Select
          id="report-time-zone"
          onValueChange={(value) => onChange({ timeZone: value })}
          value={filters.timeZone}
        >
          {!TIME_ZONES.includes(filters.timeZone) && (
            <SelectItem value={filters.timeZone}>{filters.timeZone}</SelectItem>
          )}
          {TIME_ZONES.map((timeZone) => (
            <SelectItem key={timeZone} value={timeZone}>{timeZone}</SelectItem>
          ))}
        </Select>
      </div>
      <div className="report-filter-field report-filter-pages-field">
        <span>{pageLabel}</span>
        {pagesQuery.isPending ? (
          <span className="report-filter-loading">Loading Pages…</span>
        ) : pagesQuery.isError ? (
          <span className="report-filter-error">Page filters are unavailable.</span>
        ) : pages.length === 0 ? (
          <span className="report-filter-loading">No active Pages</span>
        ) : (
          <PageFilter
            onChange={(pageIds) => onChange({ pageIds })}
            pages={pages}
            selectedIds={selectedPageIds}
          />
        )}
      </div>
      {showBusinessDay && (
        <div className="report-filter-field">
          <label htmlFor="report-business-day">Business day starts</label>
          <Select
            id="report-business-day"
            onValueChange={(value) =>
              onChange({ businessDayStartHour: Number(value) as 0 | 21 })
            }
            value={filters.businessDayStartHour ?? 0}
          >
            <SelectItem value={0}>12:00 AM (midnight)</SelectItem>
            <SelectItem value={21}>9:00 PM (legacy)</SelectItem>
          </Select>
        </div>
      )}
      {showAgent && (
        <div className="report-filter-field">
          <label htmlFor="report-agent">Original agent</label>
          <Select
            id="report-agent"
            onValueChange={(value) => onChange({ agentId: value || undefined })}
            value={filters.agentId ?? ""}
          >
            <SelectItem value="">All agents</SelectItem>
            {agents.map((agent) => (
              <SelectItem key={agent.agentId} value={agent.agentId}>{agent.agentName}</SelectItem>
            ))}
          </Select>
        </div>
      )}
      <p className="report-filter-footnote">
        Inclusive local dates. Dates after the current reporting date are disabled for {filters.timeZone}.
      </p>
    </section>
  );
}

