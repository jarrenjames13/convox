import { ScrollArea } from "./ui/scroll-area";
import { Check, ChevronDown, Search, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "./ui/button";
import "./agent-page-picker.css";

export type AgentPageOption = {
  id: string;
  name: string;
  unreadCount: number;
};

export type AgentPagePickerProps = {
  pages: AgentPageOption[];
  selectedPageIds: string[];
  onDone: (nextIds: string[]) => void;
};

export function AgentPagePicker({
  pages,
  selectedPageIds,
  onDone,
}: AgentPagePickerProps) {
  const pickerId = useId();
  const titleId = useId();
  const searchId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 760px)").matches,
  );
  const [search, setSearch] = useState("");
  const [draftPageIds, setDraftPageIds] = useState<Set<string> | null>(null);

  const selectedIdsSet = useMemo(() => new Set(selectedPageIds), [selectedPageIds]);
  const committedPages = useMemo(
    () => pages.filter((page) => selectedIdsSet.has(page.id)),
    [pages, selectedIdsSet],
  );
  const triggerLabel =
    selectedPageIds.length === 0 || committedPages.length === 0
      ? "All assigned Pages"
      : committedPages.length === 1
        ? committedPages[0].name
        : `${committedPages.length} Pages selected`;
  const visiblePages = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase();
    if (!normalizedSearch) return pages;
    return pages.filter((page) =>
      page.name.toLocaleLowerCase().includes(normalizedSearch),
    );
  }, [pages, search]);
  const allPagesSelected = draftPageIds === null;
  const selectedCount = allPagesSelected ? pages.length : draftPageIds.size;

  const closePicker = useCallback(() => {
    setIsOpen(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 760px)");
    const updateViewport = () => setIsMobile(media.matches);
    updateViewport();
    media.addEventListener("change", updateViewport);
    return () => media.removeEventListener("change", updateViewport);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    searchRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closePicker();
        return;
      }
      if (!isMobile || event.key !== "Tab") return;

      const focusable = Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled])',
        ) ?? [],
      ).filter((element) => !element.closest("[hidden]"));
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [closePicker, isMobile, isOpen]);

  function openPicker() {
    const availableIds = new Set(pages.map((page) => page.id));
    if (selectedPageIds.length === 0) {
      setDraftPageIds(null);
    } else {
      const selectedIds = new Set(
        selectedPageIds.filter((id) => availableIds.has(id)),
      );
      setDraftPageIds(
        selectedIds.size === 0 || selectedIds.size === pages.length
          ? null
          : selectedIds,
      );
    }
    setSearch("");
    setIsOpen(true);
  }

  function togglePage(pageId: string) {
    setDraftPageIds((current) => {
      const next = new Set(current ?? pages.map((page) => page.id));
      if (next.has(pageId)) next.delete(pageId);
      else next.add(pageId);
      return next.size === 0 || next.size === pages.length ? null : next;
    });
  }

  function selectAllVisible() {
    setDraftPageIds((current) => {
      const next = new Set(current ?? pages.map((page) => page.id));
      visiblePages.forEach((page) => next.add(page.id));
      return next.size === pages.length ? null : next;
    });
  }

  function clearSelection() {
    // An empty committed Page filter means all assigned Pages.
    setDraftPageIds(null);
  }

  function commitSelection() {
    const nextIds =
      draftPageIds === null
        ? []
        : pages
            .filter((page) => draftPageIds.has(page.id))
            .map((page) => page.id);
    onDone(nextIds);
    closePicker();
  }

  return (
    <div className="agent-page-picker" id={pickerId}>
      <Button
        aria-controls={`${pickerId}-panel`}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={`Filter Pages: ${triggerLabel}`}
        className="agent-page-picker__trigger"
        onClick={() => (isOpen ? closePicker() : openPicker())}
        ref={triggerRef}
        type="button"
        variant="outline"
      >
        <span className="agent-page-picker__trigger-label">{triggerLabel}</span>
        <ChevronDown aria-hidden="true" className={isOpen ? "is-open" : ""} size={16} />
      </Button>

      {isOpen && (
        <>
          {isMobile && (
            <button
              aria-label="Close Page picker"
              className="agent-page-picker__backdrop"
              onClick={closePicker}
              type="button"
            />
          )}
          <div
            aria-labelledby={titleId}
            aria-modal={isMobile ? true : undefined}
            className={`agent-page-picker__panel${isMobile ? " is-mobile" : ""}`}
            id={`${pickerId}-panel`}
            ref={panelRef}
            role="dialog"
          >
            <header className="agent-page-picker__header">
              <div>
                <p className="agent-page-picker__eyebrow">Inbox filter</p>
                <h2 id={titleId}>Facebook Pages</h2>
              </div>
              {isMobile && (
                <Button
                  aria-label="Close Page picker"
                  className="agent-page-picker__close"
                  onClick={closePicker}
                  size="icon"
                  type="button"
                  variant="ghost"
                >
                  <X aria-hidden="true" size={18} />
                </Button>
              )}
            </header>

            <label className="agent-page-picker__search" htmlFor={searchId}>
              <Search aria-hidden="true" size={16} />
              <span className="sr-only">Search assigned Pages</span>
              <input
                autoComplete="off"
                id={searchId}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search Pages"
                ref={searchRef}
                type="search"
                value={search}
              />
            </label>

            <div className="agent-page-picker__toolbar">
              <Button
                aria-label="Select all Pages shown in this list"
                className="agent-page-picker__toolbar-button"
                disabled={visiblePages.length === 0}
                onClick={selectAllVisible}
                size="small"
                type="button"
                variant="ghost"
              >
                <Check aria-hidden="true" size={14} />
                Select all
              </Button>
              <Button
                className="agent-page-picker__toolbar-button"
                disabled={allPagesSelected}
                onClick={clearSelection}
                size="small"
                type="button"
                variant="ghost"
              >
                Clear selection
              </Button>
            </div>

            <ScrollArea
              className="agent-page-picker__list-scroll"
              viewportProps={{ role: "group", "aria-label": "Assigned Pages" }}
            >
              {pages.length === 0 ? (
                <p className="agent-page-picker__empty">
                  No assigned Pages are available.
                </p>
              ) : visiblePages.length === 0 ? (
                <p className="agent-page-picker__empty">
                  No Pages match “{search.trim()}”.
                </p>
              ) : (
                <ul className="agent-page-picker__list">
                  {visiblePages.map((page) => {
                    const checked =
                      allPagesSelected || draftPageIds.has(page.id);
                    return (
                      <li key={page.id}>
                        <label className="agent-page-picker__option">
                          <input
                            aria-label={`Select ${page.name}; ${page.unreadCount} unread conversations`}
                            checked={checked}
                            onChange={() => togglePage(page.id)}
                            type="checkbox"
                          />
                          <span className="agent-page-picker__option-name">
                            {page.name}
                          </span>
                          <span className="agent-page-picker__unread">
                            <span aria-hidden="true">{page.unreadCount} unread</span>
                            <span className="sr-only">
                              {page.unreadCount} unread conversations
                            </span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </ScrollArea>

            <footer className="agent-page-picker__footer">
              <span aria-live="polite" className="agent-page-picker__selection-count">
                {allPagesSelected
                  ? "All assigned Pages selected"
                  : `${selectedCount} ${selectedCount === 1 ? "Page" : "Pages"} selected`}
              </span>
              <Button
                className="agent-page-picker__done"
                onClick={commitSelection}
                type="button"
              >
                Done
              </Button>
            </footer>
          </div>
        </>
      )}
    </div>
  );
}
