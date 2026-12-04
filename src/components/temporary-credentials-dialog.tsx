import { ScrollArea } from "./ui/scroll-area";
import { Check, Copy, ShieldCheck, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Button } from "./ui/button";

export interface TemporaryCredentials {
  username: string;
  temporaryPassword: string;
  signInUrl?: string | null;
}

export function TemporaryCredentialsDialog({
  credentials,
  eyebrow,
  title,
  description,
  dismissLabel,
  passwordLabel = "Temporary password",
  onClose,
}: {
  credentials: TemporaryCredentials;
  eyebrow: string;
  title: string;
  description: string;
  dismissLabel: string;
  passwordLabel?: string;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    const background = document.querySelector<HTMLElement>(
      ".app-layout, .public-layout",
    );
    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = "hidden";
    const wasInert = background?.inert ?? false;
    const previousAriaHidden = background
      ? background.getAttribute("aria-hidden")
      : null;
    if (background) {
      background.inert = true;
      background.setAttribute("aria-hidden", "true");
    }

    const focusable = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          "button:not([disabled]), a[href], input:not([disabled])",
        ) ?? [],
      );
    focusable()[0]?.focus({ preventScroll: true });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
      if (event.key !== "Tab") return;
      const controls = focusable();
      const first = controls[0];
      const last = controls[controls.length - 1];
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
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      root.style.overflow = previousOverflow;
      if (background) {
        background.inert = wasInert;
        if (previousAriaHidden === null) {
          background.removeAttribute("aria-hidden");
        } else {
          background.setAttribute("aria-hidden", previousAriaHidden);
        }
      }
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [onClose]);

  const signInLine = credentials.signInUrl ? `\nSign in: ${credentials.signInUrl}` : "";

  async function copyCredentials() {
    try {
      await navigator.clipboard.writeText(
        `Username: ${credentials.username}\n${passwordLabel}: ${credentials.temporaryPassword}${signInLine}`,
      );
      toast.success("Credentials copied");
    } catch {
      toast.error("Could not copy credentials. You can still copy each value from this dialog.");
    }
  }

  return createPortal(
    <div className="dialog-backdrop">
      <ScrollArea className="credential-dialog-scroll">
        <section
          aria-describedby="credential-dialog-description"
          aria-labelledby="credential-dialog-title"
          aria-modal="true"
          className="credential-dialog"
          ref={dialogRef}
          role="dialog"
          tabIndex={-1}
        >
          <div className="credential-dialog-heading">
            <span className="credential-dialog-icon" aria-hidden="true">
              <ShieldCheck size={22} />
            </span>
            <Button
              aria-label="Close credentials"
              className="credential-close"
              onClick={onClose}
              size="icon"
              variant="ghost"
            >
              <X aria-hidden="true" size={18} />
            </Button>
          </div>
          <p className="eyebrow">{eyebrow}</p>
          <h2 id="credential-dialog-title">{title}</h2>
          <p className="credential-warning" id="credential-dialog-description">
            {description}
          </p>
          <dl className="credential-values">
            <div>
              <dt>Username</dt>
              <dd><code>{credentials.username}</code></dd>
            </div>
            <div>
              <dt>{passwordLabel}</dt>
              <dd><code>{credentials.temporaryPassword}</code></dd>
            </div>
            {credentials.signInUrl && (
              <div>
                <dt>Sign-in link</dt>
                <dd>{credentials.signInUrl}</dd>
              </div>
            )}
          </dl>
          <div className="credential-actions">
            <Button
              aria-label={credentials.signInUrl ? "Copy login details" : "Copy username and password"}
              className="copy-credentials-button"
              onClick={copyCredentials}
              variant="outline"
            >
              <Copy aria-hidden="true" size={16} />
              Copy credentials
            </Button>
            <Button className="public-submit" onClick={onClose}>
              {dismissLabel} <Check aria-hidden="true" size={16} />
            </Button>
          </div>
        </section>
      </ScrollArea>
    </div>,
    document.body,
  );
}
