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
  onMoveFruit?: (fromPhaseId: string, fruitId: string, toPhaseId: string, targetIndex: number) => void;
  onFork?: () => void;
  onMoveToLastPhase?: (fruitId: string) => void;
  onExpandFruitDetail?: (fruitId: string) => void;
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
  onMoveFruit,
  onFork,
  onMoveToLastPhase,
  onExpandFruitDetail,
  regeneratingFruitId,
  onRetry,
  onStop,
  elapsedMs,
  isAnyGenerating = false,
}: PhaseColumnProps) {
  const moreCount = phase.fruits.filter(
    (fruit) => fruit.status === "more",
  ).length;
  const excludeCount = phase.fruits.filter(
    (fruit) => fruit.status === "exclude",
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
        <div
          className={`pending-phase${phase.generationError ? " is-error" : " is-loading"}`}
        >
          <div className="llm-loading-block">
            <Spinner size={22} />
            <p className="llm-loading-title">
              {phase.generationError ? "Generation failed" : "Thinking…"}
            </p>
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
                Retry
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
            setDragOver(null);

            // Support cross-phase append (new): check extra source data first
            const sourceData = e.dataTransfer.getData("text/x-fruit-source");
            if (sourceData && onMoveFruit) {
              try {
                const src = JSON.parse(sourceData);
                if (src.phaseId && src.phaseId !== phase.id) {
                  onMoveFruit(src.phaseId, src.fruitId, phase.id, phase.fruits.length);
                  return;
                }
              } catch {}
            }

            if (!onReorderFruits) return;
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
                data-fruit-id={fruit.id}
                data-phase-id={phase.id}
                draggable={!!onReorderFruits}
                onDragStart={(e) => {
                  if (onReorderFruits) {
                    e.dataTransfer.setData("text/plain", fruitIndex.toString());
                    e.dataTransfer.effectAllowed = "move";
                  }
                  if (onMoveFruit) {
                    e.dataTransfer.setData(
                      "text/x-fruit-source",
                      JSON.stringify({ phaseId: phase.id, fruitId: fruit.id })
                    );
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
                  e.preventDefault();
                  e.stopPropagation();
                  setDragOver(null);

                  // Check for cross-phase first (using extra data)
                  const sourceData = e.dataTransfer.getData("text/x-fruit-source");
                  if (sourceData && onMoveFruit) {
                    try {
                      const src = JSON.parse(sourceData);
                      if (src.phaseId && src.phaseId !== phase.id) {
                        const el = e.currentTarget as HTMLDivElement;
                        const rect = el.getBoundingClientRect();
                        const pos =
                          e.clientY - rect.top < rect.height / 2 ? "before" : "after";
                        let insertAt = fruitIndex;
                        if (pos === "after") insertAt = fruitIndex + 1;
                        onMoveFruit(src.phaseId, src.fruitId, phase.id, insertAt);
                        return;
                      }
                    } catch {}
                  }

                  // Original intra-phase logic (unchanged)
                  if (!onReorderFruits) return;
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
                  onExpandDetail={onExpandFruitDetail}
                  isRegenerating={regeneratingFruitId === fruit.id}
                />
              </div>
            );
          })}

          {isGenerating && (
            <div className="fruit skeleton">
              <div className="loading-state" style={{ padding: '4px 0', gap: '6px' }}>
                <Spinner size={16} />
                <span className="fruit-text">Generating ideas…</span>
              </div>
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
