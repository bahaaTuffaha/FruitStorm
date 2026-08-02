import { useEffect, useState } from 'react';
import type { Fruit, PhasePosition } from '../types';
import { Spinner } from './Spinner';

interface FruitDetailBoxProps {
  fruit: Fruit;
  elapsedMs?: number;
  onRegenerate: () => void;
  onContinue: () => void;
  onClose: () => void;
  onBodyCommit: (body: string) => void;
  /** Pointer handlers for dragging the card (parent measures scale). */
  onDragPointerDown?: (event: React.PointerEvent) => void;
  onDragPointerMove?: (event: React.PointerEvent) => void;
  onDragPointerUp?: (event: React.PointerEvent) => void;
  isDragging?: boolean;
  style?: React.CSSProperties;
}

/**
 * Draggable detail card branched from a fruit: longer text + regenerate / continue.
 */
export function FruitDetailBox({
  fruit,
  elapsedMs,
  onRegenerate,
  onContinue,
  onClose,
  onBodyCommit,
  onDragPointerDown,
  onDragPointerMove,
  onDragPointerUp,
  isDragging,
  style,
}: FruitDetailBoxProps) {
  const expansion = fruit.expansion;
  const isPending = !!expansion?.isPending;
  const [draftBody, setDraftBody] = useState(expansion?.body ?? '');

  useEffect(() => {
    if (!isPending) {
      setDraftBody(expansion?.body ?? '');
    }
  }, [expansion?.body, isPending]);

  if (!expansion) return null;

  return (
    <div
      className={`fruit-detail-box${isDragging ? ' is-dragging' : ''}${isPending ? ' is-pending' : ''}`}
      style={style}
    >
      <div
        className="fruit-detail-header"
        onPointerDown={onDragPointerDown}
        onPointerMove={onDragPointerMove}
        onPointerUp={onDragPointerUp}
        onPointerCancel={onDragPointerUp}
      >
        <span className="fruit-detail-drag" title="Drag" aria-hidden>
          ⋮⋮
        </span>
        <div className="fruit-detail-heading">
          <span className="fruit-detail-label">Deep dive</span>
          <strong className="fruit-detail-title">{fruit.title}</strong>
        </div>
        <button
          type="button"
          className="fruit-detail-delete"
          onClick={onClose}
          title="Delete this deep dive"
          aria-label="Delete deep dive"
        >
          Delete
        </button>
      </div>

      <div
        className="fruit-detail-body"
        onWheel={(event) => event.stopPropagation()}
      >
        {isPending ? (
          <div className="llm-loading-block fruit-detail-loading">
            <Spinner size={20} />
            <p className="llm-loading-title">Expanding idea…</p>
            {elapsedMs != null && (
              <p className="llm-loading-hint">
                {(elapsedMs / 1000).toFixed(1)}s
              </p>
            )}
          </div>
        ) : expansion.generationError ? (
          <p className="fruit-detail-error">{expansion.generationError}</p>
        ) : (
          <textarea
            className="fruit-detail-textarea"
            value={draftBody}
            onChange={(event) => setDraftBody(event.target.value)}
            onWheel={(event) => event.stopPropagation()}
            onBlur={() => {
              if (draftBody !== (expansion.body ?? '')) {
                onBodyCommit(draftBody);
              }
            }}
            placeholder="Detailed expansion will appear here…"
            rows={10}
          />
        )}
      </div>

      <div className="fruit-detail-actions">
        <button
          type="button"
          className="ghost-btn fruit-detail-action"
          onClick={onRegenerate}
          disabled={isPending}
          title="Rewrite this expansion from scratch"
        >
          Regenerate
        </button>
        <button
          type="button"
          className="secondary-btn fruit-detail-action"
          onClick={onContinue}
          disabled={isPending || !expansion.body?.trim()}
          title="Generate more text continuing from the current body"
        >
          Continue generating
        </button>
      </div>
    </div>
  );
}

/** Helper type re-export for consumers placing the box. */
export type { PhasePosition };
