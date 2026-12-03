import { useDemoSession } from "../lib/session-context";
import { QuickRepliesManager } from "./quick-replies-manager";

export function QuickRepliesSettingsPage() {
  const { isDemo } = useDemoSession();

  return (
    <div className="route-screen">
      <header className="page-heading">
        <h1>Quick replies</h1>
        <p className="page-description">
          Save replies once and use them in the Inbox for every active Facebook Page.
        </p>
      </header>
      {isDemo ? (
        <p className="demo-action-notice" role="status">
          Sign in to manage your workspace’s shared quick replies.
        </p>
      ) : (
        <QuickRepliesManager />
      )}
    </div>
  );
}
