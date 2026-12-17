export interface CrimeGptUiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt?: string;
  updatedAt?: string;
  sql?: string | null;
  rowCount?: number;
  rows?: Record<string, unknown>[];
  truncated?: boolean;
  cannotAnswer?: boolean;
  model?: string;
  followUps?: string[];
  error?: string;
}

export interface CrimeGptUiSession {
  id: string;
  title: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  messages: CrimeGptUiMessage[];
}
