import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { MindNode, NodeExtras, SupabaseConfig } from './types';

interface DbNodeRow {
  id: string;
  user_id?: string;
  parent_id: string | null;
  title: string;
  description: string;
  links: string[];
  extras: NodeExtras;
  sort_order: number;
  updated_at: number;
  deleted_at: number | null;
}

function toDbRow(node: MindNode, userId: string): DbNodeRow {
  return {
    id: node.id,
    user_id: userId,
    parent_id: node.parentId,
    title: node.title,
    description: node.description ?? '',
    links: Array.isArray(node.links) ? node.links : [],
    extras: node.extras ?? {},
    sort_order: node.sortOrder ?? 0,
    updated_at: node.updatedAt,
    deleted_at: node.deletedAt ?? null,
  };
}

function fromDbRow(row: DbNodeRow): MindNode {
  return {
    id: row.id,
    parentId: row.parent_id ?? null,
    title: row.title,
    description: row.description ?? '',
    links: Array.isArray(row.links) ? row.links : [],
    extras: row.extras && typeof row.extras === 'object' ? row.extras : {},
    sortOrder: typeof row.sort_order === 'number' ? row.sort_order : 0,
    updatedAt: Number(row.updated_at) || Date.now(),
    deletedAt: row.deleted_at ? Number(row.deleted_at) : null,
  };
}

export class SyncEngine {
  private client: SupabaseClient | null = null;
  private channel: RealtimeChannel | null = null;
  private userId: string | null = null;
  private config: SupabaseConfig | null = null;

  init(config: SupabaseConfig | null): SupabaseClient | null {
    if (
      this.config &&
      config &&
      this.config.url === config.url &&
      this.config.anonKey === config.anonKey &&
      this.client
    ) {
      return this.client;
    }
    this.disconnect();
    this.config = config;
    if (!config?.url || !config?.anonKey) {
      this.client = null;
      return null;
    }
    this.client = createClient(config.url, config.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
    return this.client;
  }

  getClient(): SupabaseClient | null {
    return this.client;
  }

  getUserId(): string | null {
    return this.userId;
  }

  async getSessionEmail(): Promise<string | null> {
    if (!this.client) return null;
    const { data } = await this.client.auth.getSession();
    this.userId = data.session?.user?.id ?? null;
    return data.session?.user?.email ?? null;
  }

  async signIn(email: string, password: string): Promise<{ email: string | null; error: string | null }> {
    if (!this.client) return { email: null, error: 'Configure Supabase URL & Anon Key first.' };
    const { data, error } = await this.client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) return { email: null, error: error.message };
    this.userId = data.user?.id ?? null;
    return { email: data.user?.email ?? null, error: null };
  }

  async signOut(): Promise<void> {
    this.stopRealtime();
    if (this.client) {
      await this.client.auth.signOut();
    }
    this.userId = null;
  }

  async pullAll(): Promise<MindNode[]> {
    if (!this.client || !this.userId) return [];
    const { data, error } = await this.client
      .from('nodes')
      .select('*')
      .eq('user_id', this.userId);
    if (error) throw error;
    return (data as DbNodeRow[]).map(fromDbRow);
  }

  async upsertNodes(nodes: MindNode[]): Promise<void> {
    if (!this.client || !this.userId || !nodes.length) return;
    const rows = nodes.map((n) => toDbRow(n, this.userId!));
    const { error } = await this.client.from('nodes').upsert(rows, { onConflict: 'id' });
    if (error) throw error;
  }

  startRealtime(onRemoteNode: (node: MindNode) => void): void {
    if (!this.client || !this.userId) return;
    this.stopRealtime();

    this.channel = this.client
      .channel(`mindmapper-nodes-${this.userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'nodes',
          filter: `user_id=eq.${this.userId}`,
        },
        (payload) => {
          const row = payload.new as DbNodeRow | undefined;
          if (row && typeof row.id === 'string') {
            onRemoteNode(fromDbRow(row));
          }
        }
      )
      .subscribe();
  }

  stopRealtime(): void {
    if (this.channel && this.client) {
      this.client.removeChannel(this.channel);
      this.channel = null;
    }
  }

  disconnect(): void {
    this.stopRealtime();
    this.client = null;
    this.userId = null;
  }
}

export const syncEngine = new SyncEngine();

export function mergeNodes(
  local: Record<string, MindNode>,
  remoteList: MindNode[]
): { merged: Record<string, MindNode>; localToPush: MindNode[] } {
  const merged: Record<string, MindNode> = { ...local };
  const remoteMap = new Map<string, MindNode>();

  for (const r of remoteList) {
    remoteMap.set(r.id, r);
    const l = merged[r.id];
    if (!l || r.updatedAt > l.updatedAt) {
      merged[r.id] = r;
    }
  }

  const localToPush: MindNode[] = [];
  for (const l of Object.values(merged)) {
    const r = remoteMap.get(l.id);
    if (!r || l.updatedAt > r.updatedAt) {
      localToPush.push(l);
    }
  }

  return { merged, localToPush };
}
