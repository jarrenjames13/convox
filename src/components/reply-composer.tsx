import { LoaderCircle, RotateCw, Send } from "lucide-react";
import { useId, type FormEvent } from "react";
import { Button } from "./ui/button";
import "./reply-composer.css";

export type ReplyStatus = "idle" | "pending" | "sent" | "failed" | "unknown";

export type ReplyEligibility = {
  allowed: boolean;
  reason: string | null;
};

export type ReplyComposerProps = {
  pageName: string;
  eligibility: ReplyEligibility;
  draft: string;
  onDraftChange: (draft: string) => void;
  onSend: (draft: string) => void | Promise<void>;
  status: ReplyStatus;
  statusMessage?: string | null;
  onRetry?: () => void | Promise<void>;
};

const DEFAULT_STATUS_MESSAGES: Partial<Record<ReplyStatus, string>> = {
  pending: "Sending reply…",
  sent: "Reply sent.",
  failed: "Reply failed. Your draft is still available.",
  unknown:
    "We couldn't confirm whether your reply was sent. Check its status before sending again.",
};

export function ReplyComposer({
  pageName,
  eligibility,
  draft,
  onDraftChange,
  onSend,
  status,
  statusMessage,
  onRetry,
}: ReplyComposerProps) {
  const textareaId = useId();
  const eligibilityId = useId();
  const statusId = useId();
  const eligibilityMessage = eligibility.reason?.trim();
  const visibleStatusMessage =
    statusMessage?.trim() || DEFAULT_STATUS_MESSAGES[status] || "";
  const canSend =
    eligibility.allowed &&
    draft.trim().length > 0 &&
    status !== "pending" &&
    status !== "unknown";
  const describedBy = [
    !eligibility.allowed && eligibilityMessage ? eligibilityId : null,
    visibleStatusMessage ? statusId : null,
  ]
    .filter(Boolean)
    .join(" ");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSend) return;
    void onSend(draft);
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
      </div>

      <label className="sr-only" htmlFor={textareaId}>
        Reply message
      </label>
      <textarea
        aria-describedby={describedBy || undefined}
        autoComplete="off"
        className="reply-composer__input"
        id={textareaId}
        onChange={(event) => onDraftChange(event.target.value)}
        placeholder="Write a reply…"
        value={draft}
      />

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

      <div className="reply-composer__actions">
        {onRetry && (status === "failed" || status === "unknown") && (
          <Button
            className="reply-composer__retry"
            onClick={() => void onRetry()}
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
