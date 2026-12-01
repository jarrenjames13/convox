export interface PageQuickReplyDto {
  id: string;
  pageId: string;
  title: string;
  content: string;
  isEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PageQuickReplyListDto {
  items: PageQuickReplyDto[];
}

export interface CreatePageQuickReplyDto {
  title: string;
  content: string;
}

export interface UpdatePageQuickReplyDto {
  title?: string;
  content?: string;
  isEnabled?: boolean;
}
