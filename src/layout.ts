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

interface NodeBox {
  w: number;
  h: number;
}

/**
 * Estimates the rendered pixel bounding box of a node pill so collision
 * resolution and radial spacing adapt accurately to titles, tags, checklists,
 * and optional "Show on node" description subtitles.
 */
function estimateNodeBox(node: MindNode, level: number, childCount: number): NodeBox {
  const titleLen = (node.title || '').length;
  const charW = level === 0 ? 8.2 : 7.1;
  let w = Math.max(88, titleLen * charW + (level === 0 ? 72 : level === 1 ? 54 : 42));

  const ex = node.extras || {};
  if (ex.pin) w += 18;
  if (ex.task) w += 20;
  if (ex.tag && ex.tag.trim()) w += Math.min(110, ex.tag.trim().length * 7 + 22);
  if (ex.checklist && ex.checklist.length > 0) w += 34;
  if (ex.link && ex.link.trim() && ex.link.trim() !== 'https://') w += 16;
  if ((node.description || '').trim() && !ex.showDesc) w += 14;
  if (childCount > 0 && level > 0) w += 30;

  let h = level === 0 ? 52 : level === 1 ? 44 : 36;
  if (ex.showDesc && (node.description || '').trim()) {
    w = Math.max(w, Math.min(238, Math.max(150, node.description.trim().length * 6.4 + 28)));
    h += 20;
  }

  return { w: Math.min(w, 290), h };
}

/**
 * Dynamic weighted radial layout with adaptive ring radii and deterministic
 * rectangular AABB overlap separation.
 *
 * - Expanding a branch gives it a proportionally wider angular wedge so
 *   neighboring branches smoothly glide aside instead of colliding.
 * - Each ring expands its radius automatically if the total width of visible
 *   nodes on that ring needs more circumference.
 * - A final fast relaxation pass guarantees zero pill overlaps even with long
 *   titles, tags, or "Show on node" description subtitles.
 */
