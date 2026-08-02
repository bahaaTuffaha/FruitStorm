import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  Board,
  CreateGenerationResponse,
  Fruit,
  GeneratedFruit,
  LLMConfig,
  Phase,
  PhaseGenerationParams,
} from '../types';
import { clampFruitCount, isGenerationJob } from '../types';
import { getErrorMessage } from '../lib/errors';
import { nextPhasePosition } from '../lib/phaseLayout';
import { 
  suggestNextFocuses 
} from '../services/llm';

interface UseGenerationProps {
  board: Board;
  llmConfig: LLMConfig;
  onUpdateBoard: (updated: Board) => void;
}

interface UseGenerationReturn {
  isGenerating: boolean;
  regeneratingFruitId: string | null;
  isSuggesting: boolean;
  suggestedFocuses: string[];
  showSuggestions: boolean;
  startInitialGeneration: (goal: string, count?: number) => void;
  startNextPhase: (extraGuidance?: string, count?: number) => void;
  regenerateFruit: (phaseId: string, fruitId: string) => void;
  retryGeneration: (phaseId: string, count?: number) => void;
  stopGeneration: (phaseId: string) => void;
  jobElapsedMs: Record<string, number>;
  handleSuggestNextFocus: () => void;
  addSuggestedFocus: (focus: string) => void;
  closeSuggestions: () => void;
}

