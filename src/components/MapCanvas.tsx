import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  BASE_CX,
  BASE_CY,
  BASE_WORLD_H,
  BASE_WORLD_W,
  computeRadialLayout,
  cubicPath,
  getAncestorsSet,
  getChildren,
  getDescendantsCount,
  pointOnCubic,
  type NodePosition,
} from '../layout';
import type { MindNode } from '../types';

export interface MapCanvasHandle {
  centerOnHub: (smooth?: boolean) => void;
  focusOnNode: (id: string, smooth?: boolean) => void;
  setZoom: (nextZoom: number) => void;
  getZoom: () => number;
  pulseAtNode: (id: string) => void;
}

interface MapCanvasProps {
  nodes: Record<string, MindNode>;
  focusId: string;
  selectedId: string;
  expanded: Set<string>;
  showCrossLinks: boolean;
  initialZoom: number;
  onZoomChange: (zoom: number) => void;
  onSelectNode: (id: string, toggleExpandIfBranch: boolean) => void;
  onFocusNode: (id: string) => void;
}

interface AnimNodeEntry {
  el: HTMLButtonElement;
  x: number;
  y: number;
  scale: number;
  opacity: number;
  sx: number;
  sy: number;
  sScale: number;
  sOp: number;
  tx: number;
  ty: number;
  tScale: number;
  tOp: number;
  level: number;
  parentId: string | null;
  removing: boolean;
}

interface EdgeEntry {
  path: SVGPathElement;
  glowPath: SVGPathElement;
  from: string;
  to: string;
  removing: boolean;
}

interface CrossLinkEntry {
  el: SVGPathElement;
  labelEl: HTMLButtonElement | null;
  from: string;
  to: string;
  note: string;
}

function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function renderNodeExtrasHtml(node: MindNode) {
  const ex = node.extras || {};
  const desc = (node.description || '').trim();
  const prefixParts: string[] = [];

  if (ex.pin) {
    prefixParts.push(`<span class="text-[#93c5fd]" title="Pinned">★</span>`);
  }
  if (ex.task) {
    const done = ex.task.done;
    prefixParts.push(
      `<span class="inline-flex items-center justify-center w-3.5 h-3.5 rounded border text-[10px] leading-none ${
        done
          ? 'bg-[#3b82f6] border-[#60a5fa] text-black font-bold'
          : 'border-[#3b5d94] text-transparent'
      }">✓</span>`
    );
  }

  const suffixParts: string[] = [];
  if (ex.tag && ex.tag.trim()) {
    suffixParts.push(
      `<span class="px-1.5 py-0.5 rounded bg-[#0c1c36] text-[#93c5fd] border border-[#1f3d6e] text-xs leading-none">${escapeHtml(ex.tag.trim())}</span>`
    );
  }
  if (ex.checklist && ex.checklist.length > 0) {
    const done = ex.checklist.filter((i) => i.done).length;
    suffixParts.push(
      `<span class="font-mono text-xs text-[#7fa4d9] leading-none">${done}/${ex.checklist.length}</span>`
    );
  }
  if (desc && !ex.showDesc) {
    suffixParts.push(
      `<span class="text-[#60a5fa]/85 text-xs leading-none" title="Has description">≡</span>`
    );
  }
  if (ex.link && ex.link.trim() && ex.link.trim() !== 'https://') {
    suffixParts.push(
      `<span class="text-[#60a5fa] text-xs leading-none" title="Has reference link">↗</span>`
    );
  }

  const descSubtitle =
    ex.showDesc && desc
      ? `<div class="text-xs font-normal text-[#7fa4d9] max-w-[200px] truncate mt-0.5">${escapeHtml(desc)}</div>`
      : '';

  return {
    prefix: prefixParts.join(''),
    suffix: suffixParts.join(''),
    descSubtitle,
  };
}

