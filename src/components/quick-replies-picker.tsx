import { ScrollArea } from "./ui/scroll-area";
import { useQuery } from '@tanstack/react-query';
import { Zap } from 'lucide-react';
import { useId, useState } from 'react';
import { listQuickReplies } from '../lib/quick-replies-api';
import { Button } from './ui/button';
import './quick-replies.css';

export type QuickRepliesPickerProps = {
  pageId: string;
  isOpen: boolean;
  disabled?: boolean;
  onOpenChange: (open: boolean) => void;
  onDismiss: () => void;
  onSelect: (content: string) => void;
};

export function QuickRepliesPicker({
  pageId, isOpen, disabled, onOpenChange, onDismiss, onSelect,
}: QuickRepliesPickerProps) {
  const listId = useId();
  const [search, setSearch] = useState('');
  const query = useQuery({
    queryKey: ['quick-replies', 'page', pageId],
    queryFn: () => listQuickReplies(pageId),
    enabled: Boolean(pageId) && !disabled,
    staleTime: 30_000,
  });
  const term = search.trim().toLowerCase();
  const enabledReplies = (query.data?.items ?? []).filter((item) => item.isEnabled);
  const items = enabledReplies.filter(
    (item) => item.title.toLowerCase().includes(term) || item.content.toLowerCase().includes(term),
  );

  function close() {
    setSearch('');
    onOpenChange(false);
  }

  return (
    <div
      className="quick-replies-picker"
      onBlur={(event) => {
        if (isOpen && !event.currentTarget.contains(event.relatedTarget)) close();
      }}
      onKeyDown={(event) => {
        if (isOpen && event.key === 'Escape') {
          event.preventDefault();
          close();
          onDismiss();
        }
      }}
    >
      <Button
        aria-controls={isOpen ? listId : undefined}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label="Insert a saved reply"
        className="quick-replies-picker__trigger"
        disabled={disabled}
        onClick={() => isOpen ? close() : onOpenChange(true)}
        size="icon"
        title="Quick replies"
        type="button"
        variant="ghost"
      >
        <Zap aria-hidden="true" size={19} />
      </Button>

      {isOpen && (
        <div className="quick-replies-picker__list" id={listId}>
          <ScrollArea
            className="quick-replies-picker__scroll"
            viewportProps={{ role: "dialog", "aria-label": "Saved quick replies" }}
          >
            <input
              aria-label="Search quick replies"
              autoFocus
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                event.preventDefault();
                if (!items[0]) return;
                close();
                onSelect(items[0].content);
              }}
              placeholder="Search quick replies"
              type="search"
              value={search}
            />
            {items.length === 0 && (
              <p className="quick-replies-picker__status" role="status">
                {query.isPending ? 'Loading saved replies…'
                  : query.isError ? 'Saved replies are unavailable.'
                  : enabledReplies.length ? 'No quick replies match.'
                  : 'No quick replies are available.'}
              </p>
            )}
            {items.map((item) => (
              <Button
                className="quick-replies-picker__item"
                key={item.id}
                onClick={() => {
                  close();
                  onSelect(item.content);
                }}
                type="button"
                variant="ghost"
              >
                <strong>{item.title}</strong>
                <span>{item.content}</span>
              </Button>
            ))}
          </ScrollArea>
        </div>
      )}
    </div>
  );
}
