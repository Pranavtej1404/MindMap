import type { MindNode } from './types';

export interface NodePosition {
  x: number;
  y: number;
  level: number;
}

export interface LayoutEdge {
  from: string;
  to: string;
}

export interface MapLayout {
  positions: Record<string, NodePosition>;
  edges: LayoutEdge[];
  worldW: number;
  worldH: number;
  cx: number;
  cy: number;
}

export const BASE_WORLD_W = 2000;
export const BASE_WORLD_H = 1500;
export const BASE_CX = BASE_WORLD_W / 2;
export const BASE_CY = BASE_WORLD_H / 2;

export function getActiveNodes(nodes: Record<string, MindNode>): MindNode[] {
  return Object.values(nodes).filter((n) => !n.deletedAt);
}

export function getChildren(nodes: Record<string, MindNode>, parentId: string): MindNode[] {
  return Object.values(nodes)
    .filter((n) => !n.deletedAt && n.parentId === parentId)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title));
}

export function getDescendantsCount(nodes: Record<string, MindNode>, id: string): number {
  const kids = getChildren(nodes, id);
  return kids.reduce((sum, kid) => sum + 1 + getDescendantsCount(nodes, kid.id), 0);
}

export function getDescendantIds(nodes: Record<string, MindNode>, id: string): Set<string> {
  const out = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const kid of getChildren(nodes, cur)) {
      if (!out.has(kid.id)) {
        out.add(kid.id);
        stack.push(kid.id);
      }
    }
  }
  return out;
}

export function getPath(nodes: Record<string, MindNode>, id: string): MindNode[] {
  const path: MindNode[] = [];
  const guard = new Set<string>();
  let cur: MindNode | undefined = nodes[id];
  while (cur && !cur.deletedAt && !guard.has(cur.id)) {
    guard.add(cur.id);
    path.unshift(cur);
    cur = cur.parentId ? nodes[cur.parentId] : undefined;
  }
  return path;
}

export function getAncestorsSet(nodes: Record<string, MindNode>, id: string): Set<string> {
  const set = new Set<string>();
  for (const n of getPath(nodes, id)) set.add(n.id);
  return set;
}

export function computeRadialLayout(
  nodes: Record<string, MindNode>,
  focusId: string,
  expanded: Set<string>
): MapLayout {
  const relPositions: Record<string, NodePosition> = {};
  const edges: LayoutEdge[] = [];

  if (!nodes[focusId] || nodes[focusId].deletedAt) {
    return {
      positions: {},
      edges: [],
      worldW: BASE_WORLD_W,
      worldH: BASE_WORLD_H,
      cx: BASE_CX,
      cy: BASE_CY,
    };
  }

  // Compute relative coordinates around (0, 0) first
  relPositions[focusId] = { x: 0, y: 0, level: 0 };

  const level1 = getChildren(nodes, focusId);
  const r1 = level1.length <= 2 ? 205 : level1.length <= 4 ? 220 : 240;

  function placeSubtree(
    parentId: string,
    angle: number,
    spread: number,
    level: number,
    radius: number
  ) {
    const kids = getChildren(nodes, parentId);
    if (!kids.length || !expanded.has(parentId)) return;

    const maxSpread = Math.min(spread, Math.max(0.28, kids.length * 0.42));
    const start = angle - maxSpread / 2;
    const step = kids.length === 1 ? 0 : maxSpread / (kids.length - 1);

    kids.forEach((child, idx) => {
      const a = kids.length === 1 ? angle : start + idx * step;
      const stagger = kids.length > 3 && idx % 2 === 1 ? 38 : 0;
      const r = radius + stagger;
      relPositions[child.id] = {
        x: Math.cos(a) * r,
        y: Math.sin(a) * r,
        level,
      };
      edges.push({ from: parentId, to: child.id });

      if (expanded.has(child.id)) {
        const nextSpread = Math.max(0.42, maxSpread / Math.max(1.15, kids.length * 0.65));
        placeSubtree(child.id, a, nextSpread, level + 1, radius + 190);
      }
    });
  }

  if (level1.length && expanded.has(focusId)) {
    const step = (Math.PI * 2) / level1.length;
    const startOffset = -Math.PI / 2 - (level1.length === 6 ? Math.PI / 6 : 0);

    level1.forEach((child, idx) => {
      const angle = startOffset + idx * step;
      relPositions[child.id] = {
        x: Math.cos(angle) * r1,
        y: Math.sin(angle) * r1,
        level: 1,
      };
      edges.push({ from: focusId, to: child.id });

      if (expanded.has(child.id)) {
        const kids = getChildren(nodes, child.id);
        const sector = Math.min(1.16, step * 0.9);
        const childSpread = kids.length === 1 ? 0 : sector;
        const childStart = angle - childSpread / 2;
        const childStep = kids.length === 1 ? 0 : childSpread / (kids.length - 1);

        kids.forEach((grand, gIdx) => {
          const ga = kids.length === 1 ? angle : childStart + gIdx * childStep;
          const r2 = 440 + (kids.length > 3 && gIdx % 2 === 1 ? 52 : 0);
          relPositions[grand.id] = {
            x: Math.cos(ga) * r2,
            y: Math.sin(ga) * r2,
            level: 2,
          };
          edges.push({ from: child.id, to: grand.id });

          if (expanded.has(grand.id)) {
            placeSubtree(grand.id, ga, Math.max(0.55, sector / Math.max(1.2, kids.length * 0.65)), 3, r2 + 190);
          }
        });
      }
    });
  }

  // Ensure generous scrollable breathing room around the farthest node in every direction
  let maxRadius = 0;
  for (const pos of Object.values(relPositions)) {
    maxRadius = Math.max(maxRadius, Math.abs(pos.x), Math.abs(pos.y));
  }

  const padding = 460;
  const worldW = Math.max(BASE_WORLD_W, Math.ceil((maxRadius + padding) * 2 / 56) * 56);
  const worldH = Math.max(BASE_WORLD_H, Math.ceil((maxRadius + padding) * 2 / 56) * 56);
  const cx = worldW / 2;
  const cy = worldH / 2;

  const positions: Record<string, NodePosition> = {};
  for (const [id, p] of Object.entries(relPositions)) {
    positions[id] = { x: cx + p.x, y: cy + p.y, level: p.level };
  }

  return { positions, edges, worldW, worldH, cx, cy };
}

export function cubicPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = (x2 - x1) * 0.44;
  const dy = (y2 - y1) * 0.14;
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${(y1 + dy).toFixed(1)}, ${(x2 - dx).toFixed(1)} ${(y2 - dy).toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

export function pointOnCubic(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  t: number
): { x: number; y: number } {
  const dx = (x2 - x1) * 0.44;
  const dy = (y2 - y1) * 0.14;
  const cx1 = x1 + dx;
  const cy1 = y1 + dy;
  const cx2 = x2 - dx;
  const cy2 = y2 - dy;
  const u = 1 - t;
  return {
    x: u * u * u * x1 + 3 * u * u * t * cx1 + 3 * u * t * t * cx2 + t * t * t * x2,
    y: u * u * u * y1 + 3 * u * u * t * cy1 + 3 * u * t * t * cy2 + t * t * t * y2,
  };
}
