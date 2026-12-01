import { LoaderCircle, Paperclip, RotateCw, Send, X } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "./ui/button";
import { QuickRepliesPicker } from "./quick-replies-picker";
import "./reply-composer.css";

export type ReplyStatus = "idle" | "pending" | "sent" | "failed" | "unknown";

export type ReplyEligibility = {
  allowed: boolean;
  reason: string | null;
  humanAgentConfirmationRequired: boolean;
};

export type ReplyComposerProps = {
  pageId: string;
  pageName: string;
  eligibility: ReplyEligibility;
  draft: string;
  selectedFile: File | null;
  onDraftChange: (draft: string) => void;
  onFileChange: (file: File | null) => void;
  onSend: (
    draft: string,
    file: File | null,
    humanAgentConfirmed: boolean,
  ) => void | Promise<void>;
  status: ReplyStatus;
  statusMessage?: string | null;
  onRetry?: (humanAgentConfirmed: boolean) => void | Promise<void>;
};

const DEFAULT_STATUS_MESSAGES: Partial<Record<ReplyStatus, string>> = {
  pending: "Sending reply…",
  sent: "Reply sent.",
  failed: "Reply failed. Your draft is still available.",
  unknown:
    "We couldn't confirm whether your reply was sent. Check its status before sending again.",
};

export function ReplyComposer({
  pageId,
  pageName,
  eligibility,
  draft,
  selectedFile,
  onDraftChange,
  onFileChange,
  onSend,
  status,
  statusMessage,
  onRetry,
}: ReplyComposerProps) {
  const textareaId = useId();
  const fileInputId = useId();
  const eligibilityId = useId();
  const separateMessageId = useId();
  const statusId = useId();
  const humanAgentConfirmationId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [humanAgentConfirmed, setHumanAgentConfirmed] = useState(false);
  const humanAgentConfirmationRequired =
    eligibility.humanAgentConfirmationRequired === true;
  const eligibilityMessage = eligibility.reason?.trim();
  const visibleStatusMessage =
    statusMessage?.trim() || DEFAULT_STATUS_MESSAGES[status] || "";
  const cannotCombineTextAndFile = Boolean(selectedFile && draft.trim());
  const canSend =
    eligibility.allowed &&
    (!humanAgentConfirmationRequired || humanAgentConfirmed) &&
    (draft.trim().length > 0 || Boolean(selectedFile)) &&
    !cannotCombineTextAndFile &&
    status !== "pending" &&
    status !== "unknown";
  const describedBy = [
    !eligibility.allowed && eligibilityMessage ? eligibilityId : null,
    cannotCombineTextAndFile ? separateMessageId : null,
    visibleStatusMessage ? statusId : null,
  ]
    .filter(Boolean)
    .join(" ");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSend) return;
    void onSend(
      draft,
      selectedFile,
      humanAgentConfirmationRequired && humanAgentConfirmed,
    );
  }

  function handleFileChange(file: File | null) {
    if (file && file.size > 25 * 1024 * 1024) {
      setFileError("Attachments must be 25 MB or smaller.");
      onFileChange(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    if (file !== selectedFile) setHumanAgentConfirmed(false);
    setFileError(null);
    onFileChange(file);
  }

  function handleDraftChange(value: string) {
    if (value !== draft) setHumanAgentConfirmed(false);
    onDraftChange(value);
  }

  const retryLabel = status === "unknown" ? "Check status" : "Retry";

  return (
    <form
      aria-busy={status === "pending"}
      className="reply-composer"
      onSubmit={handleSubmit}
    >
      <div className="reply-composer__heading">
        <p className="reply-composer__page-label">Replying as {pageName}</p>
        <QuickRepliesPicker
          onSelect={(content) =>
            handleDraftChange(draft.trim() ? `${draft.trimEnd()}\n${content}` : content)
          }
          pageId={pageId}
        />
      </div>

      <label className="sr-only" htmlFor={textareaId}>
        Reply message
      </label>
      <textarea
        aria-describedby={describedBy || undefined}
        autoComplete="off"
        className="reply-composer__input"
        id={textareaId}
        onChange={(event) => handleDraftChange(event.target.value)}
        placeholder="Write a reply…"
        value={draft}
      />

      <div className="reply-composer__attachment-row">
        <label className="reply-composer__attachment-picker" htmlFor={fileInputId}>
          <Paperclip aria-hidden="true" size={15} />
          <span>Attach media</span>
          <input
            accept=".jpg,.jpeg,.png,.gif,.mp4,.mp3,image/jpeg,image/png,image/gif,video/mp4,audio/mpeg"
            aria-label="Attach media"
            className="reply-composer__file-input"
            id={fileInputId}
            onChange={(event) => handleFileChange(event.target.files?.[0] ?? null)}
            ref={fileInputRef}
            type="file"
          />
        </label>
        {selectedFile && (
          <div className="reply-composer__attachment-preview">
            <Paperclip aria-hidden="true" size={14} />
            <span title={selectedFile.name}>
              {selectedFile.name} · {formatFileSize(selectedFile.size)}
            </span>
            <Button
              aria-label="Remove attachment"
              onClick={() => handleFileChange(null)}
              size="icon"
              type="button"
              variant="ghost"
            >
              <X aria-hidden="true" size={14} />
            </Button>
          </div>
        )}
      </div>

      {visibleStatusMessage && (
        <p
          aria-live={status === "failed" || status === "unknown" ? "assertive" : "polite"}
          className={`reply-composer__status reply-composer__status--${status}`}
          id={statusId}
          role={status === "failed" || status === "unknown" ? "alert" : "status"}
        >
          {status === "pending" && <LoaderCircle aria-hidden="true" size={15} />}
          {visibleStatusMessage}
        </p>
      )}

      {!eligibility.allowed && eligibilityMessage && (
        <p className="reply-composer__eligibility" id={eligibilityId}>
          {eligibilityMessage}
        </p>
      )}

      {humanAgentConfirmationRequired && (
        <label
          className="reply-composer__human-agent-confirmation"
          htmlFor={humanAgentConfirmationId}
        >
          <input
            checked={humanAgentConfirmed}
            id={humanAgentConfirmationId}
            onChange={(event) => setHumanAgentConfirmed(event.target.checked)}
            type="checkbox"
          />
          <span>
            <strong>Confirm Human Agent reply</strong>
            <small>
              I confirm this is a manual, non-promotional support reply. Meta’s Human Agent tag is required for this message.
            </small>
          </span>
        </label>
      )}

      {cannotCombineTextAndFile && (
        <p className="reply-composer__eligibility" id={separateMessageId}>
          Send text and an attachment as separate replies.
        </p>
      )}
      {fileError && (
        <p className="reply-composer__status reply-composer__status--failed" role="alert">
          {fileError}
        </p>
      )}

      <div className="reply-composer__actions">
        {onRetry && (status === "failed" || status === "unknown") && (
          <Button
            className="reply-composer__retry"
            onClick={() =>
              void onRetry(
                humanAgentConfirmationRequired && humanAgentConfirmed,
              )
            }
            disabled={
              status === "failed" &&
              (!eligibility.allowed ||
                (humanAgentConfirmationRequired && !humanAgentConfirmed))
            }
            type="button"
            variant="outline"
          >
            <RotateCw aria-hidden="true" size={15} />
            {retryLabel}
          </Button>
        )}
        <Button
          aria-label="Send reply"
          className="reply-composer__send"
          disabled={!canSend}
          type="submit"
        >
          <Send aria-hidden="true" size={15} />
          Send
        </Button>
      </div>
    </form>
  );
}

function formatFileSize(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}
