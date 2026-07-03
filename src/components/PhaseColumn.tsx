import { useState } from "react";
import type { Phase, FruitStatus, Fruit } from "../types";
import { getPhaseTimingLabel } from "../lib/phaseTiming";
import { FruitPill } from "./FruitPill";
import { Spinner } from "./Spinner";

interface PhaseColumnProps {
  phase: Phase;
  index: number;
  onStatusChange: (fruitId: string, status: FruitStatus) => void;
  onExpand?: () => void;
  isGenerating?: boolean;
  onDelete?: () => void;
  canDelete?: boolean;
  onFinalize?: () => void;
  isFinalizing?: boolean;
  onUpdateFruit?: (fruitId: string, title: string, context: string) => void;
  onRegenerateFruit?: (fruitId: string) => void;
  onDeleteFruit?: (fruitId: string) => void;
  onAddFruit?: () => void;
  onReorderFruits?: (newFruits: Fruit[]) => void;
  onFork?: () => void;
  onMoveToLastPhase?: (fruitId: string) => void;
  regeneratingFruitId?: string | null;
  onRetry?: () => void;
  onStop?: () => void;
  elapsedMs?: number;
  isAnyGenerating?: boolean;
}

export function PhaseColumn({
  phase,
  index,
  onStatusChange,
  onExpand,
  isGenerating,
  onDelete,
  canDelete = true,
  onFinalize,
  isFinalizing = false,
  onUpdateFruit,
  onRegenerateFruit,
  onDeleteFruit,
  onAddFruit,
  onReorderFruits,
  onFork,
  onMoveToLastPhase,
  regeneratingFruitId,
  onRetry,
  onStop,
  elapsedMs,
  isAnyGenerating = false,
}: PhaseColumnProps) {
  const moreCount = phase.fruits.filter((f) => f.status === "more").length;
  const excludeCount = phase.fruits.filter(
    (f) => f.status === "exclude",
  ).length;

  const isPending = phase.isPending;
  const timingLabel = getPhaseTimingLabel(phase, elapsedMs);

  // Drag indication state (local, non-persisted)
  const [dragOver, setDragOver] = useState<{
    index: number;
    pos: "before" | "after";
  } | null>(null);

  return (
    <div className="phase">
      <div className="phase-header">
        <div>
          <span className="phase-title">Phase {index + 1}</span>
          <span className="phase-meta">
            {moreCount > 0 && (
              <span className="tag more">{moreCount} more</span>
            )}
            {excludeCount > 0 && (
              <span className="tag exclude">{excludeCount} exclude</span>
            )}
          </span>
        </div>
        <div className="phase-actions">
          {onExpand && (
            <button
              type="button"
              className="expand-btn"
              onClick={onExpand}
              disabled={isGenerating || isAnyGenerating}
            >
              Expand
            </button>
          )}
          {onFork && (
            <button
              type="button"
              className="fork-btn"
              onClick={onFork}
              disabled={isGenerating || isAnyGenerating}
              title="Fork this phase into a new board"
            >
              ⑂
            </button>
          )}
          <button
            type="button"
            className="delete-phase-btn"
            onClick={onDelete}
            disabled={!canDelete || isGenerating || isAnyGenerating}
            title={
              canDelete ? "Delete this phase" : "Cannot delete the first phase"
            }
          >
            ×
          </button>
        </div>
      </div>

      {isPending ? (
        <div className="pending-phase">
          <div className="loading-state">
            <Spinner size={24} />
            <p>Waiting for LLM…</p>
            {phase.generationError && (
              <p className="error-text">{phase.generationError}</p>
            )}
          </div>
          <div className="pending-phase-actions">
            {onStop && phase.jobId && !phase.generationError && (
              <button type="button" className="ghost-btn danger" onClick={onStop}>
                Stop
              </button>
            )}
            {onRetry && phase.generationError && (
              <button type="button" className="secondary-btn" onClick={onRetry}>
                Retry Generation
              </button>
            )}
          </div>
        </div>
      ) : (
        <div
          className="fruits"
          onDragOver={(e) => {
            e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            parseInt(e.dataTransfer.getData("text/plain"));
            if (!onReorderFruits) return;
            // Reordering handled in parent
            setDragOver(null);
          }}
        >
          {phase.fruits.map((fruit, fruitIndex) => {
            const isOver = dragOver?.index === fruitIndex;
            const dragCls = isOver
              ? dragOver.pos === "before"
                ? "drop-before"
                : "drop-after"
              : "";
            return (
              <div
                key={fruit.id}
                className={`fruit-wrapper ${dragCls}`}
                draggable={!!onReorderFruits}
                onDragStart={(e) => {
                  if (onReorderFruits) {
                    e.dataTransfer.setData("text/plain", fruitIndex.toString());
                    e.dataTransfer.effectAllowed = "move";
                  }
                }}
                onDragOver={(e) => {
                  if (!onReorderFruits) return;
                  e.preventDefault();
                  const el = e.currentTarget as HTMLDivElement;
                  const rect = el.getBoundingClientRect();
                  const pos =
                    e.clientY - rect.top < rect.height / 2 ? "before" : "after";
                  setDragOver({ index: fruitIndex, pos });
                }}
                onDragLeave={() => {
                  setDragOver(null);
                }}
                onDrop={(e) => {
                  if (!onReorderFruits) return;
                  e.preventDefault();
                  setDragOver(null);
                  const fromIndex = parseInt(
                    e.dataTransfer.getData("text/plain"),
                  );
                  if (fromIndex === fruitIndex) return;

                  const newFruits = [...phase.fruits];
                  const [moved] = newFruits.splice(fromIndex, 1);
                  // Re-detect pos at drop time to avoid stale state
                  const el = e.currentTarget as HTMLDivElement;
                  const rect = el.getBoundingClientRect();
                  const pos =
                    e.clientY - rect.top < rect.height / 2 ? "before" : "after";
                  let insertAt = fruitIndex;
                  if (pos === "after") {
                    insertAt = fruitIndex + 1;
                  }
                  if (fromIndex < insertAt) insertAt -= 1;
                  if (insertAt < 0) insertAt = 0;
                  if (insertAt > newFruits.length) insertAt = newFruits.length;
                  newFruits.splice(insertAt, 0, moved);
                  onReorderFruits(newFruits);
                }}
              >
                <FruitPill
                  fruit={fruit}
                  onStatusChange={onStatusChange}
                  onUpdateFruit={onUpdateFruit}
                  onRegenerate={onRegenerateFruit}
                  onDelete={onDeleteFruit}
                  onMoveToLastPhase={onMoveToLastPhase}
                  isRegenerating={regeneratingFruitId === fruit.id}
                />
              </div>
            );
          })}

          {isGenerating && (
            <div className="fruit skeleton">
              <Spinner size={14} />
              <span className="fruit-text">Generating ideas…</span>
            </div>
          )}

          {onAddFruit && (
            <button
              type="button"
              className="add-fruit-btn"
              onClick={onAddFruit}
              disabled={isGenerating}
            >
              + Add custom fruit
            </button>
          )}
        </div>
      )}

      {onFinalize && (
        <div className="phase-footer">
          <button
            type="button"
            className="finalize-btn"
            onClick={onFinalize}
            disabled={isFinalizing || isGenerating}
          >
            {isFinalizing ? "Finalizing…" : "Finalize Brainstorming"}
          </button>
        </div>
      )}

      {timingLabel && (
        <span
          className={`phase-timing${elapsedMs != null ? " is-live" : ""}`}
          title="LLM generation time"
        >
          {timingLabel}
        </span>
      )}
    </div>
  );
}
