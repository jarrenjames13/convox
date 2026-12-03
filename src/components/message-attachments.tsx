import { useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, ExternalLink, FileText, ImageOff, Maximize2, X } from "lucide-react";

import { MediaViewerImage } from "./media-viewer-image";
import { Button } from "./ui/button";

import { getMessageAttachments, type Attachment } from "../lib/message-attachments";
import { ScrollArea } from "./ui/scroll-area";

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

export function MediaViewer({ attachment, gallery, onSelect, onClose, loadOlder, loadingOlder }: {
  attachment: Attachment;
  gallery: Attachment[];
  onSelect: (attachment: Attachment) => void;
  onClose: () => void;
  loadOlder?: () => void;
  loadingOlder: boolean;
}) {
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
    } finally {
      setDownloading(false);
    }
  }

  const dialogRef = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const trigger = document.activeElement;
    dialog?.showModal();
    dialog?.querySelector<HTMLButtonElement>("[data-media-close]")?.focus({ preventScroll: true });
    return () => {
      dialog?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  const selectedIndex = gallery.findIndex((item) => item.url === attachment.url);
  const selected = gallery[selectedIndex] ?? attachment;
  function step(direction: number) {
    const item = gallery[selectedIndex + direction];
    if (item) onSelect(item);
  }

  return (
    <dialog
      aria-label={attachment.label}
      className="message-media-viewer"
      onKeyDown={(event) => {
        if (event.target instanceof HTMLVideoElement) return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          step(event.key === "ArrowRight" ? 1 : -1);
        } else if (["+", "=", "-", "0"].includes(event.key) && !event.ctrlKey && !event.metaKey) {
          event.preventDefault();
          const key = event.key === "=" ? "+" : event.key;
          event.currentTarget.querySelector<HTMLButtonElement>(`[data-media-shortcut="${key}"]`)?.click();
        }
      }}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.currentTarget === event.target) onClose(); }}
      ref={dialogRef}
    >
      {selectedIndex >= 0 && <div className="message-media-counter" aria-live="polite">{selectedIndex + 1} / {gallery.length}</div>}
      <div className="message-media-viewer-actions">
        <Button aria-label="Download media" aria-disabled={downloading} onClick={() => void download()} size="icon" variant="outline">
          <Download aria-hidden="true" size={20} />
        </Button>
        <a aria-label="Open original media" className="button button--outline button--icon" href={attachment.url} target="_blank" rel="noopener noreferrer">
          <ExternalLink aria-hidden="true" size={18} />
        </a>
        <Button aria-label="Close media viewer" data-media-close onClick={onClose} size="icon" variant="outline">
          <X aria-hidden="true" size={20} />
        </Button>
      </div>
      {failedUrl === attachment.url && (
        <p className="message-media-download-error" role="status">
          Direct download unavailable. <a href={attachment.url} target="_blank" rel="noopener noreferrer">Open original</a> to save it.
        </p>
      )}
      <div className="message-media-viewer-content" onClick={(event) => {
        if (event.currentTarget === event.target) onClose();
      }}>
        {attachment.kind === "video" ? (
          <video key={attachment.url} aria-label={attachment.label} src={attachment.url} poster={attachment.preview} controls playsInline preload="metadata" />
        ) : (
          <MediaViewerImage key={attachment.url} attachment={selected} onStep={step} onClose={onClose} />
        )}
      </div>
      {gallery.length > 1 && (
        <>
          <Button aria-label="Previous media" className="message-media-prev" disabled={selectedIndex <= 0} onClick={() => step(-1)} size="icon" variant="outline"><ChevronLeft aria-hidden="true" size={20} /></Button>
          <Button aria-label="Next media" className="message-media-next" disabled={selectedIndex >= gallery.length - 1} onClick={() => step(1)} size="icon" variant="outline"><ChevronRight aria-hidden="true" size={20} /></Button>
        </>
      )}
      <div className="message-media-footer">
        {attachment.kind === "video" && <p className="message-media-caption" title={attachment.label}>{selected.caption || attachment.label}</p>}
        <ScrollArea className="message-media-gallery" orientation="horizontal">
          <div className="message-media-thumbnails" aria-label="Conversation media">
            {loadOlder && <Button disabled={loadingOlder} onClick={loadOlder} size="small" variant="outline">{loadingOlder ? "Loading…" : "Load older media"}</Button>}
            {gallery.map((item, index) => (
              <MediaThumbnail key={item.url} item={item} index={index} active={item.url === attachment.url} onSelect={() => onSelect(item)} />
            ))}
          </div>
        </ScrollArea>
      </div>
    </dialog>
  );
}

const emojiOnlyPattern = /^(?:\s|[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}|\p{Emoji_Presentation}|\u200D|\uFE0F|[\u{E0020}-\u{E007F}])+$/u;

export function MessageBody({ metadata, messageType, sender, unverified, text, fallback, onExpand }: {
  metadata: unknown;
  messageType: string;
  sender?: string;
  unverified?: boolean;
  text: string | null | undefined;
  fallback: string;
  onExpand: (attachment: Attachment) => void;
}) {
  const items = getMessageAttachments(metadata, messageType);
  const content = text?.trim();
  const emojiOnly = content && emojiOnlyPattern.test(content);

  return (
    <>
      {emojiOnly ? (
        <p className="inbox-standalone-emoji">{content}</p>
      ) : (content || !items.length) && (
        <div className="inbox-message-bubble">
          {sender && <span className="inbox-message-sender">{unverified && <span aria-hidden="true" className="inbox-unverified-dot" />}{sender}</span>}
          <p>{content ? text : fallback}</p>
        </div>
      )}
      {items.length > 0 && (
        <div className="message-attachments">
          {items.map((attachment, index) => {
            const { kind, url, label, preview } = attachment;
            return (
              <div className="message-attachment" key={`${index}:${url}`}>
                {kind === "sticker" && (
                  <img className="message-sticker" alt={label} src={preview ?? url} loading="lazy" referrerPolicy="no-referrer" />
                )}
                {kind === "image" && (
                  <button aria-label={`Expand ${label}`} className="message-image-trigger" onClick={() => onExpand(attachment)} type="button">
                    <img alt={label} src={preview ?? url} loading="lazy" referrerPolicy="no-referrer" />
                  </button>
                )}
                {kind === "video" && (
                    <div className="message-video-preview">
                      <video aria-label={label} src={url} poster={preview} controls controlsList="nofullscreen" preload="none" playsInline />
                      <Button aria-label={`Expand ${label}`} size="small" variant="outline" onClick={(event) => {
                        event.currentTarget.parentElement?.querySelector("video")?.pause();
                        onExpand(attachment);
                      }}>
                        <Maximize2 aria-hidden="true" size={15} /> Expand video
                      </Button>
                    </div>
                  )}
                {kind === "audio" && <audio aria-label={label} src={url} controls preload="none" />}
                {kind !== "image" && kind !== "sticker" && (
                  <a className="message-attachment-card" href={url} target="_blank" rel="noopener noreferrer">
                    <FileText aria-hidden="true" size={16} /> {label}
                  </a>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
