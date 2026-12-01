import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import {
  createPageQuickReply,
  disablePageQuickReply,
  listPageQuickReplies,
  updatePageQuickReply,
} from '../lib/quick-replies-api';
import type { PageQuickReplyDto } from '../types/quick-replies';
import { Button } from './ui/button';
import './quick-replies.css';

export type QuickRepliesManagerProps = {
  pageId: string;
};

export function QuickRepliesManager({ pageId }: QuickRepliesManagerProps) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const queryKey = ['page-quick-replies', pageId];
  const query = useQuery({
    queryKey,
    queryFn: () => listPageQuickReplies(pageId),
    enabled: Boolean(pageId),
  });
  const createMutation = useMutation({
    mutationFn: () => createPageQuickReply(pageId, { title: title.trim(), content: content.trim() }),
    onSuccess: async () => {
      setTitle('');
      setContent('');
      setFeedback('Quick reply saved.');
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: () => setFeedback('Quick reply could not be saved.'),
  });
  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: { title: string; content: string } }) =>
      updatePageQuickReply(pageId, id, input),
    onSuccess: async () => {
      setFeedback('Quick reply updated.');
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: () => setFeedback('Quick reply could not be updated.'),
  });
  const toggleMutation = useMutation({
    mutationFn: (item: PageQuickReplyDto) =>
      item.isEnabled
        ? disablePageQuickReply(pageId, item.id)
        : updatePageQuickReply(pageId, item.id, { isEnabled: true }),
    onSuccess: async (_item, original) => {
      setFeedback(original.isEnabled ? 'Quick reply disabled.' : 'Quick reply enabled.');
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: () => setFeedback('Quick reply status could not be changed.'),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setFeedback(null);
    createMutation.mutate();
  }

  return (
    <section aria-labelledby="quick-replies-title" className="quick-replies-manager">
      <header className="quick-replies-manager__header">
        <div>
          <p className="eyebrow">Page tools</p>
          <h2 id="quick-replies-title">Quick replies</h2>
          <p>Save Page-specific text that agents can insert into a reply draft.</p>
        </div>
      </header>

      <form className="quick-replies-manager__form" onSubmit={submit}>
        <label className="form-field" htmlFor="quick-reply-title">
          <span>Title</span>
          <input
            id="quick-reply-title"
            maxLength={120}
            onChange={(event) => setTitle(event.target.value)}
            required
            value={title}
          />
        </label>
        <label className="form-field" htmlFor="quick-reply-content">
          <span>Reply text</span>
          <textarea
            id="quick-reply-content"
            maxLength={2000}
            onChange={(event) => setContent(event.target.value)}
            required
            rows={3}
            value={content}
          />
        </label>
        <Button disabled={createMutation.isPending} type="submit">
          {createMutation.isPending ? 'Saving…' : 'Add quick reply'}
        </Button>
      </form>

      {feedback && <p className="quick-replies-manager__feedback" role="status">{feedback}</p>}
      {query.isPending ? (
        <p role="status">Loading quick replies…</p>
      ) : query.isError ? (
        <div role="alert">
          <p>Quick replies could not be loaded.</p>
          <Button onClick={() => void query.refetch()} variant="outline">Retry</Button>
        </div>
      ) : query.data.items.length === 0 ? (
        <p>No quick replies are saved for this Page.</p>
      ) : (
        <ul className="quick-replies-manager__list">
          {query.data.items.map((item) => (
            <QuickReplyRow
              item={item}
              key={item.id}
              onSave={(input) => updateMutation.mutate({ id: item.id, input })}
              onToggle={() => toggleMutation.mutate(item)}
              pending={
                (updateMutation.isPending && updateMutation.variables?.id === item.id) ||
                (toggleMutation.isPending && toggleMutation.variables?.id === item.id)
              }
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function QuickReplyRow({
  item,
  onSave,
  onToggle,
  pending,
}: {
  item: PageQuickReplyDto;
  onSave: (input: { title: string; content: string }) => void;
  onToggle: () => void;
  pending: boolean;
}) {
  const [title, setTitle] = useState(item.title);
  const [content, setContent] = useState(item.content);
  const isChanged = title.trim() !== item.title || content.trim() !== item.content;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || !content.trim() || !isChanged) return;
    onSave({ title: title.trim(), content: content.trim() });
  }

  return (
    <li className="quick-replies-manager__item">
      <form onSubmit={save}>
        <label className="form-field" htmlFor={`quick-reply-title-${item.id}`}>
          <span>Title</span>
          <input
            id={`quick-reply-title-${item.id}`}
            maxLength={120}
            onChange={(event) => setTitle(event.target.value)}
            required
            value={title}
          />
        </label>
        <label className="form-field" htmlFor={`quick-reply-content-${item.id}`}>
          <span>Reply text</span>
          <textarea
            id={`quick-reply-content-${item.id}`}
            maxLength={2000}
            onChange={(event) => setContent(event.target.value)}
            required
            rows={3}
            value={content}
          />
        </label>
        <div className="quick-replies-manager__item-actions">
          <span className={item.isEnabled ? 'status-pill status-pill--waiting' : 'status-pill status-pill--muted'}>
            {item.isEnabled ? 'Enabled' : 'Disabled'}
          </span>
          <Button disabled={!isChanged || pending} type="submit" variant="outline">
            Save changes
          </Button>
          <Button disabled={pending} onClick={onToggle} type="button" variant="ghost">
            {item.isEnabled ? 'Disable' : 'Enable'}
          </Button>
        </div>
      </form>
    </li>
  );
}
