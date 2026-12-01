import { apiUrl, getAccessToken } from './api';
import type {
  CreatePageQuickReplyDto,
  PageQuickReplyDto,
  PageQuickReplyListDto,
  UpdatePageQuickReplyDto,
} from '../types/quick-replies';

export class QuickRepliesApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'QuickRepliesApiError';
  }
}

export function listPageQuickReplies(pageId: string) {
  return request<PageQuickReplyListDto>(
    `/pages/${encodeURIComponent(pageId)}/quick-replies`,
  );
}

export function createPageQuickReply(
  pageId: string,
  input: CreatePageQuickReplyDto,
) {
  return request<PageQuickReplyDto>(
    `/pages/${encodeURIComponent(pageId)}/quick-replies`,
    { method: 'POST', body: JSON.stringify(input) },
  );
}

export function updatePageQuickReply(
  pageId: string,
  quickReplyId: string,
  input: UpdatePageQuickReplyDto,
) {
  return request<PageQuickReplyDto>(
    `/pages/${encodeURIComponent(pageId)}/quick-replies/${encodeURIComponent(quickReplyId)}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
}

export function disablePageQuickReply(pageId: string, quickReplyId: string) {
  return request<PageQuickReplyDto>(
    `/pages/${encodeURIComponent(pageId)}/quick-replies/${encodeURIComponent(quickReplyId)}`,
    { method: 'DELETE' },
  );
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const accessToken = getAccessToken();
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

  const response = await fetch(apiUrl(path), {
    ...init,
    headers,
    credentials: 'include',
    cache: 'no-store',
  });
  if (!response.ok) {
    const envelope = (await response.json().catch(() => null)) as
      | { error?: { message?: string } }
      | null;
    throw new QuickRepliesApiError(
      envelope?.error?.message || `The request failed (${response.status}).`,
      response.status,
    );
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
