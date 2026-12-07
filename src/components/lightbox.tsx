"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Download, ExternalLink, ImageOff, Maximize2, Share2, X } from "lucide-react";
import type { Attachment } from "../lib/message-attachments";
import { MediaViewerImage } from "./media-viewer-image";
import { Button } from "./ui/button";
import "./lightbox.css";

function MediaThumbnail({ item, index, active, onSelect }: {
  item: Attachment;
  index: number;
  active: boolean;
  onSelect: () => void;
}) {
  const [status, setStatus] = useState<"loading" | "loaded" | "failed">("loading");
  const [retry, setRetry] = useState(0);
  const hasPreview = item.kind !== "video" || Boolean(item.preview);
  return (
    <button
      aria-label={status === "failed" ? `Retry thumbnail for ${item.label} (${index + 1})` : `View ${item.label} (${index + 1})`}
      aria-pressed={active}
      className="message-media-thumbnail"
      data-loading={hasPreview && status === "loading"}
      onClick={() => {
        onSelect();
        if (status === "failed") {
          setStatus("loading");
          setRetry((value) => value + 1);
        }
      }}
      type="button"
    >
      {!hasPreview ? <Maximize2 aria-hidden="true" size={18} /> : status === "failed" ? (
        <ImageOff aria-hidden="true" size={18} />
      ) : (
        <img key={retry} alt="" src={item.preview ?? item.url} loading="lazy" referrerPolicy="no-referrer"
          onLoad={() => setStatus("loaded")} onError={() => setStatus("failed")} />
      )}
    </button>
  );
}

