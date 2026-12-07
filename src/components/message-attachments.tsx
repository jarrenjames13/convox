import { FileText, Maximize2 } from "lucide-react";
import { getMessageAttachments, type Attachment } from "../lib/message-attachments";
import { Button } from "./ui/button";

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
