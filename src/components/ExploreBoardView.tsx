import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  Board,
  Fruit,
  FruitStatus,
  GeneratedFruit,
  LLMConfig,
  PhasePosition,
} from '../types';
import {
  DEFAULT_FRUIT_COUNT,
  FRUIT_DETAIL_WIDTH,
  clampFruitCount,
  isGenerationJob,
} from '../types';
import { getErrorMessage } from '../lib/errors';
import { FruitPill } from './FruitPill';
import { FruitDetailBox } from './FruitDetailBox';
import { PromptBar } from './PromptBar';
import { Spinner } from './Spinner';
import { estimateContextTokens } from '../services/llm';
import { useDraftField } from '../hooks/useDraftField';
import { useFruitDetail } from '../hooks/useFruitDetail';
import {
  defaultExploreDetailPosition,
  resolveExpansionPosition,
} from '../lib/fruitDetailLayout';

interface ExploreBoardViewProps {
  board: Board;
  llmConfig: LLMConfig;
  onUpdateBoard: (
    updated: Board,
    options?: { immediate?: boolean },
  ) => void | Promise<void>;
  onBack: () => void;
  onOpenSettings: () => void;
}

/** Open explore mode: unique idea pool in a grid; marks are personal notes only. */
export function ExploreBoardView({
  board,
  llmConfig,
  onUpdateBoard,
  onBack,
  onOpenSettings,
}: ExploreBoardViewProps) {
  const [error, setError] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  const [fruitCount, setFruitCount] = useState(DEFAULT_FRUIT_COUNT);
  const [isObjFocused, setIsObjFocused] = useState(false);

  const boardRef = useRef(board);
  useEffect(() => {
    boardRef.current = board;
  }, [board]);

  const titleField = useDraftField(
    board.title,
    (next) => {
      void onUpdateBoard({ ...boardRef.current, title: next });
    },
    board.id,
  );
  const objectiveField = useDraftField(
    board.objective,
    (next) => {
      void onUpdateBoard({ ...boardRef.current, objective: next });
    },
    board.id,
  );

  const fruitDetail = useFruitDetail({ board, llmConfig, onUpdateBoard });
  const detailDragRef = useRef<{
    fruitId: string;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const [detailDragPos, setDetailDragPos] = useState<
    Record<string, PhasePosition>
  >({});

  const pollerRef = useRef<number | null>(null);
  const poolPhaseId = board.phases[0]?.id;

  const pool = board.phases[0];
  const fruits = pool?.fruits ?? [];
  const isPending = !!pool?.isPending;
  const jobId = pool?.jobId || pool?.expandJobId;

  const existingTitles = useMemo(
    () => fruits.map((fruit) => fruit.title).filter(Boolean),
    [fruits],
  );

  function clearPoller() {
    if (pollerRef.current) {
      clearInterval(pollerRef.current);
      pollerRef.current = null;
    }
  }

  function ensurePool(current: Board): Board {
    if (current.phases[0]) return current;
    return {
      ...current,
      phases: [
        {
          id: `explore-pool-${Date.now()}`,
          fruits: [],
        },
      ],
    };
  }

  function patchPool(
    current: Board,
    patch: Partial<NonNullable<Board['phases'][0]>>,
  ): Board {
    const base = ensurePool(current);
    const first = base.phases[0];
    return {
      ...base,
      phases: [{ ...first, ...patch }, ...base.phases.slice(1)],
    };
  }

  const startPolling = (activeJobId: string) => {
    clearPoller();
    const tick = async () => {
      try {
        const res = await fetch(`/api/generations/${activeJobId}`, {
          credentials: 'include',
        });
        if (!res.ok) return;
        const data: unknown = await res.json();
        if (!isGenerationJob(data)) return;

        if (data.status === 'pending' && data.elapsedMs != null) {
          setElapsedMs(data.elapsedMs);
        }

        if (data.status === 'completed' && Array.isArray(data.fruits)) {
          clearPoller();
          setIsGenerating(false);
          setElapsedMs(null);
          const current = boardRef.current;
          const base = ensurePool(current);
          const first = base.phases[0];
          const newFruits: Fruit[] = (data.fruits as GeneratedFruit[]).map(
            (generatedFruit, index) => ({
              id: `fruit-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
              title: generatedFruit.title,
              context: generatedFruit.context || '',
              status: 'normal' as const,
            }),
          );
          void onUpdateBoard({
            ...base,
            phases: [
              {
                ...first,
                fruits: [...first.fruits, ...newFruits],
                isPending: false,
                jobId: undefined,
                expandJobId: undefined,
                generationError: undefined,
                generationDurationMs: data.durationMs,
              },
            ],
          });
        } else if (data.status === 'failed' || data.status === 'cancelled') {
          clearPoller();
          setIsGenerating(false);
          setElapsedMs(null);
          const current = boardRef.current;
          void onUpdateBoard(
            patchPool(current, {
              isPending: false,
              jobId: undefined,
              expandJobId: undefined,
              generationError: data.error || 'Generation failed',
            }),
          );
          setError(data.error || 'Generation failed');
        }
      } catch {
        /* transient */
      }
    };
    void tick();
    pollerRef.current = window.setInterval(tick, 800);
  };

  useEffect(() => {
    if (jobId && (isPending || pool?.expandJobId)) {
      setIsGenerating(true);
      startPolling(jobId);
    }
    return () => clearPoller();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.id]);

  const runGenerate = async (goalText?: string, count = fruitCount) => {
    // Prefer any in-progress objective draft so generate works before blur
    const current = ensurePool({
      ...boardRef.current,
      objective: objectiveField.value || boardRef.current.objective,
    });
    const goal = (goalText ?? current.objective).trim();
    if (!goal) {
      setError('Set a topic or objective first.');
      return;
    }

    setError(null);
    const n = clampFruitCount(count);
    const titles = current.phases[0].fruits.map((fruit) => fruit.title);

    try {
      const res = await fetch('/api/generations', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          llmConfig,
          params: {
            goal,
            more: [],
            exclude: [],
            normal: [],
            focuses: current.focuses || [],
            count: n,
            mode: 'explore',
            existingTitles: titles,
            extraGuidance:
              titles.length > 0
                ? 'Generate additional unique ideas not already listed.'
                : undefined,
          },
        }),
      });
      if (!res.ok) throw new Error('Failed to start generation');
      const { jobId: newJobId } = (await res.json()) as { jobId: string };

      // Persist objective draft together with the job (blur may not have fired yet)
      const withObj = { ...current, objective: goal };

      void onUpdateBoard(
        patchPool(withObj, {
          isPending: true,
          jobId: newJobId,
          generationError: undefined,
        }),
      );
      setIsGenerating(true);
      startPolling(newJobId);
    } catch (e: unknown) {
      setError(getErrorMessage(e) || 'Generation failed');
      setIsGenerating(false);
    }
  };

  const handleFirstPrompt = (text: string, count: number) => {
    void runGenerate(text, count);
  };

  const handleGenerateMore = () => {
    void runGenerate(undefined, fruitCount);
  };

  const handleStatusChange = (fruitId: string, status: FruitStatus) => {
    const current = boardRef.current;
    if (!current.phases[0]) return;
    void onUpdateBoard({
      ...current,
      phases: [
        {
          ...current.phases[0],
          fruits: current.phases[0].fruits.map((fruit) =>
            fruit.id === fruitId ? { ...fruit, status } : fruit,
          ),
        },
      ],
    });
  };

  const handleUpdateFruit = (
    fruitId: string,
    title: string,
    context: string,
  ) => {
    const current = boardRef.current;
    if (!current.phases[0]) return;
    void onUpdateBoard({
      ...current,
      phases: [
        {
          ...current.phases[0],
          fruits: current.phases[0].fruits.map((fruit) =>
            fruit.id === fruitId ? { ...fruit, title, context } : fruit,
          ),
        },
      ],
    });
  };

  const handleDeleteFruit = (fruitId: string) => {
    const current = boardRef.current;
    if (!current.phases[0]) return;
    const next = {
      ...current,
      phases: [
        {
          ...current.phases[0],
          fruits: current.phases[0].fruits.filter((fruit) => fruit.id !== fruitId),
        },
      ],
    };
    boardRef.current = next;
    // Immediate persist so bulk deletes survive a quick refresh
    void onUpdateBoard(next, { immediate: true });
  };

  const gridStyle = useMemo(() => {
    const n = Math.max(fruits.length, 1);
    const cols = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(n))));
    return {
      gridTemplateColumns: `repeat(${cols}, minmax(200px, 1fr))`,
    } as React.CSSProperties;
  }, [fruits.length]);

  const detailCards = useMemo(() => {
    return fruits
      .map((fruit, fruitIndex) => {
        if (!fruit.expansion || !poolPhaseId) return null;
        const fallback = defaultExploreDetailPosition(fruitIndex);
        const stored = resolveExpansionPosition(fruit.expansion, fallback);
        const position = detailDragPos[fruit.id] ?? stored;
        return { fruit, position };
      })
      .filter(Boolean) as Array<{ fruit: Fruit; position: PhasePosition }>;
  }, [fruits, poolPhaseId, detailDragPos]);

  return (
    <div className="board-view explore-board">
      <header className="board-header">
        <div className="board-header-left">
          <button type="button" className="ghost-btn" onClick={onBack}>
            ← Boards
          </button>
          <div className="board-title-wrap">
            <input
              className="board-title-input"
              value={titleField.value}
              onChange={(e) => titleField.onChange(e.target.value)}
              onFocus={titleField.onFocus}
              onBlur={titleField.onBlur}
            />
            <button
              type="button"
              className="settings-btn"
              onClick={onOpenSettings}
              title="LLM Settings"
            >
              ⚙︎
            </button>
          </div>
        </div>
      </header>

      <div className="objective-section">
        <div className="objective-bar">
          <span className="obj-label">Objective:</span>
          <textarea
            className={`obj-input ${isObjFocused ? 'expanded' : ''}`}
            value={objectiveField.value}
            onChange={(e) => objectiveField.onChange(e.target.value)}
            onFocus={() => {
              setIsObjFocused(true);
              objectiveField.onFocus();
            }}
            onBlur={() => {
              setIsObjFocused(false);
              objectiveField.onBlur();
            }}
            rows={isObjFocused ? 3 : 1}
            placeholder="What are we exploring?"
            disabled={isGenerating || isPending}
          />
        </div>

        {board.focuses && board.focuses.length > 0 && (
          <div className="focuses-bar">
            <span className="focus-label">Focuses:</span>
            <div className="focus-list">
              {board.focuses.map((focus, index) => (
                <div key={index} className="focus-chip" title={focus}>
                  <span className="focus-text">{focus}</span>
                  <button
                    type="button"
                    className="focus-remove"
                    onClick={() => {
                      const current = boardRef.current;
                      void onUpdateBoard({
                        ...current,
                        focuses: (current.focuses || []).filter(
                          (_, i) => i !== index,
                        ),
                      });
                    }}
                    aria-label={`Remove focus: ${focus}`}
                    disabled={isGenerating || isPending}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <p className="explore-note explore-note-in-section">
          Marks (+ / ○ / ×) are notes only — they do not steer generation. Focuses
          are soft constraints; each batch still adds unique ideas.
        </p>
      </div>

      <div className="explore-canvas">
        {fruits.length === 0 && !isGenerating && !isPending ? (
          <div className="empty-canvas">
            <p>Describe a topic and press Start to fill the idea grid.</p>
            <p className="hint">Ideas appear as a node grid — generate more anytime.</p>
          </div>
        ) : (
          <>
            <div className="explore-workspace">
              <div className="explore-grid" style={gridStyle}>
                {fruits.map((fruit) => (
                  <div key={fruit.id} className="explore-node">
                    <FruitPill
                      fruit={fruit}
                      onStatusChange={handleStatusChange}
                      onUpdateFruit={handleUpdateFruit}
                      onDelete={handleDeleteFruit}
                      onExpandDetail={
                        poolPhaseId
                          ? (fruitId) =>
                              fruitDetail.openFruitDetail(poolPhaseId, fruitId)
                          : undefined
                      }
                    />
                  </div>
                ))}
                {(isGenerating || isPending) && (
                  <div className="explore-node explore-node-loading">
                    <div className="llm-loading-block">
                      <Spinner size={22} />
                      <p className="llm-loading-title">
                        Generating unique ideas…
                      </p>
                      {elapsedMs != null && (
                        <p className="llm-loading-hint">
                          {(elapsedMs / 1000).toFixed(1)}s
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="explore-detail-layer">
                {poolPhaseId &&
                  detailCards.map(({ fruit, position }) => (
                    <div
                      key={`detail-${fruit.id}`}
                      className="fruit-detail-node explore-detail-float"
                      style={{
                        transform: `translate(${position.x}px, ${position.y}px)`,
                        width: FRUIT_DETAIL_WIDTH,
                      }}
                    >
                      <FruitDetailBox
                        fruit={fruit}
                        elapsedMs={fruitDetail.detailElapsedMs[fruit.id]}
                        isDragging={!!detailDragPos[fruit.id]}
                        onRegenerate={() =>
                          fruitDetail.regenerateFruitDetail(
                            poolPhaseId,
                            fruit.id,
                          )
                        }
                        onContinue={() =>
                          fruitDetail.continueFruitDetail(
                            poolPhaseId,
                            fruit.id,
                          )
                        }
                        onClose={() =>
                          fruitDetail.closeFruitDetail(poolPhaseId, fruit.id)
                        }
                        onBodyCommit={(body) =>
                          fruitDetail.updateFruitDetailBody(
                            poolPhaseId,
                            fruit.id,
                            body,
                          )
                        }
                        onDragPointerDown={(event) => {
                          const target = event.target as HTMLElement;
                          if (
                            target.closest('button, textarea, input')
                          ) {
                            return;
                          }
                          if (
                            !target.closest(
                              '.fruit-detail-header, .fruit-detail-drag',
                            )
                          ) {
                            return;
                          }
                          event.preventDefault();
                          event.stopPropagation();
                          detailDragRef.current = {
                            fruitId: fruit.id,
                            startX: event.clientX,
                            startY: event.clientY,
                            originX: position.x,
                            originY: position.y,
                          };
                          (
                            event.currentTarget as HTMLElement
                          ).setPointerCapture(event.pointerId);
                        }}
                        onDragPointerMove={(event) => {
                          const drag = detailDragRef.current;
                          if (!drag || drag.fruitId !== fruit.id) return;
                          const next = {
                            x: Math.round(
                              drag.originX + (event.clientX - drag.startX),
                            ),
                            y: Math.round(
                              drag.originY + (event.clientY - drag.startY),
                            ),
                          };
                          setDetailDragPos((previous) => ({
                            ...previous,
                            [fruit.id]: next,
                          }));
                        }}
                        onDragPointerUp={(event) => {
                          const drag = detailDragRef.current;
                          if (!drag || drag.fruitId !== fruit.id) return;
                          detailDragRef.current = null;
                          try {
                            (
                              event.currentTarget as HTMLElement
                            ).releasePointerCapture(event.pointerId);
                          } catch {
                            /* ignore */
                          }
                          const next = {
                            x: Math.round(
                              drag.originX + (event.clientX - drag.startX),
                            ),
                            y: Math.round(
                              drag.originY + (event.clientY - drag.startY),
                            ),
                          };
                          setDetailDragPos((previous) => {
                            const copy = { ...previous };
                            delete copy[fruit.id];
                            return copy;
                          });
                          fruitDetail.updateFruitDetailPosition(
                            poolPhaseId,
                            fruit.id,
                            next,
                          );
                        }}
                      />
                    </div>
                  ))}
              </div>
            </div>

            {fruits.length > 0 && (
              <div className="explore-actions">
                <div className="explore-actions-meta">
                  <span className="explore-stat" title="Ideas currently in this pool">
                    <span className="explore-stat-value">{fruits.length}</span>
                    <span className="explore-stat-label">
                      idea{fruits.length === 1 ? '' : 's'} in pool
                    </span>
                  </span>
                  {existingTitles.length > 0 && (
                    <span
                      className="explore-stat explore-stat-badge"
                      title="New batches avoid repeating existing titles"
                    >
                      Uniqueness on
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="primary-btn explore-generate-btn"
                  onClick={handleGenerateMore}
                  disabled={
                    isGenerating ||
                    isPending ||
                    !(objectiveField.value || board.objective).trim()
                  }
                >
                  {isGenerating || isPending ? (
                    <>
                      <Spinner size={14} />
                      Generating…
                    </>
                  ) : (
                    <>Generate more ideas</>
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {error && (
        <div className="error-bar">
          <span className="error-text">{error}</span>
          <button type="button" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}

      <PromptBar
        onSubmit={handleFirstPrompt}
        onNextPhase={() => handleGenerateMore()}
        onAddFocus={(focus) => {
          const current = boardRef.current;
          if ((current.focuses || []).includes(focus)) return;
          void onUpdateBoard({
            ...current,
            focuses: [...(current.focuses || []), focus],
          });
        }}
        hasPhases={fruits.length > 0 || isGenerating}
        isGenerating={isGenerating || isPending}
        fruitCount={fruitCount}
        onFruitCountChange={setFruitCount}
        nextActionLabel="Generate more"
        contextTokens={estimateContextTokens(board)}
        placeholder={
          fruits.length === 0
            ? 'What should we explore? (e.g. "New features for a notes app")'
            : 'Optional focus note (does not filter generation)'
        }
      />
    </div>
  );
}
