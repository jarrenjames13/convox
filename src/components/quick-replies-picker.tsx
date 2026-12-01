import { useQuery } from '@tanstack/react-query';
import { MessageSquareText } from 'lucide-react';
import { useState } from 'react';
import { listPageQuickReplies } from '../lib/quick-replies-api';
import { Button } from './ui/button';
import './quick-replies.css';

export type QuickRepliesPickerProps = {
  pageId: string;
  onSelect: (content: string) => void;
};

export function QuickRepliesPicker({ pageId, onSelect }: QuickRepliesPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const query = useQuery({
    queryKey: ['page-quick-replies', pageId],
    queryFn: () => listPageQuickReplies(pageId),
    enabled: Boolean(pageId),
    staleTime: 30_000,
  });
  const items = query.data?.items ?? [];

  if (query.isSuccess && items.length === 0) return null;

  return (
    <div className="quick-replies-picker">
      <Button
        aria-controls="quick-replies-list"
        aria-expanded={isOpen}
        aria-label="Insert a saved reply"
        className="quick-replies-picker__trigger"
        disabled={query.isPending || query.isError}
        onClick={() => setIsOpen((open) => !open)}
        type="button"
        variant="outline"
      >
        <MessageSquareText aria-hidden="true" size={15} />
        Quick replies
      </Button>

      {query.isPending && (
        <span className="quick-replies-picker__status" role="status">
          Loading saved replies…
        </span>
      )}
      {query.isError && (
        <span className="quick-replies-picker__status" role="status">
          Saved replies are unavailable.
        </span>
      )}
      {isOpen && items.length > 0 && (
        <div
          aria-label="Saved quick replies"
          className="quick-replies-picker__list"
          id="quick-replies-list"
          role="group"
        >
          {items.map((item) => (
            <Button
              className="quick-replies-picker__item"
              key={item.id}
              onClick={() => {
                onSelect(item.content);
                setIsOpen(false);
              }}
              type="button"
              variant="ghost"
            >
              <strong>{item.title}</strong>
              <span>{item.content}</span>
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
