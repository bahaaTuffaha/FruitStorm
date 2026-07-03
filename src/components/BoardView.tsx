import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Board, FruitStatus, GeneratedFruit, LLMConfig } from "../types";
import { isGenerationJob } from "../types";
import { getErrorMessage } from "../lib/errors";
import { normalizePhaseFruits } from "../lib/fruit";
import { PhaseColumn } from "./PhaseColumn";
import { PromptBar } from "./PromptBar";
import { PanZoom } from "./PanZoom";
import { generateFinalReport, estimateContextTokens } from "../services/llm";
import { FinalReportModal } from "./FinalReportModal";
import { Spinner } from "./Spinner";
import { useGeneration } from "../hooks/useGeneration";
import { useBoardActions } from "../hooks/useBoardActions";

const PhaseArrow = () => (
  <svg
    width="36"
    height="24"
    viewBox="0 0 36 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    <path
      d="M4 12H28M22 6L30 12L22 18"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

interface BoardViewProps {
  board: Board;
  llmConfig: LLMConfig;
  onUpdateBoard: (updated: Board) => void;
  onBack: () => void;
  onOpenSettings: () => void;
  onForkPhase?: (phaseIndex: number) => void;
  theme: "light" | "dark";
  onToggleTheme: () => void;
}

export function BoardView({
  board,
  llmConfig,
  onUpdateBoard,
  onBack,
  onOpenSettings,
  onForkPhase,
  theme,
  onToggleTheme,
}: BoardViewProps) {
  const [error, setError] = useState<string | null>(null);
  const [generatingPhaseId, setGeneratingPhaseId] = useState<string | null>(
    null,
  );
  const [expandElapsedMs, setExpandElapsedMs] = useState<
    Record<string, number>
  >({});

  // Retry support for LLM operations
  const [retryAction, setRetryAction] = useState<
    null | "next" | "expand" | "finalize"
  >(null);

  // Finalize report
  const [finalReport, setFinalReport] = useState<string | null>(null);
  const [isFinalizing, setIsFinalizing] = useState(false);
  const [isRegeneratingReport, setIsRegeneratingReport] = useState(false);

  const generation = useGeneration({ board, llmConfig, onUpdateBoard });

  const boardActions = useBoardActions({
    board,
    onUpdateBoard,
    onForkPhase,
  });

  // Expand uses its own state + poller, but we treat it as "generating" for disabling
  // other actions (consistent with phase generation).
  const isExpandGenerating = !!generatingPhaseId;

  // Ref to always have latest board (for async pollers)
  const boardRef = useRef(board);
  useEffect(() => {
    boardRef.current = board;
  }, [board]);

  // Ref for expand poller to support resume after refresh
  const expandPollerRef = useRef<number | null>(null);

  function clearExpandPoller() {
    if (expandPollerRef.current) {
      clearInterval(expandPollerRef.current);
      expandPollerRef.current = null;
    }
  }

  function clearExpandElapsed(phaseId: string) {
    setExpandElapsedMs((prev) => {
      if (!(phaseId in prev)) return prev;
      const next = { ...prev };
      delete next[phaseId];
      return next;
    });
  }

  function startExpandPolling(phaseId: string, jobId: string) {
    clearExpandPoller();

    const tick = async () => {
      try {
        const res = await fetch(`/api/generations/${jobId}`);
        if (!res.ok) return;

        const data: unknown = await res.json();
        if (!isGenerationJob(data)) return;

        // Completion detection for expand:
        // The *server* decides when expand is finished.
        // runJob awaits the full generateFruits() (the LLM call),
        // then flips the job to status:'completed' and attaches the fruits.
        // The FE only learns about it here via polling the job record.
        // Internal LLM server logs ("processing prompt" -> "generating" tokens etc.)
        // have ZERO effect on this state machine or the skeleton.
        if (data.status === "completed" && Array.isArray(data.fruits)) {
          clearExpandPoller();
          clearExpandElapsed(phaseId);
          // Append + clear expandJobId in a *single* update using boardRef.current.
          // This follows the same latest-board pattern as the phase pollers
          // (updatePhase in useGeneration) and prevents stale board snapshots
          // from boardActions (which close over `board` from render time).
          const current = boardRef.current;
          const newFruits = data.fruits.map((gf: GeneratedFruit, i: number) => ({
            id: `${phaseId}-f-${Date.now()}-${i}`,
            title: gf.title,
            context: gf.context || "",
            status: "normal" as const,
          }));
          onUpdateBoard({
            ...current,
            phases: current.phases.map((p) =>
              p.id === phaseId
                ? {
                    ...p,
                    fruits: [...p.fruits, ...newFruits],
                    expandJobId: undefined,
                    expandDurationMs: data.durationMs,
                  }
                : p,
            ),
          });
          setGeneratingPhaseId(null);
        } else if (data.status === "failed") {
          clearExpandPoller();
          clearExpandElapsed(phaseId);
          setError(data.error || "Expand failed");
          const current = boardRef.current;
          onUpdateBoard({
            ...current,
            phases: current.phases.map((p) =>
              p.id === phaseId ? { ...p, expandJobId: undefined } : p,
            ),
          });
          setGeneratingPhaseId(null);
        } else if (data.status === "pending" && data.elapsedMs != null) {
          setExpandElapsedMs((prev) => ({
            ...prev,
            [phaseId]: data.elapsedMs!,
          }));
        }
      } catch {
        /* keep polling (transient proxy/network hiccup is ok) */
      }
    };

    // immediate tick (so on reload if job already done, we apply quickly)
    tick();

    const interval = setInterval(tick, 2200);
    expandPollerRef.current = interval;
  }

  // Resume expand polling on load if there's a pending expandJobId (survives refresh)
  // This + the persisted expandJobId on the Phase is how the "Generating ideas…"
  // skeleton comes back after a reload (exactly like phase jobId polling).
  useEffect(() => {
    clearExpandPoller();
    const lastPhase = board.phases[board.phases.length - 1];
    if (lastPhase?.expandJobId) {
      setGeneratingPhaseId(lastPhase.id);
      startExpandPolling(lastPhase.id, lastPhase.expandJobId);
    }
  }, [board.id]);

  // Cleanup expand poller on unmount
  useEffect(() => {
    return () => {
      clearExpandPoller();
    };
  }, []);

  // Board mutation logic lives in useBoardActions (extracted for readability).
  const phases = board.phases.map(normalizePhaseFruits);
  const latestPhase = phases[phases.length - 1];

  // Collect classified fruits from all phases for context
  const { moreIdeas, excludeIdeas, normalIdeas } = useMemo(() => {
    const more: string[] = [];
    const exclude: string[] = [];
    const normal: string[] = [];

    phases.forEach((phase) => {
      phase.fruits.forEach((f) => {
        const label = `${f.title}${f.context ? " — " + f.context : ""}`;
        if (f.status === "more") more.push(label);
        else if (f.status === "exclude") exclude.push(label);
        else normal.push(label);
      });
    });
    return { moreIdeas: more, excludeIdeas: exclude, normalIdeas: normal };
  }, [phases]);

  // addNewPhase logic moved to useGeneration hook for better separation and pending state support

  const handleFirstPrompt = (text: string) => {
    generation.startInitialGeneration(text);
  };

  const handleNextPhase = (extraGuidance = "") => {
    generation.startNextPhase(extraGuidance);
  };

  const handleExpand = async () => {
    const currentBoard = boardRef.current;
    const targetPhase = currentBoard.phases[currentBoard.phases.length - 1];
    if (!targetPhase) return;

    setError(null);
    setRetryAction(null);

    try {
      const res = await fetch("/api/generations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          llmConfig,
          params: {
            goal: currentBoard.objective,
            more: moreIdeas,
            exclude: excludeIdeas,
            normal: normalIdeas,
            extraGuidance:
              "Generate additional diverse fruits for the current phase.",
            focuses: currentBoard.focuses || [],
            count: 6,
          },
        }),
      });
      if (!res.ok) throw new Error("Failed to start expand generation");

      const { jobId } = await res.json();

      // Persist expandJobId on the phase so we can resume after refresh.
      // The skeleton (PhaseColumn isGenerating) is driven solely by generatingPhaseId.
      // We only clear it when the *poller* observes the server job become 'completed'.
      onUpdateBoard({
        ...currentBoard,
        phases: currentBoard.phases.map((p) =>
          p.id === targetPhase.id ? { ...p, expandJobId: jobId } : p,
        ),
      });

      setGeneratingPhaseId(targetPhase.id);

      // Start background polling (non-blocking, so refresh can resume)
      startExpandPolling(targetPhase.id, jobId);
      setError(null);
    } catch (e: unknown) {
      setError(getErrorMessage(e) || "Expand failed");
      setRetryAction("expand");
      setGeneratingPhaseId(null);
    }
  };

  const handleFinalize = async () => {
    if (phases.length === 0) return;
    setError(null);
    setRetryAction(null);
    setIsFinalizing(true);

    try {
      const report = await generateFinalReport(llmConfig, board);
      setFinalReport(report);
      setError(null);
      setRetryAction(null);
    } catch (e: unknown) {
      const msg = getErrorMessage(e) || "Failed to generate final report";
      setError(msg);
      setRetryAction("finalize");
    } finally {
      setIsFinalizing(false);
    }
  };

  const closeReportModal = () => {
    setFinalReport(null);
  };

  const regenerateReport = async () => {
    setIsRegeneratingReport(true);
    await handleFinalize();
    setIsRegeneratingReport(false);
  };

  const handleRetry = async () => {
    const action = retryAction;
    setError(null);
    setRetryAction(null);

    if (action === "finalize") {
      await handleFinalize();
    } else if (action === "expand") {
      await handleExpand();
    } else if (action === "next") {
      await handleNextPhase();
    }
  };

  const dismissError = () => {
    setError(null);
    setRetryAction(null);
  };

  const handleStatusChange = (fruitId: string, status: FruitStatus) => {
    // Find which phase owns the fruit
    const phase = board.phases.find((p) =>
      p.fruits.some((f) => f.id === fruitId),
    );
    if (phase) {
      boardActions.updateFruitStatus(phase.id, fruitId, status);
    }
  };

  const clearPhases = () => {
    if (!confirm("Clear all phases and start fresh?")) return;
    clearExpandPoller();
    setGeneratingPhaseId(null);
    boardActions.clearPhases();
    setError(null);
  };

  const deletePhase = (index: number) => {
    if (index === 0) return;
    if (!confirm(`Delete Phase ${index + 1}?`)) return;
    const phaseToDelete = board.phases[index];
    const wasGenerating = generatingPhaseId === phaseToDelete?.id;
    if (wasGenerating) {
      clearExpandPoller();
      setGeneratingPhaseId(null);
    }
    boardActions.deletePhase(index);
    setError(null);
  };

  const updateObjective = (newObjective: string) => {
    boardActions.updateObjective(newObjective);
  };

  // Fruit and phase mutation logic lives in useBoardActions hook for readability.

  // regenerateFruit logic is now in the useGeneration hook
  // We delegate via generation.regenerateFruit

  const handleSuggestNextFocus = () => {
    generation.handleSuggestNextFocus();
  };

  const addSuggestedFocus = (focus: string) => {
    generation.addSuggestedFocus(focus);
  };

  const exportBoard = () => {
    const dataStr = JSON.stringify(board, null, 2);
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${board.title.replace(/[^a-z0-9]/gi, "_")}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const importBoard = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const imported = JSON.parse(event.target?.result as string);
        // Create as new board data - parent will handle via create
        const newBoard: Board = {
          ...imported,
          id: `board-${Date.now()}`,
          title: imported.title
            ? `${imported.title} (Imported)`
            : "Imported Board",
          createdAt: Date.now(),
        };
        // For simplicity, we alert and copy to clipboard or just log
        // In full app, we'd call a onImport function
        onUpdateBoard(newBoard); // This will fail if not existing, but for demo
        alert(
          "Imported board data (basic support). For full import to new board, use the Boards list in future versions.",
        );
      } catch (err) {
        alert("Failed to import JSON");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const removeFocus = (index: number) => {
    const current = board.focuses || [];
    const newFocuses = current.filter((_, i) => i !== index);
    onUpdateBoard({ ...board, focuses: newFocuses });
  };

  const addFocus = (focus: string) => {
    const trimmed = focus.trim();
    if (!trimmed) return;
    const current = board.focuses || [];
    if (!current.includes(trimmed)) {
      onUpdateBoard({ ...board, focuses: [...current, trimmed] });
    }
  };

  return (
    <div className="board-view">
      <header className="board-header">
        <div className="board-header-left">
          <button onClick={onBack} className="ghost-btn">
            ← Boards
          </button>
          <div className="board-title-wrap">
            <input
              className="board-title-input"
              value={board.title}
              onChange={(e) =>
                onUpdateBoard({ ...board, title: e.target.value })
              }
              disabled={
                generation.isGenerating || isExpandGenerating || isFinalizing
              }
            />
            <button
              className="settings-btn"
              onClick={onOpenSettings}
              title="LLM Settings"
            >
              ⚙︎
            </button>
          </div>
        </div>

        <div className="board-header-right">
          <button
            className="ghost-btn"
            onClick={onToggleTheme}
            title="Toggle light/dark theme"
          >
            {theme === "light" ? "☾" : "☀︎"}
          </button>
          {phases.length > 0 && (
            <button onClick={clearPhases} className="ghost-btn danger">
              Clear phases
            </button>
          )}
          {latestPhase && (
            <button
              onClick={handleExpand}
              className="secondary-btn"
              disabled={
                generation.isGenerating ||
                isFinalizing ||
                generatingPhaseId === latestPhase?.id
              }
            >
              Expand current branch
            </button>
          )}
          <button
            onClick={() => handleNextPhase()}
            className="secondary-btn"
            disabled={
              generation.isGenerating ||
              isExpandGenerating ||
              isFinalizing ||
              phases.length === 0
            }
          >
            Next Phase
          </button>
          <button
            onClick={handleSuggestNextFocus}
            className="secondary-btn"
            disabled={
              generation.isSuggesting ||
              generation.isGenerating ||
              isExpandGenerating ||
              isFinalizing
            }
            title="Get AI suggestions for next focuses"
          >
            {generation.isSuggesting ? "Thinking..." : "What next?"}
          </button>
          <button
            onClick={exportBoard}
            className="ghost-btn"
            title="Export this board as JSON"
          >
            Export
          </button>
          <button
            onClick={() => document.getElementById("import-input")?.click()}
            className="ghost-btn"
            title="Import board JSON"
          >
            Import
          </button>
          <input
            id="import-input"
            type="file"
            accept=".json"
            onChange={importBoard}
            style={{ display: "none" }}
          />
        </div>
      </header>

      {(board.objective || (board.focuses && board.focuses.length > 0)) && (
        <div className="objective-section">
          {board.objective && (
            <div className="objective-bar">
              <span className="obj-label">Objective:</span>
              <input
                className="obj-input"
                value={board.objective}
                onChange={(e) => updateObjective(e.target.value)}
                disabled={
                  generation.isGenerating || isExpandGenerating || isFinalizing
                }
              />
            </div>
          )}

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
                      onClick={() => removeFocus(index)}
                      aria-label={`Remove focus: ${focus}`}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="canvas-area">
        {phases.length === 0 ? (
          generation.isGenerating ? (
            <div className="empty-canvas loading">
              <div className="loading-state">
                <Spinner size={32} />
                <p>Generating your first branch of ideas…</p>
                <p className="hint">
                  Talking to the LLM — this can take a few seconds.
                </p>
              </div>
            </div>
          ) : (
            <div className="empty-canvas">
              <div>
                <p>Enter a goal below and press Start (or Enter).</p>
                <p className="hint">
                  The LLM will create the first branch with 10 fruits.
                </p>
              </div>
            </div>
          )
        ) : (
          <PanZoom className="canvas">
            <div className="phases-row">
              {phases.flatMap((phase, idx) => {
                const elems: React.ReactNode[] = [
                  <PhaseColumn
                    key={phase.id}
                    phase={phase}
                    index={idx}
                    onStatusChange={handleStatusChange}
                    onExpand={
                      idx === phases.length - 1 ? handleExpand : undefined
                    }
                    isGenerating={generatingPhaseId === phase.id}
                    onDelete={() => deletePhase(idx)}
                    canDelete={idx > 0}
                    onFinalize={
                      idx === phases.length - 1 ? handleFinalize : undefined
                    }
                    isFinalizing={isFinalizing}
                    onUpdateFruit={(fruitId, title, context) =>
                      boardActions.updateFruit(
                        phase.id,
                        fruitId,
                        title,
                        context,
                      )
                    }
                    onRegenerateFruit={(fruitId) =>
                      generation.regenerateFruit(phase.id, fruitId)
                    }
                    regeneratingFruitId={generation.regeneratingFruitId}
                    onDeleteFruit={(fruitId) =>
                      boardActions.deleteFruit(phase.id, fruitId)
                    }
                    onAddFruit={() => boardActions.addFruit(phase.id)}
                    onReorderFruits={(newFruits) =>
                      boardActions.reorderFruits(phase.id, newFruits)
                    }
                    onFork={() => boardActions.forkPhase(idx)}
                    onMoveToLastPhase={
                      idx < phases.length - 1
                        ? (fruitId) =>
                            boardActions.moveFruitToLastPhase(phase.id, fruitId)
                        : undefined
                    }
                    onRetry={() => generation.retryGeneration(phase.id)}
                    onStop={
                      phase.isPending && phase.jobId
                        ? () => generation.stopGeneration(phase.id)
                        : undefined
                    }
                    elapsedMs={
                      generation.jobElapsedMs[phase.id] ??
                      expandElapsedMs[phase.id]
                    }
                    isAnyGenerating={
                      generation.isGenerating || isExpandGenerating
                    }
                  />,
                ];
                if (idx < phases.length - 1) {
                  elems.push(
                    <div key={`${phase.id}-arrow`} className="phase-arrow">
                      <PhaseArrow />
                    </div>,
                  );
                }
                return elems;
              })}
            </div>
          </PanZoom>
        )}
        {isFinalizing && phases.length > 0 && (
          <div
            className="thinking-indicator"
            style={{ position: "absolute", top: 16, right: 16 }}
          >
            <Spinner size={14} /> Generating final report…
          </div>
        )}

        {/* Focus Suggestions Drawer */}
        {generation.showSuggestions && (
          <div className="suggestions-drawer">
            <div className="drawer-header">
              <strong>Suggested Next Focuses</strong>
              <button
                onClick={generation.closeSuggestions}
                className="drawer-close"
              >
                ×
              </button>
            </div>
            <div className="drawer-content">
              {generation.isSuggesting ? (
                <div style={{ padding: "20px", textAlign: "center" }}>
                  <Spinner size={20} /> Thinking...
                </div>
              ) : generation.suggestedFocuses.length > 0 ? (
                generation.suggestedFocuses.map((focus, i) => (
                  <div key={i} className="suggestion-item">
                    <span>{focus}</span>
                    <button
                      onClick={() => addSuggestedFocus(focus)}
                      className="add-suggestion-btn"
                    >
                      + Add
                    </button>
                  </div>
                ))
              ) : (
                <p>No suggestions yet.</p>
              )}
            </div>
            <div className="drawer-footer">
              <button onClick={generation.closeSuggestions}>Close</button>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="error-bar">
          <span className="error-text">{error}</span>
          <div className="error-actions">
            {retryAction && (
              <button onClick={handleRetry} className="retry-btn">
                Retry
              </button>
            )}
            <button onClick={dismissError}>Dismiss</button>
          </div>
        </div>
      )}

      <PromptBar
        onSubmit={handleFirstPrompt}
        onNextPhase={handleNextPhase}
        onAddFocus={addFocus}
        hasPhases={phases.length > 0}
        isGenerating={generation.isGenerating || isExpandGenerating}
        disabled={false}
        contextTokens={estimateContextTokens(board)}
        placeholder={
          phases.length === 0
            ? 'Describe your goal or topic (e.g. "Features for a writing productivity tool")'
            : "Optional: Add extra focus or direction for the next phase"
        }
      />

      <FinalReportModal
        open={!!finalReport}
        onClose={closeReportModal}
        report={finalReport || ""}
        board={board}
        onRegenerate={regenerateReport}
        isLoading={isFinalizing && isRegeneratingReport}
      />
    </div>
  );
}
