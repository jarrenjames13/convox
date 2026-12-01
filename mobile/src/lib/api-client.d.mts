export class ApiError extends Error {
  status: number;
  code: string | null;
  constructor(message: string, status: number, code?: string | null);
}

export class ConvoxApiClient {
  constructor(options: {
    baseUrl: string;
    storage: {
      getItemAsync(key: string): Promise<string | null>;
      setItemAsync(key: string, value: string): Promise<void>;
      deleteItemAsync(key: string): Promise<void>;
    };
    fetchImpl?: typeof fetch;
  });
  setSessionExpiredHandler(handler: (() => void) | null): void;
  setSession(session: unknown): Promise<unknown>;
  clearSession(): Promise<void>;
  restoreSession(): Promise<unknown | null>;
  login(identifier: string, password: string): Promise<unknown>;
  completeOnboarding(input: Record<string, unknown>): Promise<unknown>;
  logout(): Promise<void>;
  getUser(): Promise<{ user: any }>;
  getUpdatePolicy(channel?: string): Promise<any>;
  getInboxPages(): Promise<any>;
  listConversations(pageId?: string): Promise<any>;
  getConversation(id: string): Promise<any>;
  getMessages(id: string): Promise<any>;
  getReplyEligibility(id: string): Promise<any>;
  sendReply(id: string, text: string, requestId: string): Promise<any>;
  getAttempt(id: string, requestId: string): Promise<any>;
  absoluteUrl(path: string): string;
}
