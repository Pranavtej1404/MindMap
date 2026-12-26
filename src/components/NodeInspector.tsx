import { useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Crosshair,
  ExternalLink,
  Hash,
  Link2,
  ListChecks,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { ROOT_ID } from '../defaultData';
import { getActiveNodes, getChildren, getDescendantIds, getDescendantsCount, getPath } from '../layout';
import type { MindNode } from '../types';

interface NodeInspectorProps {
  nodes: Record<string, MindNode>;
  selectedId: string;
  focusId: string;
  expanded: Set<string>;
  onCloseMobile?: () => void;
  onUpdateNode: (id: string, patch: Partial<MindNode>) => void;
  onAddChild: (parentId: string, title: string) => void;
  onDeleteNode: (id: string) => void;
  onToggleExpand: (id: string) => void;
  onFocusNode: (id: string) => void;
  onSelectNode: (id: string) => void;
  onToggleCrossLink: (fromId: string, toId: string, note?: string) => void;
  onUpdateCrossLinkNote: (fromId: string, toId: string, note: string) => void;
  onMoveNode: (id: string, newParentId: string) => void;
}

export function NodeInspector({
  nodes,
  selectedId,
  focusId,
  expanded,
  onCloseMobile,
  onUpdateNode,
  onAddChild,
  onDeleteNode,
  onToggleExpand,
  onFocusNode,
  onSelectNode,
  onToggleCrossLink,
  onUpdateCrossLinkNote,
  onMoveNode,
}: NodeInspectorProps) {
  const [childTitle, setChildTitle] = useState('');
  const [newCheckItem, setNewCheckItem] = useState('');
  const [linkTarget, setLinkTarget] = useState('');
  const [linkNote, setLinkNote] = useState('');
  const [showMove, setShowMove] = useState(false);

  const node = nodes[selectedId] && !nodes[selectedId].deletedAt ? nodes[selectedId] : nodes[ROOT_ID];
  if (!node) return null;

  const kids = getChildren(nodes, node.id);
  const subCount = getDescendantsCount(nodes, node.id);
  const depth = Math.max(0, getPath(nodes, node.id).length - 1);
  const isExpanded = expanded.has(node.id);
  const isRoot = node.id === ROOT_ID;
  const ex = node.extras || {};

  const descendants = getDescendantIds(nodes, node.id);
  const allActive = getActiveNodes(nodes).sort((a, b) => a.title.localeCompare(b.title));
  const moveCandidates = allActive.filter((n) => n.id !== node.id && !descendants.has(n.id));
  const linkCandidates = allActive.filter(
    (n) => n.id !== node.id && !(node.links || []).includes(n.id)
  );

  function toggleExtra(key: 'pin' | 'task' | 'tag' | 'checklist' | 'link') {
    const next = { ...ex };
    if (key === 'pin') next.pin = !next.pin;
    else if (key === 'task') {
      if (next.task) delete next.task;
      else next.task = { done: false };
    } else if (key === 'tag') {
      if (next.tag !== undefined) delete next.tag;
      else next.tag = 'Idea';
    } else if (key === 'checklist') {
      if (next.checklist) delete next.checklist;
      else next.checklist = [{ id: `ck-${Date.now()}`, text: 'First step', done: false }];
    } else if (key === 'link') {
      if (next.link !== undefined) delete next.link;
      else next.link = 'https://';
    }
    onUpdateNode(node.id, { extras: next });
  }

  return (
    <div className="flex flex-col h-full bg-[#03060c] text-[#eff6ff]">
      {/* Header */}
      <div
        key={node.id}
        className="panel-flash p-4 pb-3 border-b border-[#111b2c] flex items-start justify-between gap-2 shrink-0"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-[#60a5fa] shadow-[0_0_8px_#60a5fa] shrink-0" />
            <span className="text-[11px] uppercase tracking-wider text-[#7fa4d9] font-medium">
              {depth === 0 ? 'Common Hub' : depth === 1 ? 'Mind Map' : `Branch · Level ${depth}`}
            </span>
            <span className="text-[11px] font-mono text-[#60a5fa] ml-auto px-1.5 py-0.5 rounded-full bg-[#071020] border border-[#1a2e4f]">
              {subCount} sub
            </span>
          </div>
          <input
            type="text"
            value={node.title}
            onChange={(e) => onUpdateNode(node.id, { title: e.target.value })}
            aria-label="Node title"
            className="w-full bg-transparent text-base font-semibold text-[#eff6ff] focus:outline-none border-b border-transparent focus:border-[#3b82f6] pb-0.5 transition-colors"
          />
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close panel"
            className="p-1.5 rounded-lg text-[#7fa4d9] hover:text-[#eff6ff] hover:bg-[#0b1526] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-4">
        {/* Quick actions */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={kids.length === 0}
            onClick={() => onToggleExpand(node.id)}
            className="px-3 py-2 text-xs font-medium rounded-xl border border-[#172338] bg-[#060a14] hover:bg-[#0d1629] text-[#dbeafe] cursor-pointer transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
          >
            {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            {kids.length === 0 ? 'No branches' : isExpanded ? 'Collapse' : `Expand (+${subCount})`}
          </button>
          <button
            type="button"
            onClick={() => onFocusNode(node.id)}
            className="px-3 py-2 text-xs font-semibold rounded-xl bg-[#60a5fa] text-black hover:bg-[#93c5fd] cursor-pointer transition-all active:scale-95 shadow-[0_0_16px_rgba(96,165,250,0.22)] flex items-center justify-center gap-1.5"
          >
            <Crosshair className="w-3.5 h-3.5" />
            {focusId === node.id ? 'Focused' : 'Focus Here'}
          </button>
        </div>

        {/* Description + Show on node toggle */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="insp-desc" className="text-xs font-medium text-[#bfdbfe]">
              Description
            </label>
            <label className="flex items-center gap-1.5 text-xs text-[#7fa4d9] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={Boolean(ex.showDesc)}
                onChange={(e) =>
                  onUpdateNode(node.id, { extras: { ...ex, showDesc: e.target.checked } })
                }
                className="accent-[#3b82f6] w-3 h-3 cursor-pointer"
              />
              <span>Show on node</span>
            </label>
          </div>
          <textarea
            id="insp-desc"
            rows={3}
            value={node.description}
            placeholder="Write a description for this node…"
            onChange={(e) => onUpdateNode(node.id, { description: e.target.value })}
            className="w-full text-xs p-2.5 rounded-xl bg-black border border-[#172338] text-[#eff6ff] placeholder-[#4c6282] focus:outline-none focus:border-[#60a5fa] resize-none transition-colors"
          />
        </div>

        {/* Add child branch */}
        <div className="space-y-1.5 pt-3 border-t border-[#111b2c]">
          <label className="text-xs font-medium text-[#8ea4c4]">Add child branch</label>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!childTitle.trim()) return;
              onAddChild(node.id, childTitle.trim());
              setChildTitle('');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={childTitle}
              onChange={(e) => setChildTitle(e.target.value)}
              placeholder="New branch title…"
              className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl bg-black border border-[#172338] text-[#eff6ff] placeholder-[#4c6282] focus:outline-none focus:border-[#60a5fa] transition-colors"
            />
            <button
              type="submit"
              className="px-3 py-2 text-xs font-medium rounded-xl bg-[#0b1526] text-[#bfdbfe] border border-[#1f3459] hover:bg-[#11203b] cursor-pointer shrink-0 active:scale-95 transition-all flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </form>
        </div>

        {/* Optional per-node features */}
        <div className="space-y-2.5 pt-3 border-t border-[#111b2c]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#bfdbfe]">Optional node features</span>
            <span className="text-[11px] text-[#5c7499]">Per node</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: 'pin', label: 'Pin', Icon: Star, active: Boolean(ex.pin) },
                { key: 'task', label: 'Task', Icon: CheckSquare, active: Boolean(ex.task) },
                { key: 'tag', label: 'Tag', Icon: Hash, active: ex.tag !== undefined },
                { key: 'checklist', label: 'Checklist', Icon: ListChecks, active: Boolean(ex.checklist) },
                { key: 'link', label: 'Link', Icon: ExternalLink, active: ex.link !== undefined },
              ] as const
            ).map(({ key, label, Icon, active }) => (
              <button
                key={key}
                type="button"
                onClick={() => toggleExtra(key)}
                className={`px-2.5 py-1 text-xs rounded-lg border cursor-pointer transition-all active:scale-95 flex items-center gap-1 ${
                  active
                    ? 'bg-[#0e2242] text-[#bfdbfe] border-[#3b82f6] font-medium'
                    : 'bg-black text-[#7c94b8] border-[#172338] hover:border-[#2a4269]'
                }`}
              >
                <Icon className="w-3 h-3" />
                {label}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            {ex.task && (
              <label className="feature-in flex items-center gap-2.5 px-3 py-2 rounded-xl bg-black border border-[#172338] cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={ex.task.done}
                  onChange={(e) =>
                    onUpdateNode(node.id, { extras: { ...ex, task: { done: e.target.checked } } })
                  }
                  className="accent-[#3b82f6] w-3.5 h-3.5 cursor-pointer"
                />
                <span className={ex.task.done ? 'line-through text-[#6b84a8]' : 'text-[#dbeafe]'}>
                  Mark node as completed
                </span>
              </label>
            )}

            {ex.tag !== undefined && (
              <div className="feature-in flex items-center gap-2 px-3 py-2 rounded-xl bg-black border border-[#172338]">
                <Hash className="w-3.5 h-3.5 text-[#6d87ab] shrink-0" />
                <input
                  type="text"
                  maxLength={18}
                  value={ex.tag}
                  placeholder="WIP, Goal, Idea…"
                  onChange={(e) =>
                    onUpdateNode(node.id, { extras: { ...ex, tag: e.target.value } })
                  }
                  className="flex-1 min-w-0 bg-transparent text-xs text-[#bfdbfe] placeholder-[#4c6282] focus:outline-none"
                />
              </div>
            )}

            {ex.link !== undefined && (
              <div className="feature-in flex items-center gap-2 px-3 py-2 rounded-xl bg-black border border-[#172338]">
                <ExternalLink className="w-3.5 h-3.5 text-[#60a5fa] shrink-0" />
                <input
                  type="url"
                  value={ex.link}
                  placeholder="https://example.com"
                  onChange={(e) =>
                    onUpdateNode(node.id, { extras: { ...ex, link: e.target.value } })
                  }
                  className="flex-1 min-w-0 bg-transparent text-xs text-[#bfdbfe] placeholder-[#4c6282] focus:outline-none"
                />
                {ex.link.startsWith('http') && ex.link.length > 8 && (
                  <a
                    href={ex.link}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-[#60a5fa] hover:text-[#93c5fd] shrink-0"
                  >
                    Open
                  </a>
                )}
              </div>
            )}

            {ex.checklist && (
              <div className="feature-in p-2.5 rounded-xl bg-black border border-[#172338] space-y-1.5">
                {ex.checklist.map((item, idx) => (
                  <div key={item.id} className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={item.done}
                      onChange={(e) => {
                        const list = [...ex.checklist!];
                        list[idx] = { ...item, done: e.target.checked };
                        onUpdateNode(node.id, { extras: { ...ex, checklist: list } });
                      }}
                      className="accent-[#3b82f6] w-3.5 h-3.5 cursor-pointer shrink-0"
                    />
                    <span
                      className={`flex-1 min-w-0 truncate ${
                        item.done ? 'line-through text-[#5c7499]' : 'text-[#dbeafe]'
                      }`}
                    >
                      {item.text}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const list = ex.checklist!.filter((_, i) => i !== idx);
                        onUpdateNode(node.id, { extras: { ...ex, checklist: list } });
                      }}
                      className="text-[#4c6282] hover:text-[#93c5fd] cursor-pointer px-1"
                    >
                      ×
                    </button>
                  </div>
                ))}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const v = newCheckItem.trim();
                    if (!v) return;
                    onUpdateNode(node.id, {
                      extras: {
                        ...ex,
                        checklist: [
                          ...ex.checklist!,
                          { id: `ck-${Date.now()}`, text: v, done: false },
                        ],
                      },
                    });
                    setNewCheckItem('');
                  }}
                  className="flex gap-1.5 pt-1 border-t border-[#111b2c]"
                >
                  <input
                    type="text"
                    value={newCheckItem}
                    onChange={(e) => setNewCheckItem(e.target.value)}
                    placeholder="Add checklist item…"
                    className="flex-1 min-w-0 bg-transparent text-xs text-[#eff6ff] placeholder-[#4c6282] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-2 py-0.5 rounded-lg bg-[#0d1c36] text-[#93c5fd] border border-[#1e3a6b] text-xs cursor-pointer"
                  >
                    +
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>

        {/* Cross-map links */}
        <div className="space-y-2 pt-3 border-t border-[#111b2c]">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#8ea4c4]">
            <Link2 className="w-3.5 h-3.5 text-[#60a5fa]" />
            Cross-map links
          </div>
          {(node.links || []).length > 0 && (
            <div className="space-y-2">
              {node.links
                .map((lid) => nodes[lid])
                .filter((t): t is MindNode => Boolean(t && !t.deletedAt))
                .map((target) => {
                  const currentNote = ex.linkNotes?.[target.id] ?? '';
                  return (
                    <div
                      key={target.id}
                      className="p-2.5 rounded-xl bg-black border border-[#172338] space-y-1.5"
                    >
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectNode(target.id)}
                          className="flex-1 min-w-0 text-left text-xs font-medium text-[#dbeafe] hover:text-[#93c5fd] truncate cursor-pointer"
                        >
                          {target.title}
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleCrossLink(node.id, target.id)}
                          className="text-[#4c6282] hover:text-[#93c5fd] cursor-pointer px-1 text-xs"
                          title="Remove link"
                        >
                          ×
                        </button>
                      </div>
                      <input
                        type="text"
                        value={currentNote}
                        maxLength={80}
                        placeholder="Add link description…"
                        onChange={(e) =>
                          onUpdateCrossLinkNote(node.id, target.id, e.target.value)
                        }
                        className="w-full px-2 py-1 text-[11px] rounded-lg bg-[#050a14] border border-[#142238] text-[#93c5fd] placeholder-[#4c6282] focus:outline-none focus:border-[#3b82f6] transition-colors"
                      />
                    </div>
                  );
                })}
            </div>
          )}
          <div className="space-y-1.5">
            <div className="flex gap-2">
              <select
                value={linkTarget}
                onChange={(e) => setLinkTarget(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-xl bg-black border border-[#172338] text-[#bfdbfe] focus:outline-none focus:border-[#60a5fa]"
              >
                <option value="">Link to another node…</option>
                {linkCandidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!linkTarget}
                onClick={() => {
                  if (!linkTarget) return;
                  onToggleCrossLink(node.id, linkTarget, linkNote.trim() || undefined);
                  setLinkTarget('');
                  setLinkNote('');
                }}
                className="px-2.5 py-1.5 text-xs rounded-xl bg-[#0b1526] text-[#bfdbfe] border border-[#1f3459] disabled:opacity-40 cursor-pointer"
              >
                Link
              </button>
            </div>
            {linkTarget && (
              <input
                type="text"
                value={linkNote}
                maxLength={80}
                onChange={(e) => setLinkNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && linkTarget) {
                    e.preventDefault();
                    onToggleCrossLink(node.id, linkTarget, linkNote.trim() || undefined);
                    setLinkTarget('');
                    setLinkNote('');
                  }
                }}
                placeholder="Link description (optional)…"
                className="feature-in w-full px-2.5 py-1.5 text-xs rounded-xl bg-black border border-[#172338] text-[#93c5fd] placeholder-[#4c6282] focus:outline-none focus:border-[#60a5fa]"
              />
            )}
          </div>
        </div>

        {/* Move / Delete (non-root only) */}
        {!isRoot && (
          <div className="space-y-2 pt-3 border-t border-[#111b2c]">
            <button
              type="button"
              onClick={() => setShowMove((v) => !v)}
              className="w-full text-left text-xs text-[#8ea4c4] hover:text-[#dbeafe] cursor-pointer flex items-center justify-between"
            >
              <span>Move to another branch</span>
              <span className="text-[#4c6282]">{showMove ? '−' : '+'}</span>
            </button>
            {showMove && (
              <select
                value={node.parentId ?? ROOT_ID}
                onChange={(e) => {
                  onMoveNode(node.id, e.target.value);
                  setShowMove(false);
                }}
                className="w-full px-2.5 py-2 text-xs rounded-xl bg-black border border-[#172338] text-[#bfdbfe] focus:outline-none focus:border-[#60a5fa]"
              >
                {moveCandidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => onDeleteNode(node.id)}
              className="w-full px-3 py-2 text-xs font-medium rounded-xl border border-[#2a1f2d] bg-[#0b070c] hover:bg-[#1a101d] text-[#f3a8b8] cursor-pointer transition-colors flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete node{subCount > 0 ? ` (+${subCount})` : ''}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
