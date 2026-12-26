import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Cloud,
  Crosshair,
  Link2,
  Maximize2,
  Minimize2,
  PanelRight,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { MapCanvas, type MapCanvasHandle } from './components/MapCanvas';
import { NodeInspector } from './components/NodeInspector';
import { SearchModal } from './components/SearchModal';
import { SyncModal } from './components/SyncModal';
import { ROOT_ID } from './defaultData';
import { getActiveNodes, getChildren, getDescendantIds, getPath } from './layout';
import {
  createNodeId,
  downloadBackupJson,
  loadExpandedIds,
  loadLocalNodes,
  loadPendingIds,
  loadSupabaseConfig,
  parseBackupJson,
  saveExpandedIds,
  saveLocalNodes,
  savePendingIds,
  saveSupabaseConfig,
} from './storage';
import { mergeNodes, syncEngine } from './sync';
import type { MindNode, SupabaseConfig, SyncStatus } from './types';

interface ToastState {
  id: number;
  message: string;
  undo?: () => void;
}

export function App() {
  const [nodes, setNodes] = useState<Record<string, MindNode>>(() => loadLocalNodes());
  const [expanded, setExpanded] = useState<Set<string>>(() => loadExpandedIds());
  const [focusId, setFocusId] = useState<string>(ROOT_ID);
  const [selectedId, setSelectedId] = useState<string>(() => {
    const initial = loadLocalNodes();
    return initial['p-mindmapper'] ? 'p-mindmapper' : ROOT_ID;
  });
  const [showCrossLinks, setShowCrossLinks] = useState(true);
  const [zoom, setZoom] = useState(() => (window.innerWidth < 1024 ? 0.68 : 0.92));
  const [desktopPanelOpen, setDesktopPanelOpen] = useState(true);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [mobileQuickChild, setMobileQuickChild] = useState('');

  const [supabaseConfig, setSupabaseConfig] = useState<SupabaseConfig | null>(() =>
    loadSupabaseConfig()
  );
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() => {
    if (!navigator.onLine) return 'offline';
    return loadSupabaseConfig() ? 'local' : 'local';
  });

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastCounterRef = useRef(0);
  const canvasRef = useRef<MapCanvasHandle | null>(null);
  const pendingRef = useRef<Set<string>>(loadPendingIds());
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const pushTimerRef = useRef<number | null>(null);
  const lastUndoRef = useRef<(() => void) | null>(null);

  const showToast = useCallback((message: string, undo?: () => void) => {
    toastCounterRef.current += 1;
    if (undo) lastUndoRef.current = undo;
    setToast({ id: toastCounterRef.current, message, undo });
  }, []);

  // Persist nodes & per-device expanded IDs locally on every change
  useEffect(() => {
    saveLocalNodes(nodes);
  }, [nodes]);

  useEffect(() => {
    saveExpandedIds(expanded);
  }, [expanded]);

  // Flush queued local edits to Supabase (debounced)
  const flushPending = useCallback(async () => {
    if (!syncEngine.getUserId()) return;
    if (!navigator.onLine) {
      setSyncStatus('offline');
      return;
    }
    const ids = Array.from(pendingRef.current);
    if (!ids.length) return;
    const batch = ids.map((id) => nodesRef.current[id]).filter(Boolean);
    if (!batch.length) {
      pendingRef.current.clear();
      savePendingIds(pendingRef.current);
      return;
    }
    setSyncStatus('syncing');
    try {
      await syncEngine.upsertNodes(batch);
      ids.forEach((id) => pendingRef.current.delete(id));
      savePendingIds(pendingRef.current);
      setSyncStatus('synced');
    } catch {
      setSyncStatus('error');
    }
  }, []);

  const queueSync = useCallback(
    (dirtyIds: string[]) => {
      if (!dirtyIds.length) return;
      dirtyIds.forEach((id) => pendingRef.current.add(id));
      savePendingIds(pendingRef.current);

      if (!syncEngine.getUserId()) return;
      if (!navigator.onLine) {
        setSyncStatus('offline');
        return;
      }
      setSyncStatus('syncing');
      if (pushTimerRef.current) window.clearTimeout(pushTimerRef.current);
      pushTimerRef.current = window.setTimeout(() => {
        void flushPending();
      }, 380);
    },
    [flushPending]
  );

  const performFullSync = useCallback(async () => {
    if (!syncEngine.getUserId()) return;
    if (!navigator.onLine) {
      setSyncStatus('offline');
      return;
    }
    setSyncStatus('syncing');
    try {
      const remote = await syncEngine.pullAll();
      const { merged, localToPush } = mergeNodes(nodesRef.current, remote);
      setNodes(merged);
      if (localToPush.length) {
        await syncEngine.upsertNodes(localToPush);
      }
      pendingRef.current.clear();
      savePendingIds(pendingRef.current);
      setSyncStatus('synced');
    } catch {
      setSyncStatus('error');
    }
  }, []);

  // Wire Supabase client & realtime subscription
  useEffect(() => {
    let active = true;
    const client = syncEngine.init(supabaseConfig);
    if (!client) {
      setUserEmail(null);
      setSyncStatus(navigator.onLine ? 'local' : 'offline');
      return;
    }

    (async () => {
      const email = await syncEngine.getSessionEmail();
      if (!active) return;
      setUserEmail(email);
      if (email) {
        await performFullSync();
        syncEngine.startRealtime((remoteNode) => {
          setNodes((prev) => {
            const existing = prev[remoteNode.id];
            if (existing && existing.updatedAt >= remoteNode.updatedAt) return prev;
            return { ...prev, [remoteNode.id]: remoteNode };
          });
        });
      } else {
        setSyncStatus(navigator.onLine ? 'local' : 'offline');
      }
    })();

    return () => {
      active = false;
      syncEngine.stopRealtime();
    };
  }, [supabaseConfig, performFullSync]);

  // Network online/offline listeners
  useEffect(() => {
    const onOnline = () => {
      if (syncEngine.getUserId()) void performFullSync();
      else setSyncStatus('local');
    };
    const onOffline = () => setSyncStatus('offline');
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [performFullSync]);

  // Initial subtle bloom animation on boot
  useEffect(() => {
    const saved = new Set(expanded);
    setExpanded(new Set([ROOT_ID]));
    const timer = window.setTimeout(() => {
      setExpanded(saved);
      canvasRef.current?.pulseAtNode(ROOT_ID);
    }, 240);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Node Mutations
  const handleUpdateNode = useCallback(
    (id: string, patch: Partial<MindNode>) => {
      setNodes((prev) => {
        const cur = prev[id];
        if (!cur) return prev;
        const updated: MindNode = {
          ...cur,
          ...patch,
          updatedAt: Date.now(),
        };
        return { ...prev, [id]: updated };
      });
      queueSync([id]);
    },
    [queueSync]
  );

  const handleAddChild = useCallback(
    (parentId: string, rawTitle: string) => {
      const title = rawTitle.trim();
      if (!title) return;
      const parent = nodesRef.current[parentId] || nodesRef.current[ROOT_ID];
      if (!parent) return;
      const id = createNodeId();
      const sortOrder = getChildren(nodesRef.current, parent.id).length + 1;
      const node: MindNode = {
        id,
        parentId: parent.id,
        title,
        description: '',
        links: [],
        extras: {},
        sortOrder,
        updatedAt: Date.now(),
        deletedAt: null,
      };
      setNodes((prev) => ({ ...prev, [id]: node }));
      setExpanded((prev) => {
        const next = new Set(prev);
        next.add(parent.id);
        return next;
      });
      setSelectedId(id);
      canvasRef.current?.pulseAtNode(parent.id);
      queueSync([id]);
      showToast(`Added "${title}"`);
    },
    [queueSync, showToast]
  );

  const handleDeleteNode = useCallback(
    (id: string) => {
      if (id === ROOT_ID) return;
      const target = nodesRef.current[id];
      if (!target) return;
      const descIds = getDescendantIds(nodesRef.current, id);
      const affected = [id, ...Array.from(descIds)];
      const snapshot: Record<string, MindNode> = {};
      affected.forEach((aid) => {
        if (nodesRef.current[aid]) snapshot[aid] = { ...nodesRef.current[aid] };
      });
      const now = Date.now();

      setNodes((prev) => {
        const next = { ...prev };
        for (const aid of affected) {
          if (next[aid]) next[aid] = { ...next[aid], deletedAt: now, updatedAt: now };
        }
        return next;
      });

      const fallback = target.parentId && nodesRef.current[target.parentId] ? target.parentId : ROOT_ID;
      setSelectedId(fallback);
      if (affected.includes(focusId)) setFocusId(fallback);
      queueSync(affected);

      showToast(`Deleted "${target.title}"`, () => {
        const restoreTime = Date.now();
        setNodes((prev) => {
          const next = { ...prev };
          for (const aid of affected) {
            if (snapshot[aid]) {
              next[aid] = { ...snapshot[aid], deletedAt: null, updatedAt: restoreTime };
            }
          }
          return next;
        });
        setSelectedId(id);
        queueSync(affected);
      });
    },
    [focusId, queueSync, showToast]
  );

  const handleMoveNode = useCallback(
    (id: string, newParentId: string) => {
      if (id === ROOT_ID || id === newParentId) return;
      handleUpdateNode(id, { parentId: newParentId });
      setExpanded((prev) => {
        const next = new Set(prev);
        next.add(newParentId);
        return next;
      });
      showToast('Moved branch');
    },
    [handleUpdateNode, showToast]
  );

  const handleToggleCrossLink = useCallback(
    (fromId: string, toId: string, note?: string) => {
      const from = nodesRef.current[fromId];
      if (!from || fromId === toId) return;
      const curLinks = Array.isArray(from.links) ? from.links : [];
      const exists = curLinks.includes(toId);
      const nextLinks = exists ? curLinks.filter((x) => x !== toId) : [...curLinks, toId];
      const nextLinkNotes = { ...(from.extras?.linkNotes || {}) };
      if (exists) {
        delete nextLinkNotes[toId];
      } else if (note && note.trim()) {
        nextLinkNotes[toId] = note.trim();
      }
      handleUpdateNode(fromId, {
        links: nextLinks,
        extras: { ...from.extras, linkNotes: nextLinkNotes },
      });
      showToast(exists ? 'Link removed' : 'Cross-link added');
    },
    [handleUpdateNode, showToast]
  );

  const handleUpdateCrossLinkNote = useCallback(
    (fromId: string, toId: string, note: string) => {
      const from = nodesRef.current[fromId];
      if (!from) return;
      const nextLinkNotes = { ...(from.extras?.linkNotes || {}) };
      if (note.trim()) nextLinkNotes[toId] = note;
      else delete nextLinkNotes[toId];
      handleUpdateNode(fromId, {
        extras: { ...from.extras, linkNotes: nextLinkNotes },
      });
    },
    [handleUpdateNode]
  );

  const handleToggleExpand = useCallback((id: string) => {
    const kids = getChildren(nodesRef.current, id);
    if (!kids.length) return;
    canvasRef.current?.pulseAtNode(id);
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleSelectNode = useCallback(
    (id: string, toggleExpandIfBranch: boolean) => {
      setSelectedId(id);
      if (toggleExpandIfBranch && getChildren(nodesRef.current, id).length > 0) {
        setExpanded((prev) => {
          const next = new Set(prev);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        });
      }
    },
    []
  );

  const handleFocusNode = useCallback((id: string) => {
    setFocusId(id);
    setSelectedId(id);
    setExpanded((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    canvasRef.current?.pulseAtNode(id);
    window.setTimeout(() => canvasRef.current?.centerOnHub(true), 40);
  }, []);

  const handleJumpTo = useCallback((id: string) => {
    const path = getPath(nodesRef.current, id);
    setExpanded((prev) => {
      const next = new Set(prev);
      path.forEach((p) => next.add(p.id));
      return next;
    });
    setFocusId(ROOT_ID);
    setSelectedId(id);
    window.setTimeout(() => {
      canvasRef.current?.focusOnNode(id, true);
      canvasRef.current?.pulseAtNode(id);
    }, 120);
  }, []);

  const handleReplayBloom = useCallback(() => {
    const saved = new Set(expanded);
    setExpanded(new Set([focusId]));
    canvasRef.current?.pulseAtNode(focusId);
    window.setTimeout(() => setExpanded(saved), 260);
  }, [expanded, focusId]);

  const allMapsExpanded = useMemo(() => {
    const maps = getChildren(nodes, ROOT_ID);
    return maps.length > 0 && maps.every((m) => expanded.has(m.id));
  }, [nodes, expanded]);

  const handleToggleExpandAll = useCallback(() => {
    if (allMapsExpanded) {
      setExpanded(new Set([ROOT_ID, focusId]));
    } else {
      setExpanded(new Set(getActiveNodes(nodesRef.current).map((n) => n.id)));
    }
    canvasRef.current?.pulseAtNode(focusId);
  }, [allMapsExpanded, focusId]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !isTyping) {
        if (lastUndoRef.current) {
          e.preventDefault();
          const fn = lastUndoRef.current;
          lastUndoRef.current = null;
          fn();
        }
        return;
      }
      if (isTyping || searchOpen || syncOpen) return;

      if (e.key === 'c' || e.key === 'C') {
        canvasRef.current?.centerOnHub(true);
      } else if (e.key === 'f' || e.key === 'F') {
        handleFocusNode(selectedId);
      } else if (e.key === ' ') {
        e.preventDefault();
        handleToggleExpand(selectedId);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId !== ROOT_ID) {
        e.preventDefault();
        handleDeleteNode(selectedId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId, searchOpen, syncOpen, handleFocusNode, handleToggleExpand, handleDeleteNode]);

  const breadcrumb = useMemo(() => getPath(nodes, focusId), [nodes, focusId]);
  const totalCount = useMemo(() => getActiveNodes(nodes).length, [nodes]);
  const selectedNode = nodes[selectedId] && !nodes[selectedId].deletedAt ? nodes[selectedId] : nodes[ROOT_ID];

  const syncLabel =
    syncStatus === 'synced'
      ? 'Synced'
      : syncStatus === 'syncing'
        ? 'Syncing…'
        : syncStatus === 'offline'
          ? 'Offline'
          : syncStatus === 'error'
            ? 'Sync err'
            : 'Local';

  return (
    <div className="h-full w-full flex flex-col bg-black text-[#eff6ff] overflow-hidden">
      {/* Minimal Top Bar */}
      <header className="shrink-0 z-30 bg-[#02040a]/95 backdrop-blur-md border-b border-[#142034] px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#60a5fa] to-[#2563eb] text-black flex items-center justify-center font-extrabold text-xs shrink-0 shadow-[0_0_16px_rgba(59,130,246,0.32)]">
            M
          </div>
          <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto no-scrollbar text-xs">
            {breadcrumb.map((item, idx) => (
              <div key={item.id} className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleFocusNode(item.id)}
                  className={
                    idx === breadcrumb.length - 1
                      ? 'font-semibold text-[#eff6ff] cursor-default'
                      : 'text-[#7fa4d9] hover:text-[#eff6ff] cursor-pointer transition-colors'
                  }
                >
                  {item.title}
                </button>
                {idx < breadcrumb.length - 1 && <span className="text-[#354c70]">/</span>}
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            title="Search (Ctrl+K)"
            className="px-2.5 py-1.5 text-xs rounded-lg border border-[#172338] bg-[#060a14] hover:bg-[#0d1629] text-[#bfdbfe] cursor-pointer flex items-center gap-1.5 active:scale-95 transition-all"
          >
            <Search className="w-3.5 h-3.5 text-[#60a5fa]" />
            <span className="hidden sm:inline">Search</span>
          </button>

          <button
            type="button"
            onClick={handleReplayBloom}
            title="Replay Bloom Animation"
            className="p-1.5 sm:px-2.5 sm:py-1.5 text-xs rounded-lg border border-[#172338] bg-[#060a14] hover:bg-[#0d1629] text-[#bfdbfe] cursor-pointer flex items-center gap-1 active:scale-95 transition-all"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#60a5fa]" />
            <span className="hidden md:inline">Bloom</span>
          </button>

          <button
            type="button"
            onClick={handleToggleExpandAll}
            title={allMapsExpanded ? 'Collapse All' : 'Expand All'}
            className="p-1.5 sm:px-2.5 sm:py-1.5 text-xs rounded-lg border border-[#172338] bg-[#060a14] hover:bg-[#0d1629] text-[#bfdbfe] cursor-pointer flex items-center gap-1 active:scale-95 transition-all"
          >
            {allMapsExpanded ? (
              <Minimize2 className="w-3.5 h-3.5 text-[#60a5fa]" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 text-[#60a5fa]" />
            )}
            <span className="hidden md:inline">{allMapsExpanded ? 'Collapse' : 'Expand'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCrossLinks((v) => !v)}
            title="Toggle cross-map links"
            className={`hidden sm:flex p-1.5 sm:px-2.5 sm:py-1.5 text-xs rounded-lg border cursor-pointer items-center gap-1 active:scale-95 transition-all ${
              showCrossLinks
                ? 'border-[#25477d] bg-[#09162b] text-[#93c5fd]'
                : 'border-[#172338] bg-[#060a14] text-[#6d87ab]'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Links</span>
          </button>

          <button
            type="button"
            onClick={() => setSyncOpen(true)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-[#172338] bg-[#060a14] hover:bg-[#0d1629] text-[#dbeafe] cursor-pointer flex items-center gap-1.5 active:scale-95 transition-all"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                syncStatus === 'synced'
                  ? 'bg-[#60a5fa] sync-dot-live'
                  : syncStatus === 'syncing'
                    ? 'border-2 border-[#93c5fd] border-t-transparent sync-spin'
                    : syncStatus === 'error'
                      ? 'bg-rose-400'
                      : syncStatus === 'offline'
                        ? 'bg-[#4c6282]'
                        : 'bg-[#7fa4d9]'
              }`}
            />
            <span className="hidden sm:inline">{syncLabel}</span>
            <Cloud className="w-3.5 h-3.5 sm:hidden text-[#60a5fa]" />
          </button>

          <button
            type="button"
            onClick={() => setDesktopPanelOpen((v) => !v)}
            title="Toggle Inspector Panel"
            className="hidden lg:flex p-1.5 rounded-lg border border-[#172338] bg-[#060a14] hover:bg-[#0d1629] text-[#bfdbfe] cursor-pointer active:scale-95 transition-all"
          >
            <PanelRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex min-h-0 relative bg-black">
        {/* 4-direction scrollable & pannable Map Canvas (identical system on Laptop & Mobile) */}
        <div className="flex-1 min-w-0 relative">
          <MapCanvas
            ref={canvasRef}
            nodes={nodes}
            focusId={focusId}
            selectedId={selectedId}
            expanded={expanded}
            showCrossLinks={showCrossLinks}
            initialZoom={zoom}
            onZoomChange={setZoom}
            onSelectNode={handleSelectNode}
            onFocusNode={handleFocusNode}
          />

          {/* Subtle Desktop Floating Zoom Bar */}
          <div className="hidden lg:flex items-center gap-1.5 absolute bottom-4 left-4 z-20 px-2 py-1.5 rounded-xl bg-[#030710]/90 backdrop-blur-md border border-[#172338] text-xs shadow-[0_0_24px_rgba(0,0,0,0.65)]">
            <button
              type="button"
              onClick={() => canvasRef.current?.setZoom(zoom * 0.87)}
              className="p-1 rounded-lg hover:bg-[#0d182d] text-[#bfdbfe] cursor-pointer"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono tabular-nums text-[#8ea4c4] px-1 min-w-[40px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => canvasRef.current?.setZoom(zoom * 1.15)}
              className="p-1 rounded-lg hover:bg-[#0d182d] text-[#bfdbfe] cursor-pointer"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <span className="w-px h-4 bg-[#172338] mx-0.5" />
            <button
              type="button"
              onClick={() => canvasRef.current?.centerOnHub(true)}
              className="px-2 py-1 rounded-lg hover:bg-[#0d182d] text-[#dbeafe] cursor-pointer flex items-center gap-1"
              title="Center on Hub (C)"
            >
              <Crosshair className="w-3.5 h-3.5 text-[#60a5fa]" />
              Center
            </button>
            <span className="w-px h-4 bg-[#172338] mx-0.5" />
            <span className="font-mono text-[#6d87ab] px-1">{totalCount} nodes</span>
          </div>

          {/* Mobile Bottom Control Bar */}
          <div className="lg:hidden absolute inset-x-3 bottom-3 z-20 p-2.5 rounded-2xl bg-[#030710]/95 backdrop-blur-md border border-[#192944] shadow-[0_0_30px_rgba(0,0,0,0.85)] space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="inline-flex items-center rounded-xl border border-[#172338] bg-black overflow-hidden">
                <button
                  type="button"
                  onClick={() => canvasRef.current?.setZoom(zoom * 0.85)}
                  className="px-2.5 py-1.5 text-[#bfdbfe] active:bg-[#0d182d]"
                >
                  −
                </button>
                <span className="px-2 py-1.5 font-mono tabular-nums text-[#8ea4c4] border-x border-[#172338]">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => canvasRef.current?.setZoom(zoom * 1.18)}
                  className="px-2.5 py-1.5 text-[#bfdbfe] active:bg-[#0d182d]"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                onClick={() => canvasRef.current?.centerOnHub(true)}
                className="px-2.5 py-1.5 rounded-xl border border-[#172338] bg-black text-[#dbeafe] flex items-center gap-1"
              >
                <Crosshair className="w-3.5 h-3.5 text-[#60a5fa]" />
                Center
              </button>

              <button
                type="button"
                onClick={() => setMobileSheetOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-[#0d1f3c] border border-[#25477d] text-[#bfdbfe] font-medium flex items-center gap-1.5 truncate max-w-[140px]"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#60a5fa] shrink-0" />
                <span className="truncate">{selectedNode?.title || 'Edit'}</span>
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!mobileQuickChild.trim()) return;
                handleAddChild(selectedId, mobileQuickChild);
                setMobileQuickChild('');
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={mobileQuickChild}
                onChange={(e) => setMobileQuickChild(e.target.value)}
                placeholder={`Add branch to "${selectedNode?.title || 'Hub'}"…`}
                className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl bg-black border border-[#172338] text-[#eff6ff] placeholder-[#4c6282] focus:outline-none focus:border-[#60a5fa]"
              />
              <button
                type="submit"
                className="px-3 py-2 text-xs font-semibold rounded-xl bg-[#60a5fa] text-black shrink-0 flex items-center gap-1 active:scale-95 transition-transform"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </form>
          </div>
        </div>

        {/* Desktop Side Inspector */}
        {desktopPanelOpen && (
          <aside className="hidden lg:block w-[340px] shrink-0 border-l border-[#142034] h-full overflow-hidden">
            <NodeInspector
              nodes={nodes}
              selectedId={selectedId}
              focusId={focusId}
              expanded={expanded}
              onUpdateNode={handleUpdateNode}
              onAddChild={handleAddChild}
              onDeleteNode={handleDeleteNode}
              onToggleExpand={handleToggleExpand}
              onFocusNode={handleFocusNode}
              onSelectNode={handleJumpTo}
              onToggleCrossLink={handleToggleCrossLink}
              onUpdateCrossLinkNote={handleUpdateCrossLinkNote}
              onMoveNode={handleMoveNode}
            />
          </aside>
        )}

        {/* Mobile Slide-Up Bottom Sheet Inspector */}
        {mobileSheetOpen && (
          <div
            className="lg:hidden fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-end"
            onClick={() => setMobileSheetOpen(false)}
          >
            <div
              className="sheet-up w-full h-[80vh] rounded-t-3xl border-t border-[#1f355c] overflow-hidden shadow-[0_-12px_40px_rgba(0,0,0,0.9)]"
              onClick={(e) => e.stopPropagation()}
            >
              <NodeInspector
                nodes={nodes}
                selectedId={selectedId}
                focusId={focusId}
                expanded={expanded}
                onCloseMobile={() => setMobileSheetOpen(false)}
                onUpdateNode={handleUpdateNode}
                onAddChild={handleAddChild}
                onDeleteNode={handleDeleteNode}
                onToggleExpand={handleToggleExpand}
                onFocusNode={(id) => {
                  handleFocusNode(id);
                  setMobileSheetOpen(false);
                }}
                onSelectNode={(id) => {
                  handleJumpTo(id);
                  setMobileSheetOpen(false);
                }}
                onToggleCrossLink={handleToggleCrossLink}
                onUpdateCrossLinkNote={handleUpdateCrossLinkNote}
                onMoveNode={handleMoveNode}
              />
            </div>
          </div>
        )}
      </main>

      {/* Modals */}
      <SearchModal
        open={searchOpen}
        nodes={nodes}
        onClose={() => setSearchOpen(false)}
        onJumpTo={handleJumpTo}
      />

      <SyncModal
        open={syncOpen}
        status={syncStatus}
        userEmail={userEmail}
        config={supabaseConfig}
        onClose={() => setSyncOpen(false)}
        onSaveConfig={(cfg) => {
          saveSupabaseConfig(cfg);
          setSupabaseConfig(cfg);
        }}
        onSignIn={async (email, password) => {
          const res = await syncEngine.signIn(email, password);
          if (res.error) return res.error;
          setUserEmail(res.email);
          await performFullSync();
          syncEngine.startRealtime((remoteNode) => {
            setNodes((prev) => {
              const existing = prev[remoteNode.id];
              if (existing && existing.updatedAt >= remoteNode.updatedAt) return prev;
              return { ...prev, [remoteNode.id]: remoteNode };
            });
          });
          return null;
        }}
        onSignOut={async () => {
          await syncEngine.signOut();
          setUserEmail(null);
          setSyncStatus(navigator.onLine ? 'local' : 'offline');
        }}
        onSyncNow={performFullSync}
        onExportBackup={() => {
          downloadBackupJson(nodes);
          showToast('Backup JSON downloaded');
        }}
        onImportBackup={(raw) => {
          const imported = parseBackupJson(raw);
          if (!imported) return false;
          const { merged, localToPush } = mergeNodes(nodesRef.current, Object.values(imported));
          setNodes(merged);
          queueSync(localToPush.map((n) => n.id));
          showToast('Backup imported');
          return true;
        }}
      />

      {/* Toast */}
      {toast && (
        <div
          key={toast.id}
          className="toast-anim fixed top-16 left-1/2 z-50 px-4 py-2 rounded-full bg-[#060d1c] border border-[#244275] text-xs font-medium text-[#eff6ff] shadow-[0_0_24px_rgba(37,99,235,0.28)] flex items-center gap-2.5"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[#60a5fa]" />
          <span>{toast.message}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
              className="text-[#93c5fd] hover:text-white flex items-center gap-1 cursor-pointer pl-1 border-l border-[#1f355c]"
            >
              <Undo2 className="w-3 h-3" />
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
