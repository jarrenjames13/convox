export interface QuickReplyDto {
  id: string;
  pageId: string | null;
  title: string;
  content: string;
  isEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface QuickReplyListDto {
  items: QuickReplyDto[];
}

export interface CreateQuickReplyDto {
  title: string;
  content: string;
}

export interface UpdateQuickReplyDto {
  title?: string;
  content?: string;
  isEnabled?: boolean;
}
