import { PageMembershipManager } from "./page-membership-manager";

export function TeamPage() {
  return (
    <div className="route-screen">
      <header className="page-heading">
        <p className="eyebrow">Administration</p>
        <h1>Team &amp; Routing</h1>
        <p className="page-description">Manage Page access and how many active conversations each agent can receive.</p>
      </header>
      <PageMembershipManager />
    </div>
  );
}
