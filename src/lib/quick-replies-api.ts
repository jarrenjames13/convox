import { apiRequest } from './api';
import type {
  CreateQuickReplyDto,
  QuickReplyDto,
  QuickReplyListDto,
  UpdateQuickReplyDto,
} from '../types/quick-replies';

export function listQuickReplies(pageId?: string) {
  const path = pageId ? `/pages/${encodeURIComponent(pageId)}/quick-replies` : '/quick-replies';
  return apiRequest<QuickReplyListDto>(path);
}

export function createQuickReply(input: CreateQuickReplyDto) {
  return apiRequest<QuickReplyDto>('/quick-replies', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateQuickReply(quickReplyId: string, input: UpdateQuickReplyDto) {
  return apiRequest<QuickReplyDto>(`/quick-replies/${encodeURIComponent(quickReplyId)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function disableQuickReply(quickReplyId: string) {
  return apiRequest<QuickReplyDto>(`/quick-replies/${encodeURIComponent(quickReplyId)}`, { method: 'DELETE' });
}
