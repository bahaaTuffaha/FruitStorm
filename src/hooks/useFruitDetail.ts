import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  Board,
  CreateGenerationResponse,
  Fruit,
  FruitDetailMode,
  FruitExpansion,
  LLMConfig,
  PhasePosition,
} from '../types';
import { isGenerationJob } from '../types';
import { getErrorMessage } from '../lib/errors';
import {
  defaultExploreDetailPosition,
  defaultFruitDetailPosition,
} from '../lib/fruitDetailLayout';

interface UseFruitDetailProps {
  board: Board;
  llmConfig: LLMConfig;
  onUpdateBoard: (updated: Board, options?: { immediate?: boolean }) => void;
}

export function useFruitDetail({
  board,
  llmConfig,
  onUpdateBoard,
}: UseFruitDetailProps) {
  const boardRef = useRef(board);
  useEffect(() => {
    boardRef.current = board;
  }, [board]);

  const pollersRef = useRef(new Map<string, number>());
  const [detailElapsedMs, setDetailElapsedMs] = useState<
    Record<string, number>
  >({});

  const clearPoller = (fruitId: string) => {
    const timer = pollersRef.current.get(fruitId);
    if (timer) {
      clearInterval(timer);
      pollersRef.current.delete(fruitId);
    }
  };

  const patchFruit = useCallback(
    (
      phaseId: string,
      fruitId: string,
      updater: (fruit: Fruit) => Fruit,
      options?: { immediate?: boolean },
    ) => {
      const current = boardRef.current;
      const next: Board = {
        ...current,
        phases: current.phases.map((phase) => {
          if (phase.id !== phaseId) return phase;
          return {
            ...phase,
            fruits: phase.fruits.map((fruit) =>
              fruit.id === fruitId ? updater(fruit) : fruit,
            ),
          };
        }),
      };
      boardRef.current = next;
      onUpdateBoard(next, options);
    },
    [onUpdateBoard],
  );

  const startPolling = useCallback(
    (phaseId: string, fruitId: string, jobId: string) => {
      clearPoller(fruitId);

      const tick = async () => {
        try {
          const response = await fetch(`/api/generations/${jobId}`, {
            credentials: 'include',
          });
          if (!response.ok) return;
          const data: unknown = await response.json();
          if (!isGenerationJob(data)) return;

          if (data.status === 'pending' && data.elapsedMs != null) {
            setDetailElapsedMs((previous) => ({
              ...previous,
              [fruitId]: data.elapsedMs!,
            }));
          }

          if (data.status === 'completed' && typeof data.detail === 'string') {
            clearPoller(fruitId);
            setDetailElapsedMs((previous) => {
              const next = { ...previous };
              delete next[fruitId];
              return next;
            });

            patchFruit(
              phaseId,
              fruitId,
              (fruit) => {
                const previousBody = fruit.expansion?.body ?? '';
                const pendingMode = fruit.expansion?.pendingMode ?? 'expand';
                const nextBody =
                  pendingMode === 'continue' && previousBody.trim()
                    ? `${previousBody.trim()}\n\n${data.detail!.trim()}`
                    : data.detail!.trim();
                return {
                  ...fruit,
                  expansion: {
                    ...(fruit.expansion ?? { body: '' }),
                    body: nextBody,
                    jobId: undefined,
                    isPending: false,
                    pendingMode: undefined,
                    generationError: undefined,
                    generationDurationMs: data.durationMs,
                  },
                };
              },
              { immediate: true },
            );
          } else if (
            data.status === 'failed' ||
            data.status === 'cancelled'
          ) {
            clearPoller(fruitId);
            setDetailElapsedMs((previous) => {
              const next = { ...previous };
              delete next[fruitId];
              return next;
            });
            patchFruit(
              phaseId,
              fruitId,
              (fruit) => ({
                ...fruit,
                expansion: {
                  ...(fruit.expansion ?? { body: '' }),
                  jobId: undefined,
                  isPending: false,
                  pendingMode: undefined,
                  generationError:
                    data.error ||
                    (data.status === 'cancelled'
                      ? 'Generation cancelled'
                      : 'Generation failed'),
                },
              }),
              { immediate: true },
            );
          }
        } catch {
          /* keep polling */
        }
      };

      void tick();
      pollersRef.current.set(fruitId, window.setInterval(tick, 900));
    },
    [patchFruit],
  );

  // Resume pending detail jobs after reload
  useEffect(() => {
    board.phases.forEach((phase) => {
      phase.fruits.forEach((fruit) => {
        const expansion = fruit.expansion;
        if (
          expansion?.jobId &&
          expansion.isPending &&
          !pollersRef.current.has(fruit.id)
        ) {
          startPolling(phase.id, fruit.id, expansion.jobId);
        }
      });
    });
  }, [board.id, board.phases, startPolling]);

  useEffect(() => {
    return () => {
      pollersRef.current.forEach((timer) => clearInterval(timer));
      pollersRef.current.clear();
    };
  }, []);

  const runDetailJob = useCallback(
    async (
      phaseId: string,
      fruitId: string,
      detailMode: FruitDetailMode,
    ) => {
      const current = boardRef.current;
      const phase = current.phases.find((item) => item.id === phaseId);
      const fruit = phase?.fruits.find((item) => item.id === fruitId);
      if (!phase || !fruit) return;

      const fruitIndex = phase.fruits.findIndex((item) => item.id === fruitId);
      const phaseIndex = current.phases.findIndex((item) => item.id === phaseId);
      const isExplore = current.mode === 'explore';

      const fallbackPosition = isExplore
        ? defaultExploreDetailPosition(Math.max(0, fruitIndex))
        : defaultFruitDetailPosition(
            phase.position,
            Math.max(0, fruitIndex),
          );

      // Ensure expansion shell exists (position preserved when regenerating)
      const baseExpansion: FruitExpansion = {
        body: fruit.expansion?.body ?? '',
        position: fruit.expansion?.position ?? fallbackPosition,
        isPending: true,
        pendingMode: detailMode,
        generationError: undefined,
        jobId: undefined,
      };

      patchFruit(phaseId, fruitId, (item) => ({
        ...item,
        expansion: { ...baseExpansion, isPending: true, pendingMode: detailMode },
      }));

      try {
        const response = await fetch('/api/generations', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            llmConfig,
            task: 'fruit-detail',
            params: {
              goal: current.objective || fruit.title,
              focuses: current.focuses || [],
              fruit: { title: fruit.title, context: fruit.context },
              existingBody: fruit.expansion?.body,
              detailMode,
            },
          }),
        });
        if (!response.ok) throw new Error('Failed to start detail generation');
        const body = (await response.json()) as CreateGenerationResponse;

        patchFruit(phaseId, fruitId, (item) => ({
          ...item,
          expansion: {
            ...(item.expansion ?? baseExpansion),
            jobId: body.jobId,
            isPending: true,
            pendingMode: detailMode,
            generationError: undefined,
          },
        }));

        startPolling(phaseId, fruitId, body.jobId);
      } catch (error: unknown) {
        patchFruit(
          phaseId,
          fruitId,
          (item) => ({
            ...item,
            expansion: {
              ...(item.expansion ?? baseExpansion),
              isPending: false,
              jobId: undefined,
              generationError:
                getErrorMessage(error) || 'Detail generation failed',
            },
          }),
          { immediate: true },
        );
      }

      // silence unused in case layout helpers need phaseIndex later
      void phaseIndex;
    },
    [llmConfig, patchFruit, startPolling],
  );

  const openFruitDetail = useCallback(
    (phaseId: string, fruitId: string) => {
      const fruit = boardRef.current.phases
        .find((phase) => phase.id === phaseId)
        ?.fruits.find((item) => item.id === fruitId);
      if (!fruit) return;
      // If already open with body and not pending, just ensure visible (no re-gen)
      if (fruit.expansion?.body && !fruit.expansion.isPending) return;
      void runDetailJob(phaseId, fruitId, 'expand');
    },
    [runDetailJob],
  );

  const regenerateFruitDetail = useCallback(
    (phaseId: string, fruitId: string) => {
      void runDetailJob(phaseId, fruitId, 'regenerate');
    },
    [runDetailJob],
  );

  const continueFruitDetail = useCallback(
    (phaseId: string, fruitId: string) => {
      void runDetailJob(phaseId, fruitId, 'continue');
    },
    [runDetailJob],
  );

  const closeFruitDetail = useCallback(
    (phaseId: string, fruitId: string) => {
      clearPoller(fruitId);
      patchFruit(
        phaseId,
        fruitId,
        (fruit) => {
          const { expansion: _removed, ...rest } = fruit;
          return rest;
        },
        { immediate: true },
      );
    },
    [patchFruit],
  );

  const updateFruitDetailPosition = useCallback(
    (phaseId: string, fruitId: string, position: PhasePosition) => {
      patchFruit(
        phaseId,
        fruitId,
        (fruit) => ({
          ...fruit,
          expansion: fruit.expansion
            ? { ...fruit.expansion, position }
            : { body: '', position },
        }),
        { immediate: true },
      );
    },
    [patchFruit],
  );

  const updateFruitDetailBody = useCallback(
    (phaseId: string, fruitId: string, body: string) => {
      patchFruit(
        phaseId,
        fruitId,
        (fruit) => ({
          ...fruit,
          expansion: fruit.expansion
            ? { ...fruit.expansion, body }
            : { body },
        }),
        { immediate: true },
      );
    },
    [patchFruit],
  );

  return {
    detailElapsedMs,
    openFruitDetail,
    regenerateFruitDetail,
    continueFruitDetail,
    closeFruitDetail,
    updateFruitDetailPosition,
    updateFruitDetailBody,
  };
}
