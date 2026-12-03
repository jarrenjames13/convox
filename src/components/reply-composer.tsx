import { LoaderCircle, Paperclip, Plus, RotateCw, Send, Smile, X, Zap } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "./ui/button";
import { EmojiPicker } from "./emoji-picker";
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
  sendBlocked?: boolean;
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
  eligibility,
  draft,
  selectedFile,
  onDraftChange,
  onFileChange,
  onSend,
  status,
  statusMessage,
  sendBlocked,
  onRetry,
}: ReplyComposerProps) {
  const textareaId = useId();
  const emojiPickerId = useId();
  const emojiControlRef = useRef<HTMLDivElement>(null);
  const emojiTriggerRef = useRef<HTMLButtonElement>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);

  useEffect(() => {
    if (!emojiOpen) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !emojiControlRef.current?.contains(event.target)) {
        setEmojiOpen(false);
      }
    }
    function closeOnEscape(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setEmojiOpen(false);
      emojiTriggerRef.current?.focus();
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape, true);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape, true);
    };
  }, [emojiOpen]);
  const toolsId = useId();
  const toolsRef = useRef<HTMLDivElement>(null);
  const toolsTriggerRef = useRef<HTMLButtonElement>(null);
  const firstToolRef = useRef<HTMLButtonElement>(null);
  const [toolsOpen, setToolsOpen] = useState(false);

  useLayoutEffect(() => {
    if (toolsOpen) firstToolRef.current?.focus();
  }, [toolsOpen]);

  useEffect(() => {
    if (!toolsOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !toolsRef.current?.contains(event.target)) {
        setToolsOpen(false);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [toolsOpen]);

  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const eligibilityId = useId();
  const separateMessageId = useId();
  const statusId = useId();
  const humanAgentConfirmationId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [quickRepliesOpen, setQuickRepliesOpen] = useState(false);
  const [humanAgentConfirmed, setHumanAgentConfirmed] = useState(false);
  const humanAgentConfirmationRequired =
    eligibility.humanAgentConfirmationRequired === true;
  const eligibilityMessage = eligibility.reason?.trim();
  const windowExpired = !eligibility.allowed && /Messenger reply window has expired/i.test(eligibilityMessage ?? "");
  const visibleStatusMessage =
    statusMessage?.trim() || DEFAULT_STATUS_MESSAGES[status] || "";
  const cannotCombineTextAndFile = Boolean(selectedFile && draft.trim());
  const canSend =
    !sendBlocked &&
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

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    function resize(input: HTMLTextAreaElement) {
      input.style.height = "auto";
      input.style.height = `${input.scrollHeight + input.offsetHeight - input.clientHeight}px`;
    }
    resize(textarea);
    let width = textarea.clientWidth;
    const observer = new ResizeObserver(() => {
      if (textarea.clientWidth === width) return;
      resize(textarea);
      width = textarea.clientWidth;
    });
    observer.observe(textarea);
    return () => observer.disconnect();
  }, [draft]);

  function sendReply() {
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

  function insertEmoji(emoji: string) {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? draft.length;
    const end = textarea?.selectionEnd ?? start;
    handleDraftChange(draft.slice(0, start) + emoji + draft.slice(end));
    setEmojiOpen(false);
    requestAnimationFrame(() => {
      if (!textarea?.isConnected) return;
      textarea.focus();
      textarea.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  }

  function handleDraftKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "/" && !draft) {
      event.preventDefault();
      setEmojiOpen(false);
      setQuickRepliesOpen(true);
    } else if (event.key === "Enter" && !event.shiftKey && !window.matchMedia("(pointer: coarse)").matches) {
      event.preventDefault();
      if (!event.repeat) sendReply();
    }
  }

  function attachFiles(files: FileList) {
    if (files.length > 1) {
      setFileError("Attach one file per reply.");
      return;
    }
    if (files[0]) handleFileChange(files[0]);
  }

  const retryLabel = status === "unknown" ? "Check status" : "Retry";
  const showRetry = onRetry && (status === "failed" || status === "unknown");
  const showHumanAgentConfirmation =
    humanAgentConfirmationRequired && status !== "unknown" && status !== "pending";

  return (
    <div
      aria-busy={status === "pending"}
      className="reply-composer"
      onDragOver={(event) => {
        if (windowExpired || !event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        if (windowExpired) return;
        attachFiles(event.dataTransfer.files);
      }}
    >
      <div className="reply-composer__row" data-compact={Boolean(draft.length || toolsOpen)}>
        <input
          accept=".jpg,.jpeg,.png,.gif,.mp4,.mp3,.pdf,.docx,image/jpeg,image/png,image/gif,video/mp4,audio/mpeg,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          aria-label="Attach media"
          className="reply-composer__file-input"
          id={fileInputId}
          onChange={(event) => {
            handleFileChange(event.currentTarget.files?.[0] ?? null);
            event.currentTarget.value = "";
          }}
          ref={fileInputRef}
          tabIndex={-1}
          type="file"
        />
        <div
          className="reply-composer__tools"
          ref={toolsRef}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setToolsOpen(false);
          }}
          onKeyDown={(event) => {
            if (!toolsOpen || event.key !== "Escape") return;
            event.preventDefault();
            setToolsOpen(false);
            toolsTriggerRef.current?.focus();
          }}
        >
          <Button
            disabled={windowExpired}
            aria-label="Message tools"
            aria-controls={toolsOpen ? toolsId : undefined}
            aria-expanded={toolsOpen}
            className="reply-composer__tools-trigger"
            onClick={() => {
              setQuickRepliesOpen(false);
              setEmojiOpen(false);
              setToolsOpen(!toolsOpen);
            }}
            ref={toolsTriggerRef}
            size="icon"
            variant="ghost"
          >
            {toolsOpen ? <X aria-hidden="true" size={19} /> : <Plus aria-hidden="true" size={19} />}
          </Button>
          {!windowExpired && toolsOpen && (
            <div className="reply-composer__tools-popup" id={toolsId} role="group" aria-label="Message tools">
              <Button
                onClick={() => {
                  toolsTriggerRef.current?.focus();
                  setToolsOpen(false);
                  fileInputRef.current?.click();
                }}
                ref={firstToolRef}
                variant="ghost"
              >
                <Paperclip aria-hidden="true" size={18} /> Attach media
              </Button>
              <Button
                onClick={() => {
                  setToolsOpen(false);
                  setQuickRepliesOpen(true);
                }}
                variant="ghost"
              >
                <Zap aria-hidden="true" size={18} /> Quick replies
              </Button>
            </div>
          )}
        </div>
        <Button
          disabled={windowExpired}
          aria-label="Attach a file"
          className="reply-composer__attachment-picker"
          onClick={() => fileInputRef.current?.click()}
          size="icon"
          title="Attach media"
          variant="ghost"
        >
          <Paperclip aria-hidden="true" size={19} />
        </Button>
        <QuickRepliesPicker
          isOpen={!windowExpired && quickRepliesOpen}
          disabled={windowExpired}
          onOpenChange={(open) => {
            if (open) setEmojiOpen(false);
            setQuickRepliesOpen(open);
          }}
          onDismiss={() => textareaRef.current?.focus()}
          onSelect={(content) => {
            handleDraftChange(draft.trim() ? `${draft.trimEnd()}\n${content}` : content);
            textareaRef.current?.focus();
          }}
          pageId={pageId}
        />
        <div className="reply-composer__editor">
          <label className="sr-only" htmlFor={textareaId}>Reply message</label>
          <textarea
            aria-describedby={describedBy || undefined}
            autoComplete="off"
            disabled={windowExpired}
            className="reply-composer__input"
            id={textareaId}
            onChange={(event) => handleDraftChange(event.target.value)}
            onKeyDown={handleDraftKeyDown}
            onPaste={(event) => {
              if (!event.clipboardData.files.length) return;
              if (!event.clipboardData.getData("text/plain")) event.preventDefault();
              attachFiles(event.clipboardData.files);
            }}
            placeholder={windowExpired ? "24-hour reply window expired" : "Write a reply…"}
            ref={textareaRef}
            rows={1}
            value={draft}
          />
          <div className="reply-emoji-control" ref={emojiControlRef}>
            <Button
              aria-controls={emojiOpen ? emojiPickerId : undefined}
              aria-expanded={emojiOpen}
              aria-haspopup="dialog"
              aria-label="Choose emoji"
              disabled={windowExpired}
              className="reply-emoji-trigger"
              onClick={() => {
                setQuickRepliesOpen(false);
                setEmojiOpen((open) => !open);
              }}
              ref={emojiTriggerRef}
              size="icon"
              title="Choose emoji"
              variant="ghost"
            >
              <Smile aria-hidden="true" size={19} />
            </Button>
            {!windowExpired && emojiOpen && <EmojiPicker id={emojiPickerId} onSelect={insertEmoji} />}
          </div>
        </div>
        <Button
          aria-label="Send reply"
          className="reply-composer__send"
          disabled={!canSend}
          size="icon"
          title="Send reply"
          onClick={sendReply}
          type="button"
        >
          <Send aria-hidden="true" size={18} />
        </Button>
      </div>
      {!visibleStatusMessage && !showHumanAgentConfirmation && (
        <p className="reply-composer__hint">
          Enter to send · Shift+Enter for a new line · / for quick replies · Attach, drop, or paste a file (up to 25 MB)
        </p>
      )}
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

      {(visibleStatusMessage || showRetry) && (
        <div className="reply-composer__feedback">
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
          {showRetry && (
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
        </div>
      )}

      {!eligibility.allowed && eligibilityMessage && (
        <p className="reply-composer__eligibility" id={eligibilityId}>
          {eligibilityMessage}
          {windowExpired && " A new customer message reopens the standard reply window."}
        </p>
      )}

      {showHumanAgentConfirmation && (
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
          <span><strong>Human Agent</strong> · I confirm this is a manual, non-promotional support reply.</span>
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

    </div>
  );
}

function formatFileSize(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}
