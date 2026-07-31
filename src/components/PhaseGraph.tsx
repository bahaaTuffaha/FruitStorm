import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Fruit, Phase, PhasePosition } from '../types';
import {
  FRUIT_DETAIL_WIDTH,
  PHASE_NODE_GAP,
  PHASE_NODE_WIDTH,
} from '../types';
import { resolvePhasePosition } from '../lib/phaseLayout';
import {
  defaultFruitDetailPosition,
  resolveExpansionPosition,
} from '../lib/fruitDetailLayout';
import { FruitDetailBox } from './FruitDetailBox';

interface Size {
  w: number;
  h: number;
}

export interface FruitDetailHandlers {
  detailElapsedMs: Record<string, number>;
  onRegenerate: (phaseId: string, fruitId: string) => void;
  onContinue: (phaseId: string, fruitId: string) => void;
  onClose: (phaseId: string, fruitId: string) => void;
  onBodyCommit: (phaseId: string, fruitId: string, body: string) => void;
  onPositionChange: (
    phaseId: string,
    fruitId: string,
    position: PhasePosition,
  ) => void;
}

interface PhaseGraphProps {
  phases: Phase[];
  showNextPhaseCta: boolean;
  nextPhaseTitle?: string;
  onNextPhase: () => void;
  onPhasePositionChange: (phaseId: string, position: PhasePosition) => void;
  renderPhase: (phase: Phase, index: number) => React.ReactNode;
  fruitDetail?: FruitDetailHandlers;
}

function detailDragId(phaseId: string, fruitId: string) {
  return `detail:${phaseId}:${fruitId}`;
}

function parseDetailDragId(
  id: string,
): { phaseId: string; fruitId: string } | null {
  if (!id.startsWith('detail:')) return null;
  const parts = id.split(':');
  if (parts.length < 3) return null;
  return { phaseId: parts[1], fruitId: parts.slice(2).join(':') };
}

const CTA_ID = '__next-phase-cta__';
const CTA_W = 132;
const CTA_H = 44;
const PAD = 48;

function readPanZoomScale(el: HTMLElement | null): number {
  const content = el?.closest('.panzoom-content') as HTMLElement | null;
  if (!content) return 1;
  const t = content.style.transform || '';
  const m = t.match(/scale\(([^)]+)\)/);
  if (m) {
    const scale = parseFloat(m[1]);
    if (Number.isFinite(scale) && scale > 0) return scale;
  }
  // Fallback via layout ratio
  if (content.offsetWidth > 0) {
    return content.getBoundingClientRect().width / content.offsetWidth;
  }
  return 1;
}