export const MapCanvas = forwardRef<MapCanvasHandle, MapCanvasProps>(function MapCanvas(
  {
    nodes,
    focusId,
    selectedId,
    expanded,
    showCrossLinks,
    initialZoom,
    onZoomChange,
    onSelectNode,
    onFocusNode,
  },
  ref
) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const sizerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const auraRef = useRef<HTMLDivElement | null>(null);
  const rippleLayerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const gGlowRef = useRef<SVGGElement | null>(null);
  const gCrossRef = useRef<SVGGElement | null>(null);
  const gLinesRef = useRef<SVGGElement | null>(null);
  const gParticlesRef = useRef<SVGGElement | null>(null);
  const crossLabelLayerRef = useRef<HTMLDivElement | null>(null);
  const nodeLayerRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);

  const zoomRef = useRef(initialZoom);
  const worldRef = useRef({ worldW: BASE_WORLD_W, worldH: BASE_WORLD_H, cx: BASE_CX, cy: BASE_CY });
  const hoveredRef = useRef<string | null>(null);
  const movedRef = useRef(false);
  const nodesRef = useRef(nodes);
  const focusIdRef = useRef(focusId);
  const selectedIdRef = useRef(selectedId);
  const expandedRef = useRef(expanded);
  const onSelectRef = useRef(onSelectNode);
  const onFocusRef = useRef(onFocusNode);
  const onZoomChangeRef = useRef(onZoomChange);

  nodesRef.current = nodes;
  focusIdRef.current = focusId;
  selectedIdRef.current = selectedId;
  expandedRef.current = expanded;
  onSelectRef.current = onSelectNode;
  onFocusRef.current = onFocusNode;
  onZoomChangeRef.current = onZoomChange;

  const animNodesRef = useRef<Map<string, AnimNodeEntry>>(new Map());
  const edgePathsRef = useRef<Map<string, EdgeEntry>>(new Map());
  const crossLinksRef = useRef<CrossLinkEntry[]>([]);
  const particleElsRef = useRef<SVGCircleElement[]>([]);
  // Temporary per-session drag offsets (never saved to localStorage or Supabase)
  const tempOffsetsRef = useRef<Map<string, { dx: number; dy: number }>>(new Map());
  const basePositionsRef = useRef<Record<string, NodePosition>>({});
  const draggedNodeRef = useRef<string | null>(null);
  const suppressClickIdRef = useRef<string | null>(null);
  const [tempMovedCount, setTempMovedCount] = useState(0);
  const animStartRef = useRef(0);
  const phaseRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const hasCenteredRef = useRef(false);
  const lastTapRef = useRef<{ id: string; time: number }>({ id: '', time: 0 });

  function applyWorldAndZoom(keepCenter: boolean) {
    const scroller = scrollerRef.current;
    const sizer = sizerRef.current;
    const stage = stageRef.current;
    const svg = svgRef.current;
    const aura = auraRef.current;
    if (!scroller || !sizer || !stage || !svg || !aura) return;

    const { worldW, worldH, cx, cy } = worldRef.current;
    const zoom = zoomRef.current;
    const vw = scroller.clientWidth || 360;
    const vh = scroller.clientHeight || 500;

    const prevW = parseFloat(sizer.style.width) || worldW * zoom;
    const prevH = parseFloat(sizer.style.height) || worldH * zoom;
    const fracX = (scroller.scrollLeft + vw / 2) / prevW;
    const fracY = (scroller.scrollTop + vh / 2) / prevH;

    stage.style.width = `${worldW}px`;
    stage.style.height = `${worldH}px`;
    svg.setAttribute('width', String(worldW));
    svg.setAttribute('height', String(worldH));
    aura.style.left = `${cx}px`;
    aura.style.top = `${cy}px`;

    const nextW = Math.round(worldW * zoom);
    const nextH = Math.round(worldH * zoom);
    sizer.style.width = `${nextW}px`;
    sizer.style.height = `${nextH}px`;
    stage.style.transform = `scale(${zoom})`;

    if (keepCenter) {
      scroller.scrollLeft = fracX * nextW - vw / 2;
      scroller.scrollTop = fracY * nextH - vh / 2;
    }
  }

  function centerAt(x: number, y: number, smooth = true) {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    applyWorldAndZoom(false);
    const vw = scroller.clientWidth || 360;
    const vh = scroller.clientHeight || 500;
    scroller.scrollTo({
      left: Math.max(0, x * zoomRef.current - vw / 2),
      top: Math.max(0, y * zoomRef.current - vh / 2),
      behavior: smooth ? 'smooth' : 'auto',
    });
  }

  function spawnRipple(x: number, y: number) {
    const layer = rippleLayerRef.current;
    if (!layer) return;
    const el = document.createElement('div');
    el.className = 'click-ripple';
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    layer.appendChild(el);
    window.setTimeout(() => el.remove(), 680);
  }

  function showTooltip(node: MindNode, clientX: number, clientY: number) {
    const tt = tooltipRef.current;
    if (!tt) return;
    const desc = (node.description || '').trim();
    if (!desc) {
      tt.style.opacity = '0';
      return;
    }
    tt.innerHTML = `<div class="text-xs font-semibold text-[#eff6ff] mb-0.5">${escapeHtml(node.title)}</div><div class="text-xs text-[#93c5fd]/85 leading-relaxed">${escapeHtml(desc)}</div>`;
    tt.style.left = `${Math.min(window.innerWidth - 260, Math.max(12, clientX + 14))}px`;
    tt.style.top = `${Math.min(window.innerHeight - 120, Math.max(12, clientY + 14))}px`;
    tt.style.opacity = '1';
  }

  function showCustomTooltip(title: string, body: string, clientX: number, clientY: number) {
    const tt = tooltipRef.current;
    if (!tt || !body.trim()) return;
    tt.innerHTML = `<div class="text-xs font-semibold text-[#eff6ff] mb-0.5">${escapeHtml(title)}</div><div class="text-xs text-[#93c5fd]/85 leading-relaxed">${escapeHtml(body)}</div>`;
    tt.style.left = `${Math.min(window.innerWidth - 260, Math.max(12, clientX + 14))}px`;
    tt.style.top = `${Math.min(window.innerHeight - 120, Math.max(12, clientY + 14))}px`;
    tt.style.opacity = '1';
  }

  function hideTooltip() {
    if (tooltipRef.current) tooltipRef.current.style.opacity = '0';
  }

  function applyHighlight() {
    const trace = hoveredRef.current ? getAncestorsSet(nodesRef.current, hoveredRef.current) : null;
    animNodesRef.current.forEach((an, id) => {
      if (an.removing) return;
      an.el.style.filter = trace && !trace.has(id) ? 'brightness(0.42)' : 'brightness(1)';
    });
    edgePathsRef.current.forEach((ep) => {
      const lit = !trace || (trace.has(ep.from) && trace.has(ep.to));
      ep.path.setAttribute('stroke', trace && lit ? '#93c5fd' : '#4f86d6');
      ep.path.style.opacity = trace ? (lit ? '0.96' : '0.1') : '0.52';
      ep.path.style.strokeWidth = trace && lit ? '2.4' : '1.6';
      ep.glowPath.style.opacity = trace ? (lit ? '0.38' : '0.02') : '0.16';
    });
  }

  function buildNodeInner(node: MindNode, level: number): string {
    const kids = getChildren(nodesRef.current, node.id);
    const hiddenCount = getDescendantsCount(nodesRef.current, node.id);
    const isExpanded = expandedRef.current.has(node.id);
    const isSelected = selectedIdRef.current === node.id;
    const isPinned = Boolean(node.extras?.pin);
    const isDone = Boolean(node.extras?.task?.done);
    const { prefix, suffix, descSubtitle } = renderNodeExtrasHtml(node);
    const titleClass = isDone ? 'line-through opacity-60' : '';

    if (level === 0) {
      return `<div class="canvas-node-inner hub-core px-6 py-3 rounded-2xl bg-[#050b16] text-[#eff6ff] flex flex-col items-start whitespace-nowrap border ${
        isSelected ? 'border-[#93c5fd]' : 'border-[#3b82f6]/70'
      }">
        <div class="flex items-center gap-2 font-semibold text-sm">
          <span class="w-2 h-2 rounded-full bg-[#60a5fa] shadow-[0_0_10px_#60a5fa]"></span>
          <span>${escapeHtml(node.title)}</span>${suffix}
        </div>
        ${descSubtitle}
      </div>`;
    }

    if (level === 1) {
      const badge =
        kids.length > 0
          ? `<span class="px-1.5 py-0.5 rounded-full text-xs font-mono tabular-nums ${
              isExpanded
                ? 'bg-[#102242] text-[#93c5fd] border-[#25477d]'
                : 'bg-[#081224] text-[#7fa4d9] border-[#1b3157]'
            } border">${isExpanded ? '−' : '+' + hiddenCount}</span>`
          : '';
      return `<div class="canvas-node-inner px-4 py-2.5 rounded-xl bg-[#060b16] text-[#eff6ff] flex flex-col items-start text-xs font-semibold whitespace-nowrap border" style="border-color:${
        isSelected ? '#60a5fa' : isPinned ? '#3b82f6' : '#1f355c'
      }; box-shadow:${
        isSelected
          ? '0 0 0 2px #000, 0 0 0 3px #60a5fa, 0 0 26px rgba(59,130,246,0.34)'
          : '0 0 14px rgba(37,99,235,0.12)'
      };">
        <div class="flex items-center gap-2">${prefix}<span class="${titleClass}">${escapeHtml(node.title)}</span>${suffix}${badge}</div>
        ${descSubtitle}
      </div>`;
    }

    const badge =
      kids.length > 0
        ? `<span class="text-xs font-mono text-[#7fa4d9]">${isExpanded ? '−' : '+' + hiddenCount}</span>`
        : '';
    return `<div class="canvas-node-inner px-3 py-1.5 rounded-lg bg-[#050912] text-[#dbeafe] flex flex-col items-start text-xs font-medium whitespace-nowrap border" style="border-color:${
      isSelected ? '#60a5fa' : isPinned ? '#2f5ba3' : '#192a47'
    }; box-shadow:${
      isSelected
        ? '0 0 0 2px #000, 0 0 0 3px #60a5fa, 0 0 20px rgba(59,130,246,0.32)'
        : '0 0 10px rgba(30,64,175,0.1)'
    };">
      <div class="flex items-center gap-1.5">${
        prefix ||
        `<span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:${
          isSelected ? '#93c5fd' : '#3b82f6'
        }"></span>`
      }<span class="${titleClass}">${escapeHtml(node.title)}</span>${suffix}${badge}</div>
      ${descSubtitle}
    </div>`;
  }

  function setZoom(nextZoom: number) {
    const clamped = Math.max(0.4, Math.min(1.8, nextZoom));
    zoomRef.current = clamped;
    applyWorldAndZoom(true);
    onZoomChangeRef.current(clamped);
  }

  useImperativeHandle(ref, () => ({
    centerOnHub: (smooth = true) => {
      centerAt(worldRef.current.cx, worldRef.current.cy, smooth);
    },
    focusOnNode: (id: string, smooth = true) => {
      const an = animNodesRef.current.get(id);
      if (an) centerAt(an.tx, an.ty, smooth);
      else centerAt(worldRef.current.cx, worldRef.current.cy, smooth);
    },
    setZoom,
    getZoom: () => zoomRef.current,
    pulseAtNode: (id: string) => {
      const an = animNodesRef.current.get(id);
      spawnRipple(an ? an.tx : worldRef.current.cx, an ? an.ty : worldRef.current.cy);
    },
  }));

  // Pointer drag panning + pinch zoom + Ctrl/Cmd wheel zoom
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    let dragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let scrollStartX = 0;
    let scrollStartY = 0;

    const onPointerDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement)?.closest('button')) return;
      if (e.pointerType === 'touch') return; // let native 2D touch scrolling glide freely
      dragging = true;
      movedRef.current = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      scrollStartX = scroller.scrollLeft;
      scrollStartY = scroller.scrollTop;
      scroller.classList.add('is-dragging');
      scroller.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) movedRef.current = true;
      scroller.scrollLeft = scrollStartX - dx;
      scroller.scrollTop = scrollStartY - dy;
    };

    const onPointerUp = () => {
      dragging = false;
      scroller.classList.remove('is-dragging');
      window.setTimeout(() => {
        movedRef.current = false;
      }, 0);
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom(zoomRef.current * (e.deltaY < 0 ? 1.1 : 0.9));
    };

    // Two-finger pinch zoom for touchscreens
    let pinchDist = 0;
    let pinchZoom = zoomRef.current;
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        pinchDist = Math.hypot(dx, dy);
        pinchZoom = zoomRef.current;
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchDist > 0) {
        e.preventDefault();
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        setZoom(pinchZoom * (dist / pinchDist));
      }
    };
    const onTouchEnd = () => {
      pinchDist = 0;
    };

    scroller.addEventListener('pointerdown', onPointerDown);
    scroller.addEventListener('pointermove', onPointerMove);
    scroller.addEventListener('pointerup', onPointerUp);
    scroller.addEventListener('pointercancel', onPointerUp);
    scroller.addEventListener('wheel', onWheel, { passive: false });
    scroller.addEventListener('touchstart', onTouchStart, { passive: true });
    scroller.addEventListener('touchmove', onTouchMove, { passive: false });
    scroller.addEventListener('touchend', onTouchEnd, { passive: true });

    return () => {
      scroller.removeEventListener('pointerdown', onPointerDown);
      scroller.removeEventListener('pointermove', onPointerMove);
      scroller.removeEventListener('pointerup', onPointerUp);
      scroller.removeEventListener('pointercancel', onPointerUp);
      scroller.removeEventListener('wheel', onWheel);
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchmove', onTouchMove);
      scroller.removeEventListener('touchend', onTouchEnd);
    };
  }, []);

  // Unified rAF animation loop
  useEffect(() => {
    const animDuration = 440;

    function tick(now: number) {
      const rawT = Math.min(1, (now - animStartRef.current) / animDuration);
      const t = easeOutQuart(rawT);

      const toDelete: string[] = [];
      animNodesRef.current.forEach((an, id) => {
        an.x = an.sx + (an.tx - an.sx) * t;
        an.y = an.sy + (an.ty - an.sy) * t;
        an.scale = an.sScale + (an.tScale - an.sScale) * t;
        an.opacity = an.sOp + (an.tOp - an.sOp) * t;
        an.el.style.transform = `translate3d(${an.x.toFixed(2)}px, ${an.y.toFixed(2)}px, 0) translate(-50%, -50%) scale(${an.scale.toFixed(3)})`;
        an.el.style.opacity = an.opacity.toFixed(3);
        if (an.removing && rawT >= 1) toDelete.push(id);
      });

      const edgeDelete: string[] = [];
      let pIdx = 0;
      phaseRef.current = (phaseRef.current + 0.0046) % 1;
      const particles = particleElsRef.current;

      edgePathsRef.current.forEach((ep, key) => {
        const n1 = animNodesRef.current.get(ep.from);
        const n2 = animNodesRef.current.get(ep.to);
        if (!n1 || !n2) {
          edgeDelete.push(key);
          return;
        }
        const d = cubicPath(n1.x, n1.y, n2.x, n2.y);
        ep.path.setAttribute('d', d);
        ep.glowPath.setAttribute('d', d);
        if (ep.removing) {
          ep.path.style.opacity = (0.52 * (1 - rawT)).toFixed(2);
          ep.glowPath.style.opacity = (0.16 * (1 - rawT)).toFixed(2);
          if (rawT >= 1) edgeDelete.push(key);
        } else if (pIdx < particles.length) {
          const dot = particles[pIdx++];
          const pt = pointOnCubic(n1.x, n1.y, n2.x, n2.y, (phaseRef.current + pIdx * 0.21) % 1);
          dot.setAttribute('cx', pt.x.toFixed(1));
          dot.setAttribute('cy', pt.y.toFixed(1));
          dot.setAttribute('opacity', (0.62 * Math.min(n1.opacity, n2.opacity)).toFixed(2));
        }
      });

      for (const cl of crossLinksRef.current) {
        const n1 = animNodesRef.current.get(cl.from);
        const n2 = animNodesRef.current.get(cl.to);
        if (!n1 || !n2) continue;
        const mx = (n1.x + n2.x) / 2;
        const my = (n1.y + n2.y) / 2 - 46;
        cl.el.setAttribute(
          'd',
          `M ${n1.x.toFixed(1)} ${n1.y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${n2.x.toFixed(1)} ${n2.y.toFixed(1)}`
        );
        if (cl.labelEl) {
          // Quadratic Bezier midpoint at t = 0.5
          const lx = 0.25 * n1.x + 0.5 * mx + 0.25 * n2.x;
          const ly = 0.25 * n1.y + 0.5 * my + 0.25 * n2.y;
          cl.labelEl.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0) translate(-50%, -50%)`;
          cl.labelEl.style.opacity = Math.min(n1.opacity, n2.opacity).toFixed(3);
        }
      }

      for (const id of toDelete) {
        animNodesRef.current.get(id)?.el.remove();
        animNodesRef.current.delete(id);
      }
      for (const key of edgeDelete) {
        const ep = edgePathsRef.current.get(key);
        ep?.path.remove();
        ep?.glowPath.remove();
        edgePathsRef.current.delete(key);
      }

      rafRef.current = requestAnimationFrame(tick);
    }

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, []);

  // Reconcile layout whenever graph state changes
  useEffect(() => {
    const nodeLayer = nodeLayerRef.current;
    const gGlow = gGlowRef.current;
    const gCross = gCrossRef.current;
    const gLines = gLinesRef.current;
    const gParticles = gParticlesRef.current;
    if (!nodeLayer || !gGlow || !gCross || !gLines || !gParticles) return;

    const layout = computeRadialLayout(nodes, focusId, expanded);
    const prevWorld = worldRef.current;
    const worldChanged =
      prevWorld.worldW !== layout.worldW || prevWorld.worldH !== layout.worldH;
    const shiftX = layout.cx - prevWorld.cx;
    const shiftY = layout.cy - prevWorld.cy;

    worldRef.current = {
      worldW: layout.worldW,
      worldH: layout.worldH,
      cx: layout.cx,
      cy: layout.cy,
    };

    if (worldChanged) {
      // Preserve visual continuity when world expands to fit deep branches
      animNodesRef.current.forEach((an) => {
        an.x += shiftX;
        an.y += shiftY;
        an.sx += shiftX;
        an.sy += shiftY;
      });
      applyWorldAndZoom(false);
      const scroller = scrollerRef.current;
      if (scroller && hasCenteredRef.current) {
        scroller.scrollLeft += shiftX * zoomRef.current;
        scroller.scrollTop += shiftY * zoomRef.current;
      }
    } else if (!hasCenteredRef.current) {
      applyWorldAndZoom(false);
    }

    const seen = new Set<string>();
    const positions: Record<string, NodePosition> = layout.positions;
    basePositionsRef.current = positions;

    for (const [id, basePos] of Object.entries(positions)) {
      const offset = tempOffsetsRef.current.get(id);
      const pos: NodePosition = offset
        ? { x: basePos.x + offset.dx, y: basePos.y + offset.dy, level: basePos.level }
        : basePos;
      seen.add(id);
      const node = nodes[id];
      if (!node) continue;
      let an = animNodesRef.current.get(id);

      if (!an) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'canvas-node cursor-grab active:cursor-grabbing bg-transparent border-0 p-0 focus:outline-none';
        btn.style.touchAction = 'none';
        let sx = layout.cx;
        let sy = layout.cy;
        const pAn = node.parentId ? animNodesRef.current.get(node.parentId) : undefined;
        if (pAn) {
          sx = pAn.x;
          sy = pAn.y;
        } else if (node.parentId && positions[node.parentId]) {
          sx = positions[node.parentId].x;
          sy = positions[node.parentId].y;
        }

        an = {
          el: btn,
          x: sx,
          y: sy,
          scale: 0.35,
          opacity: 0,
          sx,
          sy,
          sScale: 0.35,
          sOp: 0,
          tx: pos.x,
          ty: pos.y,
          tScale: 1,
          tOp: 1,
          level: pos.level,
          parentId: node.parentId,
          removing: false,
        };

        // Temporary drag-to-place (in-memory only; resets on refresh/restart)
        let pointerActive = false;
        let didDrag = false;
        let dragStartX = 0;
        let dragStartY = 0;
        let startDx = 0;
        let startDy = 0;
        let activePointerId = -1;

        btn.onpointerdown = (ev) => {
          if (ev.button !== 0 && ev.pointerType === 'mouse') return;
          ev.stopPropagation();
          pointerActive = true;
          didDrag = false;
          activePointerId = ev.pointerId;
          dragStartX = ev.clientX;
          dragStartY = ev.clientY;
          const existingOffset = tempOffsetsRef.current.get(id) ?? { dx: 0, dy: 0 };
          startDx = existingOffset.dx;
          startDy = existingOffset.dy;
          btn.setPointerCapture(ev.pointerId);
        };

        btn.onpointermove = (ev) => {
          if (!pointerActive || ev.pointerId !== activePointerId) return;
          const screenDx = ev.clientX - dragStartX;
          const screenDy = ev.clientY - dragStartY;
          if (!didDrag) {
            if (Math.hypot(screenDx, screenDy) < 6) return;
            didDrag = true;
            draggedNodeRef.current = id;
            hideTooltip();
            btn.style.zIndex = '30';
          }
          ev.stopPropagation();
          const base = basePositionsRef.current[id];
          const curAn = animNodesRef.current.get(id);
          if (!base || !curAn) return;

          const worldDx = startDx + screenDx / zoomRef.current;
          const worldDy = startDy + screenDy / zoomRef.current;
          tempOffsetsRef.current.set(id, { dx: worldDx, dy: worldDy });

          const nx = base.x + worldDx;
          const ny = base.y + worldDy;
          curAn.x = nx;
          curAn.y = ny;
          curAn.sx = nx;
          curAn.sy = ny;
          curAn.tx = nx;
          curAn.ty = ny;
        };

        const finishNodeDrag = (ev: PointerEvent) => {
          if (!pointerActive || ev.pointerId !== activePointerId) return;
          pointerActive = false;
          if (btn.hasPointerCapture(ev.pointerId)) {
            btn.releasePointerCapture(ev.pointerId);
          }
          if (didDrag) {
            didDrag = false;
            draggedNodeRef.current = null;
            suppressClickIdRef.current = id;
            const curAn = animNodesRef.current.get(id);
            if (curAn) {
              btn.style.zIndex = curAn.level === 0 ? '12' : curAn.level === 1 ? '10' : '8';
            }
            setTempMovedCount(tempOffsetsRef.current.size);
            window.setTimeout(() => {
              if (suppressClickIdRef.current === id) suppressClickIdRef.current = null;
            }, 60);
          }
        };

        btn.onpointerup = finishNodeDrag;
        btn.onpointercancel = finishNodeDrag;

        btn.onmouseenter = (ev) => {
          if (draggedNodeRef.current) return;
          hoveredRef.current = id;
          applyHighlight();
          const current = nodesRef.current[id];
          if (current) showTooltip(current, ev.clientX, ev.clientY);
        };
        btn.onmousemove = (ev) => {
          if (draggedNodeRef.current) return;
          if (hoveredRef.current === id) {
            const current = nodesRef.current[id];
            if (current) showTooltip(current, ev.clientX, ev.clientY);
          }
        };
        btn.onmouseleave = () => {
          hoveredRef.current = null;
          applyHighlight();
          hideTooltip();
        };
        btn.onclick = (ev) => {
          ev.stopPropagation();
          if (movedRef.current || suppressClickIdRef.current === id) return;
          hideTooltip();
          const now = Date.now();
          const isDoubleTap =
            lastTapRef.current.id === id && now - lastTapRef.current.time < 320;
          lastTapRef.current = { id, time: now };

          const currentAn = animNodesRef.current.get(id);
          if (currentAn) spawnRipple(currentAn.tx, currentAn.ty);

          if (isDoubleTap) {
            onFocusRef.current(id);
            return;
          }
          onSelectRef.current(id, id !== focusIdRef.current);
        };

        nodeLayer.appendChild(btn);
        animNodesRef.current.set(id, an);
      } else {
        an.sx = an.x;
        an.sy = an.y;
        an.sScale = an.scale;
        an.sOp = an.opacity;
        an.tx = pos.x;
        an.ty = pos.y;
        an.tScale = 1;
        an.tOp = 1;
        an.level = pos.level;
        an.parentId = node.parentId;
        an.removing = false;
      }

      an.el.style.zIndex = pos.level === 0 ? '12' : pos.level === 1 ? '10' : '8';
      an.el.style.pointerEvents = 'auto';
      an.el.innerHTML = buildNodeInner(node, pos.level);
    }

    animNodesRef.current.forEach((an, id) => {
      if (!seen.has(id) && !an.removing) {
        an.removing = true;
        an.sx = an.x;
        an.sy = an.y;
        an.sScale = an.scale;
        an.sOp = an.opacity;
        const pPos = (an.parentId && positions[an.parentId]) || {
          x: layout.cx,
          y: layout.cy,
        };
        an.tx = pPos.x;
        an.ty = pPos.y;
        an.tScale = 0.25;
        an.tOp = 0;
        an.el.style.pointerEvents = 'none';
      }
    });

    const edgeSeen = new Set<string>();
    for (const e of layout.edges) {
      const key = `${e.from}->${e.to}`;
      edgeSeen.add(key);
      if (!edgePathsRef.current.has(key)) {
        const glowPath = document.createElementNS(SVG_NS, 'path');
        glowPath.setAttribute('fill', 'none');
        glowPath.setAttribute('stroke', '#3b82f6');
        glowPath.setAttribute('stroke-width', '7');
        glowPath.setAttribute('stroke-linecap', 'round');
        glowPath.style.opacity = '0.16';
        glowPath.style.filter = 'blur(4px)';
        glowPath.style.transition = 'opacity 0.2s ease';

        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', '#4f86d6');
        path.setAttribute('stroke-width', '1.6');
        path.setAttribute('stroke-linecap', 'round');
        path.style.opacity = '0.52';
        path.style.transition = 'opacity 0.2s ease, stroke 0.2s ease, stroke-width 0.2s ease';

        gGlow.appendChild(glowPath);
        gLines.appendChild(path);
        edgePathsRef.current.set(key, {
          path,
          glowPath,
          from: e.from,
          to: e.to,
          removing: false,
        });
      } else {
        edgePathsRef.current.get(key)!.removing = false;
      }
    }
    edgePathsRef.current.forEach((ep, key) => {
      if (!edgeSeen.has(key)) ep.removing = true;
    });

    // Cross-links (with optional description pills positioned along the curve midpoint)
    crossLinksRef.current = [];
    gCross.innerHTML = '';
    const crossLabelLayer = crossLabelLayerRef.current;
    if (crossLabelLayer) crossLabelLayer.innerHTML = '';
    if (showCrossLinks) {
      const drawn = new Set<string>();
      for (const id of Object.keys(positions)) {
        const node = nodes[id];
        if (!node) continue;
        for (const tid of node.links || []) {
          if (!positions[tid]) continue;
          const key = [id, tid].sort().join('::');
          if (drawn.has(key)) continue;
          drawn.add(key);

          const targetNode = nodes[tid];
          const note = (
            node.extras?.linkNotes?.[tid] ||
            targetNode?.extras?.linkNotes?.[id] ||
            ''
          ).trim();

          const cl = document.createElementNS(SVG_NS, 'path');
          cl.setAttribute('fill', 'none');
          cl.setAttribute('stroke', note ? '#5386d4' : '#3b64a3');
          cl.setAttribute('stroke-width', note ? '1.45' : '1.2');
          cl.setAttribute('class', 'cross-link-line');
          gCross.appendChild(cl);

          let labelEl: HTMLButtonElement | null = null;
          if (note && crossLabelLayer) {
            labelEl = document.createElement('button');
            labelEl.type = 'button';
            labelEl.className =
              'absolute left-0 top-0 max-w-[170px] truncate px-2 py-0.5 rounded-full bg-[#040914]/95 border border-[#1f3b6b] hover:border-[#60a5fa] text-[11px] font-medium text-[#93c5fd] shadow-[0_0_12px_rgba(37,99,235,0.18)] cursor-pointer transition-colors whitespace-nowrap';
            labelEl.textContent = note;
            labelEl.style.zIndex = '6';
            labelEl.onmouseenter = (ev) => {
              cl.setAttribute('stroke', '#93c5fd');
              cl.setAttribute('stroke-width', '2.1');
              showCustomTooltip(
                `${node.title} ⇄ ${targetNode?.title ?? ''}`,
                note,
                ev.clientX,
                ev.clientY
              );
            };
            labelEl.onmousemove = (ev) => {
              showCustomTooltip(
                `${node.title} ⇄ ${targetNode?.title ?? ''}`,
                note,
                ev.clientX,
                ev.clientY
              );
            };
            labelEl.onmouseleave = () => {
              cl.setAttribute('stroke', '#5386d4');
              cl.setAttribute('stroke-width', '1.45');
              hideTooltip();
            };
            labelEl.onclick = (ev) => {
              ev.stopPropagation();
              hideTooltip();
              onSelectRef.current(id, false);
            };
            crossLabelLayer.appendChild(labelEl);
          }

          crossLinksRef.current.push({ el: cl, labelEl, from: id, to: tid, note });
        }
      }
    }

    // Synapse flow particles
    while (particleElsRef.current.length < layout.edges.length) {
      const dot = document.createElementNS(SVG_NS, 'circle');
      dot.setAttribute('r', '2.2');
      dot.setAttribute('fill', '#93c5fd');
      dot.style.filter = 'drop-shadow(0 0 4px #60a5fa)';
      gParticles.appendChild(dot);
      particleElsRef.current.push(dot);
    }
    while (particleElsRef.current.length > layout.edges.length) {
      particleElsRef.current.pop()?.remove();
    }

    animStartRef.current = performance.now();
    applyHighlight();

    if (!hasCenteredRef.current) {
      hasCenteredRef.current = true;
      requestAnimationFrame(() => centerAt(layout.cx, layout.cy, false));
    }
  }, [nodes, focusId, selectedId, expanded, showCrossLinks]);

  return (
    <div className="relative w-full h-full bg-black">
      <div ref={scrollerRef} className="map-scroller amoled-grid w-full h-full relative">
        <div ref={sizerRef} className="relative">
          <div ref={stageRef} className="relative origin-top-left">
            <div ref={auraRef} className="pointer-events-none absolute">
              <div className="hub-ring" />
              <div className="hub-ring delay-1" />
              <div className="hub-ring delay-2" />
            </div>
            <div ref={rippleLayerRef} className="absolute inset-0 pointer-events-none" />
            <svg ref={svgRef} className="absolute inset-0 pointer-events-none">
              <g ref={gGlowRef} />
              <g ref={gCrossRef} />
              <g ref={gLinesRef} />
              <g ref={gParticlesRef} />
            </svg>
            <div ref={crossLabelLayerRef} className="absolute inset-0 pointer-events-none [&>button]:pointer-events-auto" />
            <div ref={nodeLayerRef} className="absolute inset-0" />
          </div>
        </div>
      </div>

      {/* Floating description hover preview */}
      <div
        ref={tooltipRef}
        className="pointer-events-none fixed z-40 max-w-[240px] px-3 py-2 rounded-xl bg-[#040914]/95 border border-[#244275] shadow-[0_0_24px_rgba(37,99,235,0.28)] transition-opacity duration-150 opacity-0"
        style={{ left: -9999, top: -9999 }}
      />

      {/* Temporary layout reset pill (only appears after dragging a node) */}
      {tempMovedCount > 0 && (
        <button
          type="button"
          onClick={() => {
            tempOffsetsRef.current.clear();
            setTempMovedCount(0);
            const bases = basePositionsRef.current;
            animNodesRef.current.forEach((an, id) => {
              const b = bases[id];
              if (!b || an.removing) return;
              an.sx = an.x;
              an.sy = an.y;
              an.sScale = an.scale;
              an.sOp = an.opacity;
              an.tx = b.x;
              an.ty = b.y;
              an.tScale = 1;
              an.tOp = 1;
            });
            animStartRef.current = performance.now();
          }}
          className="absolute top-3 left-3 z-20 px-3 py-1.5 rounded-full bg-[#050c1a]/95 border border-[#244275] hover:border-[#60a5fa] text-xs font-medium text-[#93c5fd] shadow-[0_0_18px_rgba(37,99,235,0.22)] cursor-pointer transition-all active:scale-95"
        >
          Reset moved ({tempMovedCount})
        </button>
      )}
    </div>
  );
});
