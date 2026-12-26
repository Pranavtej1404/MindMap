import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { getActiveNodes, getPath } from '../layout';
import type { MindNode } from '../types';

interface SearchModalProps {
  open: boolean;
  nodes: Record<string, MindNode>;
  onClose: () => void;
  onJumpTo: (id: string) => void;
}

export function SearchModal({ open, nodes, onClose, onJumpTo }: SearchModalProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const matches = getActiveNodes(nodes)
    .filter((n) => {
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        (n.description || '').toLowerCase().includes(q) ||
        (n.extras?.tag || '').toLowerCase().includes(q)
      );
    })
    .slice(0, 30);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-start justify-center p-4 pt-16"
      onClick={onClose}
    >
      <div
        className="modal-in w-full max-w-lg rounded-2xl bg-[#050914] border border-[#1f355c] shadow-[0_0_50px_rgba(37,99,235,0.22)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#16233a]">
          <Search className="w-4 h-4 text-[#60a5fa] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && matches[0]) {
                onJumpTo(matches[0].id);
                onClose();
              }
            }}
            placeholder="Search titles, descriptions, or tags…"
            className="flex-1 min-w-0 bg-transparent text-sm text-[#eff6ff] placeholder-[#4c6282] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#6d87ab] hover:text-[#eff6ff] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[380px] overflow-y-auto thin-scroll p-2 space-y-1">
          {matches.length === 0 ? (
            <div className="text-center py-8 text-xs text-[#607a9f]">
              No matching nodes found.
            </div>
          ) : (
            matches.map((node) => {
              const pathLabel = getPath(nodes, node.id)
                .map((p) => p.title)
                .join(' / ');
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => {
                    onJumpTo(node.id);
                    onClose();
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[#0b162a] border border-transparent hover:border-[#1d345c] transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#eff6ff] truncate">
                      {node.title}
                    </span>
                    {node.extras?.tag && (
                      <span className="px-1.5 py-0.5 rounded bg-[#0c1c36] text-[#93c5fd] border border-[#1f3d6e] text-[11px] shrink-0">
                        {node.extras.tag}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#6d87ab] truncate mt-0.5">{pathLabel}</div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
