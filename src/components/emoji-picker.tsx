import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useUiPreferences } from "../lib/preferences";

export function EmojiPicker({ id, onSelect }: { id: string; onSelect: (emoji: string) => void }) {
  const theme = useUiPreferences((state) => state.theme);
  const popup = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const onSelectRef = useRef(onSelect);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => { onSelectRef.current = onSelect; }, [onSelect]);

  useLayoutEffect(() => {
    const element = popup.current;
    const row = element?.offsetParent;
    if (!element || !(row instanceof HTMLElement)) return;
    const viewport = window.visualViewport;
    const updateSpace = () => {
      const viewportTop = viewport?.offsetTop ?? 0;
      const available = row.getBoundingClientRect().top - viewportTop;
      element.style.setProperty("--emoji-picker-space", `${Math.max(0, available - 18)}px`);
    };

    updateSpace();
    const observer = new ResizeObserver(updateSpace);
    observer.observe(row);
    if (row.parentElement) observer.observe(row.parentElement);
    window.addEventListener("resize", updateSpace);
    viewport?.addEventListener("resize", updateSpace);
    viewport?.addEventListener("scroll", updateSpace);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateSpace);
      viewport?.removeEventListener("resize", updateSpace);
      viewport?.removeEventListener("scroll", updateSpace);
    };
  }, []);

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let cancelled = false;
    let stopTrackingScroll: (() => void) | undefined;
    void Promise.all([
      import("emoji-mart"),
      import("@emoji-mart/data/sets/15/facebook.json"),
    ]).then(([{ Picker }, { default: data }]) => {
      if (cancelled) return;
      const picker = new Picker({
        autoFocus: true,
        data,
        set: "facebook",
        emojiVersion: 15,
        theme,
        dynamicWidth: true,
        previewPosition: "none",
        skinTonePosition: "search",
        // Pinned emoji-datasource-facebook 15.0.1, matching the bundled data.
        getSpritesheetURL: () => `${import.meta.env.BASE_URL}emoji/facebook-15.png`,
        getImageURL: () => undefined,
        onEmojiSelect: ({ native }: { native?: string }) => {
          if (native) onSelectRef.current(native);
        },
      });
      if (!(picker instanceof HTMLElement)) throw new Error("Emoji picker is unavailable.");
      // Emoji Mart renders its scrolling list inside an open shadow root.
      const styles = document.createElement("style");
      styles.textContent = `
        .scroll {
          scrollbar-width: thin;
          scrollbar-color: transparent transparent;
        }
        :host([data-scrolling]) .scroll {
          scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track);
        }
      `;
      const shadow = picker.shadowRoot;
      if (shadow) {
        shadow.append(styles);
        let idleTimer: number | undefined;
        const showScrollbar = (event: Event) => {
          if (!(event.target instanceof HTMLElement) || !event.target.matches(".scroll")) return;
          picker.setAttribute("data-scrolling", "");
          window.clearTimeout(idleTimer);
          idleTimer = window.setTimeout(() => picker.removeAttribute("data-scrolling"), 700);
        };
        shadow.addEventListener("scroll", showScrollbar, true);
        stopTrackingScroll = () => {
          shadow.removeEventListener("scroll", showScrollbar, true);
          window.clearTimeout(idleTimer);
        };
      }
      container.replaceChildren(picker);
      setStatus("ready");
    }).catch(() => {
      if (!cancelled) setStatus("error");
    });
    return () => {
      cancelled = true;
      stopTrackingScroll?.();
      container.replaceChildren();
    };
  }, [theme]);

  return (
    <div aria-label="Emoji picker" className="reply-emoji-popover" id={id} ref={popup} role="dialog">
      {status === "loading" && <p role="status">Loading emojis…</p>}
      {status === "error" && <p role="alert">Could not open the emoji picker. Close it and try again.</p>}
      <div ref={host} />
    </div>
  );
}
