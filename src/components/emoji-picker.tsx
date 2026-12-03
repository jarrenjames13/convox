import { useEffect, useRef, useState } from "react";
import { useUiPreferences } from "../lib/preferences";

export function EmojiPicker({ id, onSelect }: { id: string; onSelect: (emoji: string) => void }) {
  const theme = useUiPreferences((state) => state.theme);
  const host = useRef<HTMLDivElement>(null);
  const onSelectRef = useRef(onSelect);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => { onSelectRef.current = onSelect; }, [onSelect]);

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let cancelled = false;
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
      container.replaceChildren(picker);
      setStatus("ready");
    }).catch(() => {
      if (!cancelled) setStatus("error");
    });
    return () => {
      cancelled = true;
      container.replaceChildren();
    };
  }, [theme]);

  return (
    <div aria-label="Emoji picker" className="reply-emoji-popover" id={id} role="dialog">
      {status === "loading" && <p role="status">Loading emojis…</p>}
      {status === "error" && <p role="alert">Could not open the emoji picker. Close it and try again.</p>}
      <div ref={host} />
    </div>
  );
}