function edgePath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): string {
  const dx = Math.max(40, (x2 - x1) * 0.45);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

export function PhaseGraph({
  phases,
  showNextPhaseCta,
  nextPhaseTitle = 'Next Phase',
  onNextPhase,
  onPhasePositionChange,
  renderPhase,
  fruitDetail,
}: PhaseGraphProps) {
  const graphRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [sizes, setSizes] = useState<Record<string, Size>>({});
  /** Live drag overrides (not yet persisted). */
  const [dragPos, setDragPos] = useState<Record<string, PhasePosition>>({});
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  /** Screen→content anchors for fruit → detail edges (keyed phaseId:fruitId). */
  const [fruitAnchors, setFruitAnchors] = useState<
    Record<string, { x: number; y: number }>
  >({});

  const measure = useCallback(() => {
    const next: Record<string, Size> = {};
    nodeRefs.current.forEach((el, id) => {
      next[id] = { w: el.offsetWidth, h: el.offsetHeight };
    });
    setSizes((prev) => {
      const keys = Object.keys(next);
      if (
        keys.length === Object.keys(prev).length &&
        keys.every((k) => prev[k]?.w === next[k].w && prev[k]?.h === next[k].h)
      ) {
        return prev;
      }
      return next;
    });

    // Measure real fruit pill positions for detail link start points
    const graphEl = graphRef.current;
    if (!graphEl) return;
    const scale = readPanZoomScale(graphEl);
    const graphRect = graphEl.getBoundingClientRect();
    const anchors: Record<string, { x: number; y: number }> = {};
    graphEl.querySelectorAll<HTMLElement>('[data-fruit-id]').forEach((fruitEl) => {
      const fruitId = fruitEl.dataset.fruitId;
      const phaseId = fruitEl.dataset.phaseId;
      if (!fruitId || !phaseId) return;
      const fruitRect = fruitEl.getBoundingClientRect();
      // Convert screen delta under the same CSS transform into content coords
      const x = (fruitRect.right - graphRect.left) / scale;
      const y =
        (fruitRect.top + fruitRect.height / 2 - graphRect.top) / scale;
      anchors[`${phaseId}:${fruitId}`] = {
        x: Math.round(x),
        y: Math.round(y),
      };
    });
    setFruitAnchors((previous) => {
      const prevKeys = Object.keys(previous);
      const nextKeys = Object.keys(anchors);
      if (
        prevKeys.length === nextKeys.length &&
        nextKeys.every(
          (key) =>
            previous[key]?.x === anchors[key]?.x &&
            previous[key]?.y === anchors[key]?.y,
        )
      ) {
        return previous;
      }
      return anchors;
    });
  }, []);

  useLayoutEffect(() => {
    measure();
    const ro = new ResizeObserver(() => measure());
    nodeRefs.current.forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [phases, showNextPhaseCta, measure, dragPos]);

  const phaseIdsKey = phases.map((phase) => phase.id).join('|');

  useEffect(() => {
    // Drop overrides for removed phases, or once persisted position matches.
    setDragPos((previous) => {
      let changed = false;
      const next: Record<string, PhasePosition> = {};
      for (const phase of phases) {
        const live = previous[phase.id];
        if (!live) continue;
        if (
          phase.position &&
          phase.position.x === live.x &&
          phase.position.y === live.y
        ) {
          changed = true;
          continue; // synced — drop override
        }
        next[phase.id] = live;
      }
      if (
        !changed &&
        Object.keys(next).length === Object.keys(previous).length
      ) {
        return previous;
      }
      return next;
    });
  }, [phases, phaseIdsKey]);

  const getPos = useCallback(
    (index: number): PhasePosition => {
      const phase = phases[index];
      if (!phase) return { x: 0, y: 0 };
      if (dragPos[phase.id]) return dragPos[phase.id];
      return resolvePhasePosition(
        phases.map((item) =>
          dragPos[item.id]
            ? { ...item, position: dragPos[item.id] }
            : item,
        ),
        index,
      );
    },
    [phases, dragPos],
  );

  const ctaPos = useMemo((): PhasePosition | null => {
    if (!showNextPhaseCta || phases.length === 0) return null;
    const lastIndex = phases.length - 1;
    const last = getPos(lastIndex);
    const lastSize = sizes[phases[lastIndex].id] ?? {
      w: PHASE_NODE_WIDTH,
      h: 200,
    };
    return {
      x: last.x + lastSize.w + PHASE_NODE_GAP,
      y: last.y + lastSize.h / 2 - CTA_H / 2,
    };
  }, [showNextPhaseCta, phases, getPos, sizes]);

  type DetailPlacement = {
    phaseId: string;
    fruitId: string;
    fruit: Fruit;
    fruitIndex: number;
    position: PhasePosition;
    fromX: number;
    fromY: number;
  };

  const detailPlacements = useMemo((): DetailPlacement[] => {
    const list: DetailPlacement[] = [];
    phases.forEach((phase, phaseIndex) => {
      const phasePos = getPos(phaseIndex);
      const phaseSize = sizes[phase.id] ?? { w: PHASE_NODE_WIDTH, h: 200 };
      phase.fruits.forEach((fruit, fruitIndex) => {
        if (!fruit.expansion) return;
        const dragKey = detailDragId(phase.id, fruit.id);
        const fallback = defaultFruitDetailPosition(phasePos, fruitIndex);
        const stored = resolveExpansionPosition(fruit.expansion, fallback);
        const position = dragPos[dragKey] ?? stored;
        const measured = fruitAnchors[`${phase.id}:${fruit.id}`];
        // Prefer measured fruit pill edge; fall back to phase column estimate
        const fromX = measured?.x ?? phasePos.x + phaseSize.w;
        const fromY =
          measured?.y ?? phasePos.y + 64 + fruitIndex * 78 + 28;
        list.push({
          phaseId: phase.id,
          fruitId: fruit.id,
          fruit,
          fruitIndex,
          position,
          fromX,
          fromY,
        });
      });
    });
    return list;
  }, [phases, getPos, sizes, dragPos, fruitAnchors]);

  const bounds = useMemo(() => {
    let maxX = 400;
    let maxY = 320;
    phases.forEach((_, i) => {
      const pos = getPos(i);
      const id = phases[i].id;
      const s = sizes[id] ?? { w: PHASE_NODE_WIDTH, h: 220 };
      maxX = Math.max(maxX, pos.x + s.w);
      maxY = Math.max(maxY, pos.y + s.h);
    });
    if (ctaPos) {
      maxX = Math.max(maxX, ctaPos.x + CTA_W);
      maxY = Math.max(maxY, ctaPos.y + CTA_H);
    }
    detailPlacements.forEach((placement) => {
      const size = sizes[detailDragId(placement.phaseId, placement.fruitId)] ?? {
        w: FRUIT_DETAIL_WIDTH,
        h: 280,
      };
      maxX = Math.max(maxX, placement.position.x + size.w);
      maxY = Math.max(maxY, placement.position.y + size.h);
    });
    return { w: maxX + PAD, h: maxY + PAD };
  }, [phases, getPos, sizes, ctaPos, detailPlacements]);

  const edges = useMemo(() => {
    const list: { key: string; d: string; x2: number; y2: number }[] = [];

    for (let i = 0; i < phases.length - 1; i++) {
      const fromPosition = getPos(i);
      const toPosition = getPos(i + 1);
      const fromSize = sizes[phases[i].id] ?? { w: PHASE_NODE_WIDTH, h: 200 };
      const toSize = sizes[phases[i + 1].id] ?? {
        w: PHASE_NODE_WIDTH,
        h: 200,
      };
      const x1 = fromPosition.x + fromSize.w;
      const y1 = fromPosition.y + fromSize.h / 2;
      const x2 = toPosition.x;
      const y2 = toPosition.y + toSize.h / 2;
      list.push({
        key: `${phases[i].id}->${phases[i + 1].id}`,
        d: edgePath(x1, y1, x2, y2),
        x2,
        y2,
      });
    }

    if (ctaPos && phases.length > 0) {
      const lastIndex = phases.length - 1;
      const lastPos = getPos(lastIndex);
      const lastSize =
        sizes[phases[lastIndex].id] ?? { w: PHASE_NODE_WIDTH, h: 200 };
      const x1 = lastPos.x + lastSize.w;
      const y1 = lastPos.y + lastSize.h / 2;
      const x2 = ctaPos.x;
      const y2 = ctaPos.y + CTA_H / 2;
      list.push({
        key: `${phases[lastIndex].id}->cta`,
        d: edgePath(x1, y1, x2, y2),
        x2,
        y2,
      });
    }

    detailPlacements.forEach((placement) => {
      const x2 = placement.position.x;
      const y2 = placement.position.y + 40;
      list.push({
        key: `${placement.phaseId}:${placement.fruitId}->detail`,
        d: edgePath(placement.fromX, placement.fromY, x2, y2),
        x2,
        y2,
      });
    });

    return list;
  }, [phases, getPos, sizes, ctaPos, detailPlacements]);

  const onDragPointerDown = useCallback(
    (phaseId: string, index: number, e: React.PointerEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('button, input, textarea, a, .fruit, .fruit-wrapper')) {
        return;
      }
      // Only start from header / drag chrome
      if (!target.closest('.phase-header, .phase-node-drag')) return;

      e.preventDefault();
      e.stopPropagation();

      const origin = getPos(index);
      dragRef.current = {
        id: phaseId,
        startX: e.clientX,
        startY: e.clientY,
        originX: origin.x,
        originY: origin.y,
      };

      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    },
    [getPos],
  );

  const onDetailDragPointerDown = useCallback(
    (
      phaseId: string,
      fruitId: string,
      origin: PhasePosition,
      e: React.PointerEvent,
    ) => {
      const target = e.target as HTMLElement;
      if (target.closest('button, textarea, input')) return;
      if (!target.closest('.fruit-detail-header, .fruit-detail-drag')) return;

      e.preventDefault();
      e.stopPropagation();

      dragRef.current = {
        id: detailDragId(phaseId, fruitId),
        startX: e.clientX,
        startY: e.clientY,
        originX: origin.x,
        originY: origin.y,
      };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    },
    [],
  );

  const onDragPointerMove = useCallback((e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const scale = readPanZoomScale(graphRef.current);
    const dx = (e.clientX - drag.startX) / scale;
    const dy = (e.clientY - drag.startY) / scale;
    setDragPos((prev) => ({
      ...prev,
      [drag.id]: {
        x: Math.round(drag.originX + dx),
        y: Math.round(drag.originY + dy),
      },
    }));
  }, []);

  const onDragPointerUp = useCallback(
    (e: React.PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }

      const scale = readPanZoomScale(graphRef.current);
      const dx = (e.clientX - drag.startX) / scale;
      const dy = (e.clientY - drag.startY) / scale;
      const next = {
        x: Math.round(drag.originX + dx),
        y: Math.round(drag.originY + dy),
      };
      // Keep live override until board persists the same position (avoids snap-back).
      setDragPos((prev) => ({ ...prev, [drag.id]: next }));

      const detailTarget = parseDetailDragId(drag.id);
      if (detailTarget && fruitDetail) {
        fruitDetail.onPositionChange(
          detailTarget.phaseId,
          detailTarget.fruitId,
          next,
        );
      } else {
        onPhasePositionChange(drag.id, next);
      }
    },
    [onPhasePositionChange, fruitDetail],
  );

  const setNodeRef = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) nodeRefs.current.set(id, el);
    else nodeRefs.current.delete(id);
  }, []);

  return (
    <div
      ref={graphRef}
      className="phase-graph"
      style={{ width: bounds.w, height: bounds.h }}
    >
      <svg
        className="phase-edges"
        width={bounds.w}
        height={bounds.h}
        aria-hidden
      >
        <defs>
          <marker
            id="phase-edge-arrow"
            viewBox="0 0 12 12"
            refX="10"
            refY="6"
            markerWidth="8"
            markerHeight="8"
            orient="auto-start-reverse"
          >
            <path d="M 1 1 L 10 6 L 1 11 Z" fill="currentColor" />
          </marker>
        </defs>
        {edges.map((edge) => (
          <path
            key={edge.key}
            className="phase-edge-path"
            d={edge.d}
            fill="none"
            markerEnd="url(#phase-edge-arrow)"
          />
        ))}
      </svg>

      {phases.map((phase, idx) => {
        const pos = getPos(idx);
        return (
          <div
            key={phase.id}
            ref={(el) => setNodeRef(phase.id, el)}
            className={`phase-node${dragPos[phase.id] ? ' is-dragging' : ''}`}
            style={{
              transform: `translate(${pos.x}px, ${pos.y}px)`,
              width: PHASE_NODE_WIDTH,
            }}
            onPointerDown={(e) => onDragPointerDown(phase.id, idx, e)}
            onPointerMove={onDragPointerMove}
            onPointerUp={onDragPointerUp}
            onPointerCancel={onDragPointerUp}
          >
            <div className="phase-node-ports" aria-hidden>
              <span className="phase-port phase-port-in" />
              <span className="phase-port phase-port-out" />
            </div>
            <div
              className="phase-node-drag"
              title="Drag to move phase"
              aria-hidden
            >
              ⋮⋮
            </div>
            {renderPhase(phase, idx)}
          </div>
        );
      })}

      {ctaPos && (
        <div
          ref={(el) => setNodeRef(CTA_ID, el)}
          className="phase-node phase-node-cta"
          style={{
            transform: `translate(${ctaPos.x}px, ${ctaPos.y}px)`,
          }}
        >
          <button
            type="button"
            className="secondary-btn next-phase-cta"
            onClick={onNextPhase}
            title={nextPhaseTitle}
          >
            Next Phase
          </button>
        </div>
      )}

      {fruitDetail &&
        detailPlacements.map((placement) => {
          const nodeId = detailDragId(placement.phaseId, placement.fruitId);
          return (
            <div
              key={nodeId}
              ref={(el) => setNodeRef(nodeId, el)}
              className="fruit-detail-node"
              style={{
                transform: `translate(${placement.position.x}px, ${placement.position.y}px)`,
                width: FRUIT_DETAIL_WIDTH,
              }}
            >
              <FruitDetailBox
                fruit={placement.fruit}
                elapsedMs={fruitDetail.detailElapsedMs[placement.fruitId]}
                isDragging={!!dragPos[nodeId]}
                onRegenerate={() =>
                  fruitDetail.onRegenerate(
                    placement.phaseId,
                    placement.fruitId,
                  )
                }
                onContinue={() =>
                  fruitDetail.onContinue(placement.phaseId, placement.fruitId)
                }
                onClose={() =>
                  fruitDetail.onClose(placement.phaseId, placement.fruitId)
                }
                onBodyCommit={(body) =>
                  fruitDetail.onBodyCommit(
                    placement.phaseId,
                    placement.fruitId,
                    body,
                  )
                }
                onDragPointerDown={(event) =>
                  onDetailDragPointerDown(
                    placement.phaseId,
                    placement.fruitId,
                    placement.position,
                    event,
                  )
                }
                onDragPointerMove={onDragPointerMove}
                onDragPointerUp={onDragPointerUp}
              />
            </div>
          );
        })}
    </div>
  );
}
