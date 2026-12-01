import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { getFacebookPages } from "../lib/api";
import { useDemoSession } from "../lib/session-context";
import { QuickRepliesManager } from "./quick-replies-manager";
import { Button } from "./ui/button";
import { Card } from "./ui/card";

export function QuickRepliesSettingsPage() {
  const { isDemo } = useDemoSession();
  const [selectedPageId, setSelectedPageId] = useState("");
  const pagesQuery = useQuery({
    queryKey: ["facebook-pages"],
    queryFn: getFacebookPages,
    enabled: !isDemo,
  });
  const pages = pagesQuery.data ?? [];
  const selectedPage = pages.find((page) => page.id === selectedPageId) ?? pages[0];

  return (
    <div className="route-screen">
      <header className="page-heading">
        <p className="eyebrow">Administration</p>
        <h1>Quick replies</h1>
        <p className="page-description">
          Create and update text snippets for a specific Facebook Page. Agents can insert enabled replies into their drafts.
        </p>
      </header>

      {isDemo ? (
        <p className="demo-action-notice" role="status">
          Preview mode. Sign in with an Admin or Super Admin account to manage Page quick replies.
        </p>
      ) : pagesQuery.isPending ? (
        <p className="account-status-note" role="status">Loading Facebook Pages…</p>
      ) : pagesQuery.isError ? (
        <Card as="section" aria-label="Page selection error">
          <p className="form-error" role="alert">Facebook Pages could not be loaded.</p>
          <Button onClick={() => void pagesQuery.refetch()} variant="outline">Retry</Button>
        </Card>
      ) : pages.length === 0 ? (
        <Card as="section">
          <p className="account-status-note">No Facebook Pages are available for quick replies.</p>
        </Card>
      ) : (
        <>
          <Card as="section" aria-labelledby="quick-reply-page-heading">
            <label className="form-field" htmlFor="quick-reply-page-select">
              <span id="quick-reply-page-heading">Facebook Page</span>
              <select
                id="quick-reply-page-select"
                onChange={(event) => setSelectedPageId(event.target.value)}
                value={selectedPage?.id ?? ""}
              >
                {pages.map((page) => (
                  <option key={page.id} value={page.id}>{page.name}</option>
                ))}
              </select>
            </label>
          </Card>
          {selectedPage && <QuickRepliesManager key={selectedPage.id} pageId={selectedPage.id} />}
        </>
      )}
    </div>
  );
}