export function computeRadialLayout(
  nodes: Record<string, MindNode>,
  focusId: string,
  expanded: Set<string>
): MapLayout {
  const relPositions: Record<string, NodePosition> = {};
  const boxes: Record<string, NodeBox> = {};
  const edges: LayoutEdge[] = [];

  const root = nodes[focusId];
  if (!root || root.deletedAt) {
    return {
      positions: {},
      edges: [],
      worldW: BASE_WORLD_W,
      worldH: BASE_WORLD_H,
      cx: BASE_CX,
      cy: BASE_CY,
    };
  }

  // 1) Collect visible tree structure + compute recursive leaf weights
  const visibleKids = new Map<string, MindNode[]>();
  const weightMap = new Map<string, number>();
  const depthNodes = new Map<number, MindNode[]>();
  const angleMap = new Map<string, number>();

  function measure(node: MindNode, level: number): number {
    const kids = expanded.has(node.id) ? getChildren(nodes, node.id) : [];
    const totalKidsCount = getChildren(nodes, node.id).length;
    visibleKids.set(node.id, kids);
    boxes[node.id] = estimateNodeBox(node, level, totalKidsCount);

    const list = depthNodes.get(level) ?? [];
    list.push(node);
    depthNodes.set(level, list);

    if (kids.length === 0) {
      // Slightly more angular room for wider pills / subtitles
      const sizeFactor = Math.max(1, boxes[node.id].w / 145);
      const w = Math.min(1.85, sizeFactor);
      weightMap.set(node.id, w);
      return w;
    }

    let sum = 0;
    for (const kid of kids) {
      edges.push({ from: node.id, to: kid.id });
      sum += measure(kid, level + 1);
    }
    // Guarantee an expanded parent keeps at least its own footprint worth of arc
    const minOwn = Math.max(1, boxes[node.id].w / 150);
    const weight = Math.max(sum, minOwn);
    weightMap.set(node.id, weight);
    return weight;
  }

  measure(root, 0);

  // 2) Compute compact adaptive radius for each depth level
  const maxDepth = Math.max(0, ...Array.from(depthNodes.keys()));
  const ringRadius: number[] = [0];

  for (let d = 1; d <= maxDepth; d++) {
    const list = depthNodes.get(d) ?? [];
    let arcNeeded = 0;
    let maxNodeH = 38;
    for (const n of list) {
      const b = boxes[n.id];
      const footprint = Math.hypot(b.w * 0.36, b.h * 0.56) + 14;
      arcNeeded += footprint;
      if (b.h > maxNodeH) maxNodeH = b.h;
    }

    const prevR = ringRadius[d - 1];
    const minStep = d === 1 ? 150 : Math.max(108, maxNodeH + 68);
    // Keep rings compact; let collision separation gently nudge only where needed
    const minFromCircumference = (arcNeeded / (Math.PI * 2)) * 0.78;
    ringRadius[d] = Math.max(prevR + minStep, Math.min(prevR + minStep + 140, minFromCircumference));
  }

  // 3) Assign proportional angular wedges around the Hub, keeping children snugly anchored to parents
  relPositions[root.id] = { x: 0, y: 0, level: 0 };
  angleMap.set(root.id, -Math.PI / 2);

  function assignWedge(node: MindNode, startAngle: number, endAngle: number, level: number) {
    const kids = visibleKids.get(node.id) ?? [];
    if (!kids.length) return;

    const totalSpan = endAngle - startAngle;
    const totalWeight = kids.reduce((s, k) => s + (weightMap.get(k.id) ?? 1), 0) || 1;
    const parentPos = relPositions[node.id];
    const parentBox = boxes[node.id];
    let cursor = startAngle;

    for (let idx = 0; idx < kids.length; idx++) {
      const kid = kids[idx];
      const w = weightMap.get(kid.id) ?? 1;
      const slice = (totalSpan * w) / totalWeight;
      const mid = cursor + slice / 2;
      angleMap.set(kid.id, mid);

      if (level === 1) {
        const r = ringRadius[1];
        relPositions[kid.id] = {
          x: Math.cos(mid) * r,
          y: Math.sin(mid) * r,
          level,
        };
      } else {
        // Place children directly close to their own parent rather than a distant global ring
        const kidBox = boxes[kid.id];
        const baseStep = Math.max(
          92,
          Math.min(138, (parentBox.w + kidBox.w) * 0.22 + 52)
        );
        // Tiny alternating stagger only when a parent has 4+ direct children
        const stagger = kids.length >= 4 && idx % 2 === 1 ? 26 : 0;
        const step = baseStep + stagger;
        relPositions[kid.id] = {
          x: parentPos.x + Math.cos(mid) * step,
          y: parentPos.y + Math.sin(mid) * step,
          level,
        };
      }

      assignWedge(kid, cursor, cursor + slice, level + 1);
      cursor += slice;
    }
  }

  const topKids = visibleKids.get(root.id) ?? [];
  if (topKids.length > 0) {
    const startOffset = -Math.PI / 2 - (topKids.length === 6 ? Math.PI / 6 : Math.PI / topKids.length);
    assignWedge(root, startOffset, startOffset + Math.PI * 2, 1);
  }

  // 4) Iterative deterministic AABB collision resolution (tight breathing room, zero overlaps)
  const ids = Object.keys(relPositions);
  const gapX = 16;
  const gapY = 12;
  const iterations = Math.min(180, Math.max(64, ids.length * 2));

  for (let iter = 0; iter < iterations; iter++) {
    let anyMoved = false;

    for (let i = 0; i < ids.length; i++) {
      const idA = ids[i];
      const posA = relPositions[idA];
      const boxA = boxes[idA];

      for (let j = i + 1; j < ids.length; j++) {
        const idB = ids[j];
        const posB = relPositions[idB];
        const boxB = boxes[idB];

        let dx = posB.x - posA.x;
        let dy = posB.y - posA.y;

        const minX = (boxA.w + boxB.w) / 2 + gapX;
        const minY = (boxA.h + boxB.h) / 2 + gapY;

        const overlapX = minX - Math.abs(dx);
        const overlapY = minY - Math.abs(dy);

        if (overlapX > 0 && overlapY > 0) {
          anyMoved = true;

          // Break exact ties deterministically along their radial angle
          if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) {
            const ang = angleMap.get(idB) ?? (j * 1.1);
            dx = Math.cos(ang);
            dy = Math.sin(ang);
          }

          // Separate along the axis requiring the smallest shift (keeps graph compact)
          let pushX = 0;
          let pushY = 0;
          if (overlapX < overlapY) {
            pushX = (dx >= 0 ? 1 : -1) * overlapX;
          } else {
            pushY = (dy >= 0 ? 1 : -1) * overlapY;
          }

          // Keep the focused Hub pinned at (0, 0); push outer/deeper nodes more
          if (idA === focusId) {
            posB.x += pushX;
            posB.y += pushY;
          } else if (idB === focusId) {
            posA.x -= pushX;
            posA.y -= pushY;
          } else if (posA.level !== posB.level) {
            const outer = posB.level > posA.level ? posB : posA;
            const inner = posB.level > posA.level ? posA : posB;
            const sign = posB.level > posA.level ? 1 : -1;
            outer.x += sign * pushX * 0.8;
            outer.y += sign * pushY * 0.8;
            inner.x -= sign * pushX * 0.2;
            inner.y -= sign * pushY * 0.2;
          } else {
            posA.x -= pushX * 0.5;
            posA.y -= pushY * 0.5;
            posB.x += pushX * 0.5;
            posB.y += pushY * 0.5;
          }
        }
      }
    }

    if (!anyMoved) break;
  }

  // 5) Keep generous scrollable canvas space around the full resolved bounding box
  let maxAbsX = 0;
  let maxAbsY = 0;
  for (const id of ids) {
    const pos = relPositions[id];
    const b = boxes[id];
    maxAbsX = Math.max(maxAbsX, Math.abs(pos.x) + b.w / 2);
    maxAbsY = Math.max(maxAbsY, Math.abs(pos.y) + b.h / 2);
  }

  const padding = 420;
  const worldW = Math.max(BASE_WORLD_W, Math.ceil(((maxAbsX + padding) * 2) / 56) * 56);
  const worldH = Math.max(BASE_WORLD_H, Math.ceil(((maxAbsY + padding) * 2) / 56) * 56);
  const cx = worldW / 2;
  const cy = worldH / 2;

  const positions: Record<string, NodePosition> = {};
  for (const id of ids) {
    const p = relPositions[id];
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
