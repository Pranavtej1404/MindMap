export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface NodeExtras {
  pin?: boolean;
  task?: { done: boolean };
  tag?: string;
  checklist?: ChecklistItem[];
  link?: string;
  showDesc?: boolean;
  /** Optional descriptions for outgoing cross-map links, keyed by target node ID */
  linkNotes?: Record<string, string>;
}

export interface MindNode {
  id: string;
  parentId: string | null;
  title: string;
  description: string;
  links: string[];
  extras: NodeExtras;
  sortOrder: number;
  updatedAt: number;
  deletedAt: number | null;
}

export type SyncStatus = 'local' | 'synced' | 'syncing' | 'offline' | 'error';

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export interface BackupPayload {
  app: 'mindmapper';
  version: 1;
  exportedAt: string;
  nodes: MindNode[];
}
