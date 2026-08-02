import React, { useCallback, useRef, useState, useEffect } from 'react';

interface PanZoomProps {
  children: React.ReactNode;
  className?: string;
  minZoom?: number;
  maxZoom?: number;
}

interface Transform {
  x: number;
  y: number;
  scale: number;
}

interface PanZoomControls {
  zoomIn: () => void;
  zoomOut: () => void;
  resetView: () => void;
  setTransform: (next: Partial<Transform>) => void;
}

interface PanZoomElement extends HTMLDivElement {
  __panzoom?: PanZoomControls;
}

export function PanZoom({ children, className = '', minZoom = 0.3, maxZoom = 3 }: PanZoomProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const [transform, setTransform] = useState<Transform>({ x: 0, y: 0, scale: 1 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0, tx: 0, ty: 0 });

  const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

  const updateTransform = useCallback((next: Partial<Transform>) => {
    setTransform((prev) => {
      const merged = { ...prev, ...next };
      return {
        x: merged.x,
        y: merged.y,
        scale: clamp(merged.scale, minZoom, maxZoom),
      };
    });
  }, [minZoom, maxZoom]);

  // Wheel zoom centered on cursor (skip when scrolling inside detail cards / textareas)
  const onWheel = useCallback(
    (e: React.WheelEvent) => {
      if (!containerRef.current) return;

      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          '.fruit-detail-box, .fruit-detail-body, .fruit-detail-textarea, textarea, input, .suggestions-drawer',
        )
      ) {
        // Let the nested element scroll; do not zoom the canvas
        return;
      }

      e.preventDefault();

      const rect = containerRef.current.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      const delta = -e.deltaY;
      const factor = delta > 0 ? 1.1 : 0.9;

      setTransform((prev) => {
        const newScale = clamp(prev.scale * factor, minZoom, maxZoom);
        const ratio = newScale / prev.scale;

        // Keep point under cursor fixed
        const newX = mouseX - (mouseX - prev.x) * ratio;
        const newY = mouseY - (mouseY - prev.y) * ratio;

        return { x: newX, y: newY, scale: newScale };
      });
    },
    [minZoom, maxZoom]
  );

  // Pointer drag for pan
  const onPointerDown = useCallback((e: React.PointerEvent) => {
    // Only pan when dragging background (not on interactive children)
    const target = e.target as HTMLElement;
    if (
      target.closest(
        '.fruit, .fruit-wrapper, .phase-header, .phase-node, .phase-node-drag, .phase-node-cta, .fruit-detail-box, .fruit-detail-header, .fruit-detail-drag, button, input, textarea',
      )
    ) {
      return;
    }

    setIsDragging(true);
    dragStart.current = {
      x: e.clientX,
      y: e.clientY,
      tx: transform.x,
      ty: transform.y,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }, [transform.x, transform.y]);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStart.current.x;
    const dy = e.clientY - dragStart.current.y;
    updateTransform({
      x: dragStart.current.tx + dx,
      y: dragStart.current.ty + dy,
    });
  }, [isDragging, updateTransform]);

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    setIsDragging(false);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
  }, []);

  // Public controls
  const zoomIn = () => {
    setTransform((prev) => ({ ...prev, scale: clamp(prev.scale * 1.2, minZoom, maxZoom) }));
  };
  const zoomOut = () => {
    setTransform((prev) => ({ ...prev, scale: clamp(prev.scale / 1.2, minZoom, maxZoom) }));
  };
  const resetView = () => {
    setTransform({ x: 0, y: 0, scale: 1 });
  };

  // Expose controls via data attribute for parent if needed
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    (el as PanZoomElement).__panzoom = {
      zoomIn,
      zoomOut,
      resetView,
      setTransform: updateTransform,
    };
  }, [updateTransform]);

  const contentStyle: React.CSSProperties = {
    transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
    transformOrigin: '0 0',
    transition: isDragging ? 'none' : 'transform 0.04s linear',
    willChange: 'transform',
  };

  return (
    <div
      ref={containerRef}
      className={`panzoom-container ${className}`}
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerUp}
      style={{ touchAction: 'none' }}
    >
      <div ref={contentRef} className="panzoom-content" style={contentStyle}>
        {children}
      </div>

      {/* Zoom controls overlay */}
      <div className="panzoom-controls">
        <button type="button" onClick={zoomIn} title="Zoom in">
          +
        </button>
        <button type="button" onClick={zoomOut} title="Zoom out">
          −
        </button>
        <button type="button" onClick={resetView} title="Reset view">
          ⟲
        </button>
      </div>

      <div className="panzoom-hint">
        Drag background to pan • Scroll to zoom • Drag phase header to move
      </div>
    </div>
  );
}