export function Lightbox({ index, gallery, onIndexChange, onClose, loop = false, loadOlder, loadingOlder }: {
  index: number;
  gallery: Attachment[];
  onIndexChange: (index: number) => void;
  loop?: boolean;
  onClose: () => void;
  loadOlder?: () => void;
  loadingOlder: boolean;
}) {
  const attachment = gallery[index];
  const [portal, setPortal] = useState<HTMLElement | null>(null);
  const [notice, setNotice] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  async function download() {
    if (downloading) return;
    setDownloading(true);
    setFailedUrl(null);
    try {
      const response = await fetch(attachment.url, { credentials: "omit", referrerPolicy: "no-referrer" });
      if (!response.ok) throw new Error("Download unavailable");
      const blob = await response.blob();
      if (!blob.size) throw new Error("Empty download");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const fileName = new URL(attachment.url).pathname.split("/").at(-1);
      link.href = url;
      link.download = fileName || (attachment.kind === "video" ? "video" : "photo");
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      setFailedUrl(attachment.url);
      window.open(attachment.url, "_blank", "noopener,noreferrer");
    } finally {
      setDownloading(false);
    }
  }

  async function share() {
    setNotice("");
    try {
      if (navigator.share) {
        await navigator.share({ title: attachment.label, url: attachment.url });
      } else {
        await navigator.clipboard.writeText(attachment.url);
        setNotice("Media link copied.");
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setNotice("Could not share this media. Use Open original to copy its link.");
      }
    }
  }

  const dialogRef = useRef<HTMLDialogElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const videoTouch = useRef<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => { setPortal(document.body); }, []);
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!portal || !dialog) return;
    const trigger = document.activeElement;
    const overflow = portal.style.overflow;
    portal.style.overflow = "hidden";
    dialog.showModal();
    dialog.focus({ preventScroll: true });
    return () => {
      dialog.close();
      portal.style.overflow = overflow;
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [portal]);

  const adjacent = useCallback((direction: number) => {
    const next = index + direction;
    return loop && gallery.length > 1
      ? (next + gallery.length) % gallery.length
      : next >= 0 && next < gallery.length ? next : null;
  }, [gallery.length, index, loop]);

  const step = useCallback((direction: number) => {
    const next = adjacent(direction);
    if (next !== null) onIndexChange(next);
  }, [adjacent, onIndexChange]);

  useEffect(() => {
    if (!portal) return;
    function handleKey(event: KeyboardEvent) {
      const dialog = dialogRef.current;
      if (!dialog?.open) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        onClose();
      } else if (event.key === "Tab") {
        const controls = Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], video[controls]'))
          .filter((control) => control.getClientRects().length > 0);
        const edge = event.shiftKey ? controls[0] : controls.at(-1);
        if (!controls.length || document.activeElement === dialog || !dialog.contains(document.activeElement) || document.activeElement === edge) {
          event.preventDefault();
          (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
        }
      } else if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && !(event.target instanceof HTMLVideoElement)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        step(event.key === "ArrowRight" ? 1 : -1);
      } else if (["+", "=", "-", "0"].includes(event.key) && !event.ctrlKey && !event.metaKey && !(event.target instanceof HTMLVideoElement)) {
        event.preventDefault();
        const key = event.key === "=" ? "+" : event.key;
        dialog.querySelector<HTMLButtonElement>(`[data-media-shortcut="${key}"]`)?.click();
      }
    }
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [onClose, portal, step]);

  useEffect(() => {
    const strip = stripRef.current;
    const current = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!strip || !current) return;
    const bounds = current.getBoundingClientRect();
    const viewport = strip.getBoundingClientRect();
    strip.scrollLeft += bounds.left + bounds.width / 2 - viewport.left - viewport.width / 2;
  }, [portal, index, gallery.length]);

  const previous = gallery[adjacent(-1) ?? -1];
  const next = gallery[adjacent(1) ?? -1];
  useEffect(() => {
    for (const item of [previous, next]) {
      if (item?.kind !== "image") continue;
      const image = new Image();
      image.referrerPolicy = "no-referrer";
      image.src = item.url;
    }
  }, [previous, next]);

  if (!portal || !attachment) return null;
  return createPortal(
    <dialog
      aria-label={attachment.label}
      aria-modal="true"
      className="message-media-viewer"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.currentTarget === event.target) onClose(); }}
      ref={dialogRef}
      tabIndex={-1}
    >
      <header className="message-media-toolbar">
        <div className="message-media-counter" aria-live="polite">{index + 1} / {gallery.length}</div>
      <div className="message-media-viewer-actions">
        <Button aria-label="Download media" aria-disabled={downloading} onClick={() => void download()} size="icon" variant="outline">
          <Download aria-hidden="true" size={20} />
        </Button>
        <Button aria-label="Share media" onClick={() => void share()} size="icon" variant="outline">
          <Share2 aria-hidden="true" size={18} />
        </Button>
        <a aria-label="Open original media" className="button button--outline button--icon" href={attachment.url} target="_blank" rel="noopener noreferrer">
          <ExternalLink aria-hidden="true" size={18} />
        </a>
        <Button aria-label="Close media viewer" onClick={onClose} size="icon" variant="outline">
          <X aria-hidden="true" size={20} />
        </Button>
      </div>
      </header>
      {notice && <p className="message-media-download-error" role="status">{notice}</p>}
      {failedUrl === attachment.url && (
        <p className="message-media-download-error" role="status">
          Direct download unavailable. <a href={attachment.url} target="_blank" rel="noopener noreferrer">Open original</a> to save it.
        </p>
      )}
      <div className="message-media-viewer-content" onClick={(event) => {
        if (event.currentTarget === event.target) onClose();
      }}>
        {attachment.kind === "video" ? (
          <video key={attachment.url} aria-label={attachment.label} src={attachment.url} poster={attachment.preview} controls playsInline preload="metadata"
            onTouchStart={(event) => {
              const point = event.touches[0];
              videoTouch.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
            }}
            onTouchCancel={() => { videoTouch.current = null; }}
            onTouchEnd={(event) => {
              const start = videoTouch.current;
              videoTouch.current = null;
              const end = event.changedTouches[0];
              if (!start || !end) return;
              const x = end.clientX - start.x;
              if (Math.abs(x) > 50 && Math.abs(x) > Math.abs(end.clientY - start.y)) step(x < 0 ? 1 : -1);
            }} />
        ) : (
          <MediaViewerImage key={attachment.url} attachment={attachment} onStep={step} onClose={onClose} />
        )}
      </div>
      {previous && <Button aria-label="Previous media" className="message-media-prev" onClick={() => step(-1)} size="icon" variant="outline"><ChevronLeft aria-hidden="true" size={20} /></Button>}
      {next && <Button aria-label="Next media" className="message-media-next" onClick={() => step(1)} size="icon" variant="outline"><ChevronRight aria-hidden="true" size={20} /></Button>}
      <div className="message-media-footer">
        {attachment.kind === "video" && <p className="message-media-caption" title={attachment.label}>{attachment.caption || attachment.label}</p>}
        <div className="message-media-gallery" ref={stripRef}>
          <div className="message-media-thumbnails" aria-label="Conversation media">
            {loadOlder && <Button disabled={loadingOlder} onClick={loadOlder} size="small" variant="outline">{loadingOlder ? "Loading…" : "Load older media"}</Button>}
            {gallery.map((item, index) => (
              <MediaThumbnail key={item.url} item={item} index={index} active={item.url === attachment.url} onSelect={() => onIndexChange(index)} />
            ))}
          </div>
        </div>
      </div>
    </dialog>,
    portal,
  );
}
