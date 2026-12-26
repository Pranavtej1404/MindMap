import { createStarterNodes, ROOT_ID } from './defaultData';
import type { BackupPayload, MindNode, SupabaseConfig } from './types';

const NODES_KEY = 'mindmapper.nodes.v1';
const EXPANDED_KEY = 'mindmapper.expanded.v1';
const PENDING_KEY = 'mindmapper.pending.v1';
const SUPABASE_KEY = 'mindmapper.supabase.v1';

export function loadLocalNodes(): Record<string, MindNode> {
  try {
    const raw = localStorage.getItem(NODES_KEY);
    if (!raw) return createStarterNodes();
    const parsed = JSON.parse(raw) as Record<string, MindNode>;
    if (!parsed || typeof parsed !== 'object' || !parsed[ROOT_ID]) {
      return createStarterNodes();
    }
    return parsed;
  } catch {
    return createStarterNodes();
  }
}

export function saveLocalNodes(nodes: Record<string, MindNode>): void {
  try {
    localStorage.setItem(NODES_KEY, JSON.stringify(nodes));
  } catch {
    // Storage quota exceeded or blocked
  }
}

export function loadExpandedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(EXPANDED_KEY);
    if (!raw) return new Set([ROOT_ID, 'projects', 'learning']);
    const list = JSON.parse(raw) as string[];
    const set = new Set(Array.isArray(list) ? list : [ROOT_ID]);
    set.add(ROOT_ID);
    return set;
  } catch {
    return new Set([ROOT_ID, 'projects', 'learning']);
  }
}

export function saveExpandedIds(ids: Set<string>): void {
  try {
    localStorage.setItem(EXPANDED_KEY, JSON.stringify(Array.from(ids)));
  } catch {
    // ignore
  }
}

export function loadPendingIds(): Set<string> {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

export function savePendingIds(ids: Set<string>): void {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(Array.from(ids)));
  } catch {
    // ignore
  }
}

export function loadSupabaseConfig(): SupabaseConfig | null {
  const envUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();
  if (envUrl && envKey) {
    return { url: envUrl, anonKey: envKey };
  }
  try {
    const raw = localStorage.getItem(SUPABASE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SupabaseConfig;
    if (parsed?.url?.trim() && parsed?.anonKey?.trim()) {
      return { url: parsed.url.trim(), anonKey: parsed.anonKey.trim() };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveSupabaseConfig(cfg: SupabaseConfig | null): void {
  try {
    if (!cfg || !cfg.url.trim() || !cfg.anonKey.trim()) {
      localStorage.removeItem(SUPABASE_KEY);
    } else {
      localStorage.setItem(
        SUPABASE_KEY,
        JSON.stringify({ url: cfg.url.trim(), anonKey: cfg.anonKey.trim() })
      );
    }
  } catch {
    // ignore
  }
}

export function hasEnvSupabaseConfig(): boolean {
  const envUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();
  return Boolean(envUrl && envKey);
}

export function buildBackupPayload(nodes: Record<string, MindNode>): BackupPayload {
  return {
    app: 'mindmapper',
    version: 1,
    exportedAt: new Date().toISOString(),
    nodes: Object.values(nodes).filter((n) => !n.deletedAt),
  };
}

export function downloadBackupJson(nodes: Record<string, MindNode>): void {
  const payload = buildBackupPayload(nodes);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const date = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `mindmapper-backup-${date}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseBackupJson(rawText: string): Record<string, MindNode> | null {
  try {
    const parsed = JSON.parse(rawText) as Partial<BackupPayload>;
    if (!parsed || !Array.isArray(parsed.nodes)) return null;
    const now = Date.now();
    const record: Record<string, MindNode> = {};
    for (const n of parsed.nodes) {
      if (!n || typeof n.id !== 'string' || typeof n.title !== 'string') continue;
      record[n.id] = {
        id: n.id,
        parentId: n.parentId ?? null,
        title: n.title,
        description: typeof n.description === 'string' ? n.description : '',
        links: Array.isArray(n.links) ? n.links : [],
        extras: n.extras && typeof n.extras === 'object' ? n.extras : {},
        sortOrder: typeof n.sortOrder === 'number' ? n.sortOrder : 0,
        updatedAt: typeof n.updatedAt === 'number' ? n.updatedAt : now,
        deletedAt: typeof n.deletedAt === 'number' ? n.deletedAt : null,
      };
    }
    if (!record[ROOT_ID]) {
      record[ROOT_ID] = {
        id: ROOT_ID,
        parentId: null,
        title: 'My Hub',
        description: '',
        links: [],
        extras: {},
        sortOrder: 0,
        updatedAt: now,
        deletedAt: null,
      };
    }
    return record;
  } catch {
    return null;
  }
}

export function createNodeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `n-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