export function useGeneration({ 
  board, 
  llmConfig, 
  onUpdateBoard 
}: UseGenerationProps): UseGenerationReturn {
  const [isGenerating, setIsGenerating] = useState(false);
  const [regeneratingFruitId, setRegeneratingFruitId] = useState<string | null>(null);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [suggestedFocuses, setSuggestedFocuses] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [jobElapsedMs, setJobElapsedMs] = useState<Record<string, number>>({});

  // Always use latest board for updates (prevents stale closures after async operations and refreshes)
  const boardRef = useRef(board);
  useEffect(() => {
    boardRef.current = board;
  }, [board]);

  // Latest versions of mutating functions for use inside intervals / async callbacks
  const onUpdateBoardRef = useRef(onUpdateBoard);
  const updatePhaseRef = useRef<((phaseId: string, updates: Partial<Phase>) => void) | null>(null);
  const setIsGeneratingRef = useRef<((v: boolean) => void) | null>(null);
  const setRegeneratingFruitIdRef = useRef<((v: string | null) => void) | null>(null);
  const setJobElapsedMsRef = useRef(setJobElapsedMs);

  useEffect(() => {
    onUpdateBoardRef.current = onUpdateBoard;
  }, [onUpdateBoard]);

  useEffect(() => {
    setJobElapsedMsRef.current = setJobElapsedMs;
  }, [setJobElapsedMs]);

  function clearJobElapsed(phaseId: string) {
    setJobElapsedMsRef.current((prev) => {
      if (!(phaseId in prev)) return prev;
      const next = { ...prev };
      delete next[phaseId];
      return next;
    });
  }

  // Track active poll intervals by phaseId so we can resume after page close/reopen.
  const pollersRef = useRef<Map<string, ReturnType<typeof setInterval>>>(new Map());
  // For per-fruit alternative regeneration jobs
  const fruitRegenPollersRef = useRef<Map<string, ReturnType<typeof setInterval>>>(new Map());

  function clearPoller(phaseId: string) {
    const existing = pollersRef.current.get(phaseId);
    if (existing) {
      clearInterval(existing);
      pollersRef.current.delete(phaseId);
    }
  }

  function clearFruitRegenPoller(fruitId: string) {
    const existing = fruitRegenPollersRef.current.get(fruitId);
    if (existing) {
      clearInterval(existing);
      fruitRegenPollersRef.current.delete(fruitId);
    }
  }

  function startPollingJob(phaseId: string, jobId: string) {
    clearPoller(phaseId);

    const tick = async () => {
      try {
        const res = await fetch(`/api/generations/${jobId}`, { credentials: 'include' });
        if (!res.ok) return;

        const data: unknown = await res.json();
        if (!isGenerationJob(data)) return;

        if (data.status === 'completed' && Array.isArray(data.fruits)) {
          clearPoller(phaseId);
          clearJobElapsed(phaseId);
          updatePhaseRef.current?.(phaseId, {
            fruits: data.fruits.map(
              (generatedFruit: GeneratedFruit, index: number) => ({
                id: `${phaseId}-f-${index}`,
                title: generatedFruit.title,
                context: generatedFruit.context || '',
                status: 'normal',
              }),
            ),
            isPending: false,
            jobId: undefined,
            generationError: undefined,
            generationDurationMs: data.durationMs,
          });
          setIsGeneratingRef.current?.(false);
        } else if (data.status === 'failed') {
          clearPoller(phaseId);
          clearJobElapsed(phaseId);
          updatePhaseRef.current?.(phaseId, {
            isPending: true,
            generationError: data.error || 'Generation failed',
            jobId: undefined,
          });
          setIsGeneratingRef.current?.(false);
        } else if (data.status === 'cancelled') {
          clearPoller(phaseId);
          clearJobElapsed(phaseId);
          const current = boardRef.current;
          onUpdateBoardRef.current({
            ...current,
            phases: current.phases.filter((phase) => phase.id !== phaseId),
          });
          setIsGeneratingRef.current?.(false);
        } else if (data.status === 'pending' && data.elapsedMs != null) {
          setJobElapsedMsRef.current((prev) => ({
            ...prev,
            [phaseId]: data.elapsedMs!,
          }));
        }
      } catch {
        // transient network error, keep polling
      }
    };

    // Check immediately (important after refresh so we don't wait 2s)
    tick();

    const interval = setInterval(tick, 2200);
    pollersRef.current.set(phaseId, interval);
  }

  function startFruitRegenPolling(phaseId: string, fruitId: string, jobId: string) {
    clearFruitRegenPoller(fruitId);

    const tick = async () => {
      try {
        const res = await fetch(`/api/generations/${jobId}`, { credentials: 'include' });
        if (!res.ok) return;

        const data: unknown = await res.json();
        if (!isGenerationJob(data)) return;

        if (data.status === 'completed' && data.alternative) {
          clearFruitRegenPoller(fruitId);
          const currentPhase = boardRef.current.phases.find(
            (phase) => phase.id === phaseId,
          );
          if (currentPhase) {
            updatePhaseRef.current?.(phaseId, {
              fruits: currentPhase.fruits.map((fruit) =>
                fruit.id === fruitId
                  ? {
                      ...fruit,
                      title: data.alternative!.title,
                      context: data.alternative!.context || '',
                      regenJobId: undefined,
                    }
                  : fruit,
              ),
            });
          }
          setIsGeneratingRef.current?.(false);
          setRegeneratingFruitIdRef.current?.(null);
        } else if (data.status === 'failed') {
          clearFruitRegenPoller(fruitId);
          const currentPhase = boardRef.current.phases.find(
            (phase) => phase.id === phaseId,
          );
          if (currentPhase) {
            updatePhaseRef.current?.(phaseId, {
              fruits: currentPhase.fruits.map((fruit) =>
                fruit.id === fruitId
                  ? { ...fruit, regenJobId: undefined }
                  : fruit,
              ),
            });
          }
          setIsGeneratingRef.current?.(false);
          setRegeneratingFruitIdRef.current?.(null);
        }
      } catch {
        /* keep polling */
      }
    };

    tick();
    const interval = setInterval(tick, 2200);
    fruitRegenPollersRef.current.set(fruitId, interval);
  }

  const updatePhase = useCallback((phaseId: string, updates: Partial<Phase>) => {
    const current = boardRef.current;
    const updatedPhases = current.phases.map((phase) =>
      phase.id === phaseId ? { ...phase, ...updates } : phase,
    );
    onUpdateBoard({ ...current, phases: updatedPhases });
  }, [onUpdateBoard]);

  // Keep the latest implementations in refs for callbacks that outlive renders (pollers)
  useEffect(() => {
    updatePhaseRef.current = updatePhase;
  }, [updatePhase]);

  useEffect(() => {
    setIsGeneratingRef.current = setIsGenerating;
  }, [setIsGenerating]);

  useEffect(() => {
    setRegeneratingFruitIdRef.current = setRegeneratingFruitId;
  }, [setRegeneratingFruitId]);

  // Shared helper for kicking off any *phase-level* background generation job
  // (initial, next phase, or retry). All long-running fruit generation for
  // phases goes through the companion server so it can survive tab close.
  // Callers are responsible for:
  // - creating the pending phase entry (when needed)
  // - setting isGenerating true
  // - building the correct params shape
  // - pre-clearing state on retry
  // The helper only does the POST + wiring jobId + starting the poller (or error path).
  const startPhaseGenerationJob = useCallback(async (phaseId: string, jobParams: PhaseGenerationParams) => {
    try {
      const res = await fetch('/api/generations', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ llmConfig, params: jobParams }),
      });

      if (!res.ok) throw new Error('Failed to start generation');

      const body = (await res.json()) as CreateGenerationResponse;
      updatePhase(phaseId, { jobId: body.jobId });
      startPollingJob(phaseId, body.jobId);
      // On success we intentionally do *not* clear isGenerating here.
      // The poller tick (startPollingJob) does that when it sees 'completed'.
    } catch (e: unknown) {
      updatePhase(phaseId, {
        isPending: true,
        generationError: getErrorMessage(e) || 'Failed to contact generation server',
      });
      setIsGenerating(false);
    }
  }, [llmConfig, updatePhase, setIsGenerating]);

  const startInitialGeneration = useCallback(async (goal: string, count?: number) => {
    if (board.phases.length > 0) return;

    // This (the very first prompt after creating a board) goes through the exact
    // same server background job mechanism as "Next Phase":
    // - POST /api/generations (server starts runJob in the background)
    // - persist jobId + isPending on the Phase
    // - startPollingJob (or resume on reload)
    // This is what lets generation survive closing the tab.

    const phaseId = `phase-${Date.now()}`;
    const fruitCount = clampFruitCount(count);

    // Build a *single* board update containing both the new pending phase and
    // (if needed) the objective. Doing two separate onUpdateBoard calls can
    // cause the second one (built from a stale snapshot) to clobber the pending
    // phase added by the first.
    const current = boardRef.current;
    const pendingPhase: Phase = {
      id: phaseId,
      fruits: [],
      isPending: true,
      position: nextPhasePosition(current.phases),
    };
    const shouldSetObjective = !current.objective;
    onUpdateBoard({
      ...current,
      phases: [...current.phases, pendingPhase],
      ...(shouldSetObjective ? { objective: goal } : {}),
    });

    setIsGenerating(true);

    await startPhaseGenerationJob(phaseId, {
      goal,
      more: [],
      exclude: [],
      normal: [],
      extraGuidance: goal,
      focuses: board.focuses || [],
      count: fruitCount,
    });
  }, [board, onUpdateBoard, startPhaseGenerationJob]);

  const startNextPhase = useCallback(async (extraGuidance = '', count?: number) => {
    const trimmedExtra = extraGuidance.trim();
    const currentFocuses = board.focuses || [];
    let newFocuses = [...currentFocuses];
    const fruitCount = clampFruitCount(count);

    // Build base for a *single* update that includes both any new focus and the
    // pending phase. Separate onUpdateBoard calls risk one clobbering the other
    // due to stale snapshots at call time.
    let baseForUpdate = boardRef.current;
    if (trimmedExtra && !currentFocuses.includes(trimmedExtra)) {
      newFocuses = [...currentFocuses, trimmedExtra];
      baseForUpdate = { ...baseForUpdate, focuses: newFocuses };
    }

    const phaseId = `phase-${Date.now()}`;
    const pendingPhase: Phase = {
      id: phaseId,
      fruits: [],
      isPending: true,
      position: nextPhasePosition(baseForUpdate.phases),
    };
    onUpdateBoard({
      ...baseForUpdate,
      phases: [...baseForUpdate.phases, pendingPhase],
    });

    setIsGenerating(true);

    // Collect current selections (more/exclude/normal)
    const more: string[] = [];
    const exclude: string[] = [];
    const normal: string[] = [];

    board.phases.forEach((phase) => {
      phase.fruits.forEach((fruit) => {
        const label = `${fruit.title}${fruit.context ? ' — ' + fruit.context : ''}`;
        if (fruit.status === 'more') more.push(label);
        else if (fruit.status === 'exclude') exclude.push(label);
        else normal.push(label);
      });
    });

    await startPhaseGenerationJob(phaseId, {
      goal: board.objective,
      more,
      exclude,
      normal,
      extraGuidance: trimmedExtra || undefined,
      focuses: newFocuses,
      count: fruitCount,
    });
  }, [board, onUpdateBoard, startPhaseGenerationJob]);

  const regenerateFruit = useCallback(async (phaseId: string, fruitId: string) => {
    const phase = board.phases.find((item) => item.id === phaseId);
    if (!phase) return;

    const currentFruit = phase.fruits.find((item) => item.id === fruitId);
    if (!currentFruit) return;

    setRegeneratingFruitId(fruitId);

    const more = phase.fruits
      .filter((fruit) => fruit.status === 'more')
      .map((fruit) => fruit.title);
    const exclude = phase.fruits
      .filter((fruit) => fruit.status === 'exclude')
      .map((fruit) => fruit.title);

    try {
      const res = await fetch('/api/generations', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          llmConfig,
          task: 'fruit-alternative',
          params: {
            goal: board.objective,
            focuses: board.focuses || [],
            lastPhaseFruits: phase.fruits,
            currentFruit: { title: currentFruit.title, context: currentFruit.context },
            more,
            exclude,
          },
        }),
      });

      if (!res.ok) throw new Error('Failed to start alternative generation');

      const body = (await res.json()) as CreateGenerationResponse;

      // Persist regen job on the fruit so refresh can recover
      const current = boardRef.current;
      const updatedPhases = current.phases.map((phase) => {
        if (phase.id !== phaseId) return phase;
        return {
          ...phase,
          fruits: phase.fruits.map((fruit) =>
            fruit.id === fruitId
              ? { ...fruit, regenJobId: body.jobId }
              : fruit,
          ),
        };
      });
      onUpdateBoard({ ...current, phases: updatedPhases });

      startFruitRegenPolling(phaseId, fruitId, body.jobId);
    } catch (e: unknown) {
      console.error('Regenerate failed', e);
      setRegeneratingFruitId(null);
      const current = boardRef.current;
      const updatedPhases = current.phases.map((phase) => {
        if (phase.id !== phaseId) return phase;
        return {
          ...phase,
          fruits: phase.fruits.map((fruit) =>
            fruit.id === fruitId
              ? { ...fruit, regenJobId: undefined }
              : fruit,
          ),
        };
      });
      onUpdateBoard({ ...current, phases: updatedPhases });
    }
  }, [board, llmConfig, onUpdateBoard]);

  const retryGeneration = useCallback(async (phaseId: string, count?: number) => {
    const phaseIndex = board.phases.findIndex((phase) => phase.id === phaseId);
    if (phaseIndex === -1) return;

    const isInitial = phaseIndex === 0 && board.phases.length === 1;
    const fruitCount = clampFruitCount(count);

    // Clear previous error/job and mark pending again
    clearPoller(phaseId);
    updatePhase(phaseId, {
      generationError: undefined,
      isPending: true,
      jobId: undefined,
    });

    setIsGenerating(true);

    // Collect context from phases before this one
    const more: string[] = [];
    const exclude: string[] = [];
    const normal: string[] = [];

    board.phases.slice(0, phaseIndex).forEach((phase) => {
      phase.fruits.forEach((fruit) => {
        const label = `${fruit.title}${fruit.context ? ' — ' + fruit.context : ''}`;
        if (fruit.status === 'more') more.push(label);
        else if (fruit.status === 'exclude') exclude.push(label);
        else normal.push(label);
      });
    });

    const params: PhaseGenerationParams = isInitial
      ? {
          goal: board.objective,
          more: [],
          exclude: [],
          normal: [],
          extraGuidance: board.objective,
          focuses: board.focuses || [],
          count: fruitCount,
        }
      : {
          goal: board.objective,
          more,
          exclude,
          normal,
          extraGuidance: undefined,
          focuses: board.focuses || [],
          count: fruitCount,
        };

    await startPhaseGenerationJob(phaseId, params);
  }, [board, updatePhase, startPhaseGenerationJob]);

  const stopGeneration = useCallback(async (phaseId: string) => {
    const phase = boardRef.current.phases.find((phase) => phase.id === phaseId);
    if (!phase?.jobId) return;

    const jobId = phase.jobId;
    clearPoller(phaseId);
    clearJobElapsed(phaseId);

    try {
      await fetch(`/api/generations/${jobId}`, { method: 'DELETE', credentials: 'include' });
    } catch {
      /* best effort — local cleanup still runs */
    }

    const current = boardRef.current;
    onUpdateBoardRef.current({
      ...current,
      phases: current.phases.filter((phase) => phase.id !== phaseId),
    });
    setIsGenerating(false);
  }, []);

  const handleSuggestNextFocus = useCallback(async () => {
    setIsSuggesting(true);
    setShowSuggestions(true);
    try {
      const suggestions = await suggestNextFocuses(llmConfig, board);
      setSuggestedFocuses(suggestions);
    } catch {
      setSuggestedFocuses([
        'Explore practical next steps',
        'Focus on feasibility',
        'Consider long-term impact',
      ]);
    } finally {
      setIsSuggesting(false);
    }
  }, [llmConfig, board]);

  const addSuggestedFocus = useCallback((focus: string) => {
    const current = board.focuses || [];
    if (!current.includes(focus)) {
      onUpdateBoard({ ...board, focuses: [...current, focus] });
    }
  }, [board, onUpdateBoard]);

  const closeSuggestions = useCallback(() => {
    setShowSuggestions(false);
  }, []);

  // Resume pollers for any phases that have a server jobId.
  // This is what makes "close the tab, generation continues on server, come back later" work.
  useEffect(() => {
    let resumedAny = false;
    board.phases.forEach((phase) => {
      if (phase.jobId && phase.isPending && !pollersRef.current.has(phase.id)) {
        if (!phase.generationError) {
          startPollingJob(phase.id, phase.jobId);
          resumedAny = true;
        }
      }
    });
    if (resumedAny) {
      setIsGenerating(true);
    }

    // Also resume any pending fruit alternative generations
    board.phases.forEach((phase) => {
      phase.fruits.forEach((fruit: Fruit) => {
        if (fruit.regenJobId && !fruitRegenPollersRef.current.has(fruit.id)) {
          startFruitRegenPolling(phase.id, fruit.id, fruit.regenJobId);
          setRegeneratingFruitId(fruit.id);
        }
      });
    });
  }, [board.id, board.phases.length]); // phases.length is stable enough + guard inside prevents dupes

  // Cleanup all pollers when the hook unmounts (e.g. navigating away from board)
  useEffect(() => {
    return () => {
      pollersRef.current.forEach((interval) => clearInterval(interval));
      pollersRef.current.clear();
      fruitRegenPollersRef.current.forEach((interval) => clearInterval(interval));
      fruitRegenPollersRef.current.clear();
    };
  }, []);

  return {
    isGenerating,
    regeneratingFruitId,
    isSuggesting,
    suggestedFocuses,
    showSuggestions,
    startInitialGeneration: startInitialGeneration,
    startNextPhase,
    regenerateFruit,
    retryGeneration,
    stopGeneration,
    jobElapsedMs,
    handleSuggestNextFocus,
    addSuggestedFocus,
    closeSuggestions,
  };
}
