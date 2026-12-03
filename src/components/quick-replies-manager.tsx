import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Globe2, Pencil, Search, Zap } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import {
  createQuickReply,
  disableQuickReply,
  listQuickReplies,
  updateQuickReply,
} from '../lib/quick-replies-api';
import type { QuickReplyDto } from '../types/quick-replies';
import { Button } from './ui/button';
import { Select, SelectItem } from './ui/select';
import './quick-replies.css';

export function QuickRepliesManager() {
  const queryClient = useQueryClient();
  const titleInput = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<QuickReplyDto | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean } | null>(null);
  const query = useQuery({
    queryKey: ['quick-replies', 'library'],
    queryFn: () => listQuickReplies(),
  });
  const items = query.data?.items ?? [];
  const term = search.trim().toLocaleLowerCase();
  const visibleItems = items.filter((item) =>
    (status === 'all' || item.isEnabled === (status === 'enabled')) &&
    (item.title.toLocaleLowerCase().includes(term) || item.content.toLocaleLowerCase().includes(term)),
  );
  const saveMutation = useMutation({
    mutationFn: () => {
      const input = { title: title.trim(), content: content.trim() };
      return editing ? updateQuickReply(editing.id, input) : createQuickReply(input);
    },
    onSuccess: async () => {
      setFeedback({ message: editing ? 'Quick reply updated.' : 'Quick reply saved.' });
      resetEditor();
      await queryClient.invalidateQueries({ queryKey: ['quick-replies'] });
    },
    onError: () => setFeedback({ message: 'Quick reply could not be saved.', error: true }),
  });
  const toggleMutation = useMutation({
    mutationFn: (item: QuickReplyDto) => item.isEnabled
      ? disableQuickReply(item.id)
      : updateQuickReply(item.id, { isEnabled: true }),
    onSuccess: async (item) => {
      setFeedback({ message: item.isEnabled ? 'Quick reply enabled.' : 'Quick reply disabled.' });
      await queryClient.invalidateQueries({ queryKey: ['quick-replies'] });
    },
    onError: () => setFeedback({ message: 'Quick reply status could not be changed.', error: true }),
  });
  const busy = saveMutation.isPending || toggleMutation.isPending;

  function resetEditor() {
    setEditing(null);
    setTitle('');
    setContent('');
  }

  function edit(item: QuickReplyDto) {
    setEditing(item);
    setTitle(item.title);
    setContent(item.content);
    setFeedback(null);
    titleInput.current?.focus();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !title.trim() || !content.trim()) return;
    setFeedback(null);
    saveMutation.mutate();
  }

  return (
    <div className="quick-replies-manager">
      <form aria-labelledby="quick-reply-editor-title" className="quick-replies-manager__form" onSubmit={submit}>
        <header>
          <h2 id="quick-reply-editor-title">{editing ? 'Edit quick reply' : 'New quick reply'}</h2>
          <span className="quick-replies-manager__scope"><Globe2 aria-hidden="true" size={14} /> All active Pages</span>
        </header>
        <label className="form-field" htmlFor="quick-reply-title">
          <span>Title</span>
          <input id="quick-reply-title" ref={titleInput} maxLength={120} required
            disabled={busy} onChange={(event) => setTitle(event.target.value)} value={title} />
        </label>
        <div className="form-field">
          <label htmlFor="quick-reply-content">Reply text</label>
          <textarea id="quick-reply-content" maxLength={2000} required rows={5}
            disabled={busy} onChange={(event) => setContent(event.target.value)} value={content} />
        </div>
        <div className="quick-replies-manager__actions">
          <Button disabled={busy || !title.trim() || !content.trim()} type="submit">
            {saveMutation.isPending ? 'Saving…' : editing ? 'Save changes' : 'Add quick reply'}
          </Button>
          {editing && <Button disabled={busy} onClick={resetEditor} variant="ghost">Cancel</Button>}
        </div>
        {feedback && (
          <p className={feedback.error ? 'form-error' : 'quick-replies-manager__feedback'} role={feedback.error ? 'alert' : 'status'}>
            {feedback.message}
          </p>
        )}
      </form>

      <section aria-labelledby="quick-reply-library-title" className="quick-replies-manager__library">
        <header>
          <h2 id="quick-reply-library-title">Saved replies</h2>
          {query.isSuccess && <span className="quick-replies-manager__scope">{visibleItems.length} of {items.length}</span>}
        </header>
        <div className="quick-replies-manager__toolbar">
          <label className="quick-replies-manager__search">
            <Search aria-hidden="true" size={16} />
            <input aria-label="Search saved replies" placeholder="Search saved replies" type="search"
              onChange={(event) => setSearch(event.target.value)} value={search} />
          </label>
          <Select aria-label="Reply status" onValueChange={setStatus} value={status}>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="enabled">Enabled</SelectItem>
            <SelectItem value="disabled">Disabled</SelectItem>
          </Select>
        </div>
        {query.isPending ? (
          <p className="account-status-note" role="status">Loading quick replies…</p>
        ) : query.isError ? (
          <div role="alert">
            <p>Quick replies could not be loaded.</p>
            <Button onClick={() => void query.refetch()} variant="outline">Retry</Button>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="quick-replies-manager__empty">
            <Zap aria-hidden="true" size={20} />
            <p>{items.length ? 'No replies match your filters.' : 'No quick replies yet.'}</p>
          </div>
        ) : (
          <ul className="quick-replies-manager__list">
            {visibleItems.map((item) => (
              <li className="quick-replies-manager__item" key={item.id}>
                <header>
                  <h3>{item.title}</h3>
                  <span className={item.isEnabled ? 'status-pill status-pill--waiting' : 'status-pill status-pill--muted'}>
                    {item.isEnabled ? 'Enabled' : 'Disabled'}
                  </span>
                </header>
                <p>{item.content}</p>
                <div className="quick-replies-manager__actions">
                  <Button aria-label={`Edit ${item.title}`} disabled={busy} onClick={() => edit(item)} size="small" variant="outline">
                    <Pencil aria-hidden="true" size={14} /> Edit
                  </Button>
                  <Button aria-label={`${item.isEnabled ? 'Disable' : 'Enable'} ${item.title}`} disabled={busy}
                    onClick={() => { setFeedback(null); toggleMutation.mutate(item); }} size="small" variant="ghost">
                    {item.isEnabled ? 'Disable' : 'Enable'}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
