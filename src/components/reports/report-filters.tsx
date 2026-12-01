import { Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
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
      ? "All Pages"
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
              Reset to all Pages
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
          <div className="report-page-filter-list">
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
          </div>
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
    queryKey: ["report-page-options"],
    queryFn: getFacebookPages,
    staleTime: 60_000,
  });
  const pages = pagesQuery.data ?? [];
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
        <select
          id="report-date-preset"
          onChange={(event) => {
            if (event.target.value === "custom") return;
            onChange(
              periodForPreset(
                event.target.value,
                filters.timeZone,
                filters.businessDayStartHour,
              ),
            );
          }}
          value={preset}
        >
          <option value="today">Today</option>
          <option value="7">7 days</option>
          <option value="30">30 days</option>
          <option value="custom">Custom range</option>
        </select>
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
        <select
          id="report-time-zone"
          onChange={(event) => onChange({ timeZone: event.target.value })}
          value={filters.timeZone}
        >
          {!TIME_ZONES.includes(filters.timeZone) && (
            <option value={filters.timeZone}>{filters.timeZone}</option>
          )}
          {TIME_ZONES.map((timeZone) => (
            <option key={timeZone} value={timeZone}>{timeZone}</option>
          ))}
        </select>
      </div>
      <div className="report-filter-field report-filter-pages-field">
        <span>{pageLabel}</span>
        {pagesQuery.isPending ? (
          <span className="report-filter-loading">Loading Pages…</span>
        ) : pagesQuery.isError ? (
          <span className="report-filter-error">Page filters are unavailable.</span>
        ) : (
          <PageFilter
            onChange={(pageIds) => onChange({ pageIds })}
            pages={pages}
            selectedIds={filters.pageIds}
          />
        )}
      </div>
      {showBusinessDay && (
        <div className="report-filter-field">
          <label htmlFor="report-business-day">Business day starts</label>
          <select
            id="report-business-day"
            onChange={(event) =>
              onChange({ businessDayStartHour: Number(event.target.value) as 0 | 21 })
            }
            value={filters.businessDayStartHour ?? 0}
          >
            <option value={0}>12:00 AM (midnight)</option>
            <option value={21}>9:00 PM (legacy)</option>
          </select>
        </div>
      )}
      {showAgent && (
        <div className="report-filter-field">
          <label htmlFor="report-agent">Original agent</label>
          <select
            id="report-agent"
            onChange={(event) => onChange({ agentId: event.target.value || undefined })}
            value={filters.agentId ?? ""}
          >
            <option value="">All agents</option>
            {agents.map((agent) => (
              <option key={agent.agentId} value={agent.agentId}>{agent.agentName}</option>
            ))}
          </select>
        </div>
      )}
      <p className="report-filter-footnote">
        Inclusive local dates. Dates after the current reporting date are disabled for {filters.timeZone}.
      </p>
    </section>
  );
}

