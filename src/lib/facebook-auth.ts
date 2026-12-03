import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  exchangeFacebookSessionTicket,
  startFacebookLink,
  startFacebookLogin,
} from "./api";
import { useSession } from "./session-context";

export type FacebookAuthIntent = "login" | "link";

type FacebookOAuthStart = {
  authorizationUrl: string;
  callbackOrigin: string;
};

type ActivePopup = {
  intent: FacebookAuthIntent;
  popup: Window;
  callbackOrigin: string | null;
};

type FacebookPopupError = {
  type: "convox-facebook-error";
  intent: FacebookAuthIntent;
  code: "oauth_failed" | "invalid_state" | "account_unavailable" | "link_conflict";
};

const genericError: Record<FacebookAuthIntent, string> = {
  login: "Facebook sign-in could not be completed. Try again or use your Convox username and password.",
  link: "Facebook linking could not be completed. Try again.",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isLocalhost(hostname: string) {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

function parseCallbackOrigin(value: string): string {
  const url = new URL(value);
  const localHttp = url.protocol === "http:" && isLocalhost(url.hostname);
  if (
    (url.protocol !== "https:" && !localHttp) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("Invalid callback origin.");
  }
  return url.origin;
}

function parseAuthorizationUrl(value: string): string {
  const url = new URL(value);
  const isFacebookHost =
    url.hostname === "facebook.com" || url.hostname.endsWith(".facebook.com");
  if (url.protocol !== "https:" || !isFacebookHost || url.username || url.password) {
    throw new Error("Invalid authorization URL.");
  }
  return url.toString();
}

function isFacebookPopupError(
  value: unknown,
  intent: FacebookAuthIntent,
): value is FacebookPopupError {
  if (!isRecord(value) || value.type !== "convox-facebook-error" || value.intent !== intent) {
    return false;
  }
  return (
    value.code === "oauth_failed" ||
    value.code === "invalid_state" ||
    value.code === "account_unavailable" ||
    value.code === "link_conflict"
  );
}

function popupFeatures() {
  const width = 600;
  const height = 720;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
  return `popup=yes,width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`;
}

export function useFacebookAuthFlow() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { startSession, demoRoleControls } = useSession();
  const activePopup = useRef<ActivePopup | null>(null);
  const pendingIntentRef = useRef<FacebookAuthIntent | null>(null);
  const [pendingIntent, setPendingIntent] = useState<FacebookAuthIntent | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const clearPopup = useCallback((close: boolean) => {
    const current = activePopup.current;
    activePopup.current = null;
    if (close && current && !current.popup.closed) current.popup.close();
  }, []);

  const finish = useCallback(() => {
    clearPopup(true);
    pendingIntentRef.current = null;
    setPendingIntent(null);
  }, [clearPopup]);

  const start = useCallback(async (intent: FacebookAuthIntent) => {
    setError("");
    setNotice("");
    if (pendingIntentRef.current) return;
    if (intent === "link" && demoRoleControls) {
      setError("Facebook linking is unavailable in the sample workspace.");
      return;
    }

    // Open synchronously from the click handler so popup blockers do not reject it.
    const popup = window.open("about:blank", `convox-facebook-${intent}`, popupFeatures());
    if (!popup) {
      setError("Your browser blocked the Facebook sign-in window. Allow popups for Convox and try again.");
      return;
    }

    const initialFlow: ActivePopup = {
      intent,
      popup,
      callbackOrigin: null,
    };
    activePopup.current = initialFlow;
    pendingIntentRef.current = intent;
    setPendingIntent(intent);

    try {
      const result: FacebookOAuthStart =
        intent === "login" ? await startFacebookLogin() : await startFacebookLink();
      const callbackOrigin = parseCallbackOrigin(result.callbackOrigin);
      const authorizationUrl = parseAuthorizationUrl(result.authorizationUrl);
      if (popup.closed) throw new Error("The popup was closed.");
      activePopup.current = { ...initialFlow, callbackOrigin };
      popup.location.replace(authorizationUrl);
    } catch {
      finish();
      setError(genericError[intent]);
    }
  }, [demoRoleControls, finish]);

  useEffect(() => {
    function handleMessage(event: MessageEvent<unknown>) {
      const current = activePopup.current;
      if (
        !current ||
        !current.callbackOrigin ||
        event.source !== current.popup ||
        event.origin !== current.callbackOrigin
      ) {
        return;
      }

      const { intent } = current;
      if (isFacebookPopupError(event.data, intent)) {
        finish();
        setError(genericError[intent]);
        return;
      }

      if (
        intent === "link" &&
        isRecord(event.data) &&
        event.data.type === "convox-facebook-link" &&
        event.data.success === true
      ) {
        clearPopup(true);
        pendingIntentRef.current = null;
        setPendingIntent(null);
        setNotice("Facebook account linked. You can now use it to sign in to Convox.");
        void queryClient.invalidateQueries({ queryKey: ["facebook-link-status"] });
        return;
      }

      if (
        intent === "login" &&
        isRecord(event.data) &&
        event.data.type === "convox-facebook-login" &&
        typeof event.data.ticket === "string" &&
        event.data.ticket.length > 0 &&
        event.data.ticket.length <= 4096
      ) {
        const ticket = event.data.ticket;
        clearPopup(true);
        void exchangeFacebookSessionTicket({ ticket })
          .then((session) => {
            startSession(session);
            pendingIntentRef.current = null;
            setPendingIntent(null);
            navigate(session.user.mustChangePassword ? "/onboarding" : "/inbox", {
              replace: true,
            });
          })
          .catch(() => {
            pendingIntentRef.current = null;
            setPendingIntent(null);
            setError(genericError.login);
          });
      }
    }

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [clearPopup, finish, navigate, queryClient, startSession]);

  useEffect(() => {
    if (!pendingIntent) return;
    const interval = window.setInterval(() => {
      const current = activePopup.current;
      if (!current?.popup.closed) return;
      finish();
      setError(genericError[current.intent]);
    }, 300);
    return () => window.clearInterval(interval);
  }, [finish, pendingIntent]);

  useEffect(() => () => clearPopup(true), [clearPopup]);

  return {
    pendingIntent,
    error,
    notice,
    startLogin: () => start("login"),
    startLink: () => start("link"),
    clearMessages: () => {
      setError("");
      setNotice("");
    },
  };
}
