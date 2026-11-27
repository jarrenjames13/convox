import { Search } from 'lucide-react';
import { conversationListFixture } from '../mocks/fixtures';
import { Card } from './ui/card';

const STATUS_LABELS = {
  UNASSIGNED: 'Unassigned',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In progress',
  WAITING_CUSTOMER: 'Waiting on customer',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
} as const;

const stateClass = {
  UNASSIGNED: 'status-pill status-pill--needs-reply',
  ASSIGNED: 'status-pill status-pill--needs-reply',
  IN_PROGRESS: 'status-pill status-pill--needs-reply',
  WAITING_CUSTOMER: 'status-pill status-pill--waiting',
  RESOLVED: 'status-pill status-pill--waiting',
  CLOSED: 'status-pill status-pill--waiting',
} as const;

function formatTime(value: string | null) {
  if (!value) return 'No messages';
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}

export function InboxPreview() {
  return (
    <div className="route-screen inbox-screen">
      <header className="page-heading inbox-heading">
        <div>
          <p className="eyebrow">Workspace</p>
          <h1>My Inbox</h1>
          <p className="page-description">Your assigned conversations will be organized here.</p>
        </div>
        <span className="preview-badge">Sample data</span>
      </header>

      <Card className="inbox-preview-card">
        <div className="inbox-toolbar">
          <div>
            <h2>Assigned conversations</h2>
            <p>These synthetic rows preview the list while the inbox API contract is being built.</p>
          </div>
          <label className="preview-search">
            <Search aria-hidden="true" size={16} />
            <span className="sr-only">Search conversations (preview only)</span>
            <input aria-label="Search conversations (preview only)" disabled placeholder="Search" />
          </label>
        </div>
        <ul className="preview-conversation-list">
          {conversationListFixture.items.map((conversation) => (
            <li className="preview-conversation" key={conversation.id}>
              <div className="conversation-avatar" aria-hidden="true">
                {(conversation.contact.displayName || 'Facebook contact').slice(0, 2).toUpperCase()}
              </div>
              <div className="conversation-content">
                <div className="conversation-topline">
                  <strong>{conversation.contact.displayName || 'Facebook contact'}</strong>
                  <time>{formatTime(conversation.lastMessageAt)}</time>
                </div>
                <p>{conversation.messages.at(-1)?.content || 'No message preview'}</p>
                <div className="conversation-meta">
                  <span className="page-chip">{conversation.page.name}</span>
                  <span className={stateClass[conversation.status]}>{STATUS_LABELS[conversation.status]}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <p className="preview-disclaimer">No messages are sent or read from this preview.</p>
    </div>
  );
}
