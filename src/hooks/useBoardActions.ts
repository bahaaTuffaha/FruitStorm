import { useCallback, useEffect, useRef } from "react";
import type { Board, Fruit, FruitStatus, PhasePosition } from "../types";
import { fruitDisplayTitle } from "../lib/fruit";

export type BoardUpdateOptions = { immediate?: boolean };

interface UseBoardActionsProps {
  board: Board;
  onUpdateBoard: (updated: Board, options?: BoardUpdateOptions) => void;
  onForkPhase?: (phaseIndex: number) => void;
}

/**
 * Board mutations always apply on top of the latest board snapshot (ref),
 * so rapid deletes/status clicks never re-apply a stale phases array.
 */
export function useBoardActions({
  board,
  onUpdateBoard,
  onForkPhase,
}: UseBoardActionsProps) {
  const boardRef = useRef(board);
  useEffect(() => {
    boardRef.current = board;
  }, [board]);

  const commit = useCallback(
    (next: Board, options?: BoardUpdateOptions) => {
      boardRef.current = next;
      onUpdateBoard(next, options);
    },
    [onUpdateBoard],
  );

  const updateFruitStatus = useCallback(
    (phaseId: string, fruitId: string, status: FruitStatus) => {
      const current = boardRef.current;
      const updatedPhases = current.phases.map((phase) => {
        if (phase.id !== phaseId) return phase;
        return {
          ...phase,
          fruits: phase.fruits.map((fruit) => {
            if (fruit.id !== fruitId) return fruit;
            return {
              ...fruit,
              title: fruitDisplayTitle(fruit, "Idea"),
              context: fruit.context || "",
              status,
            };
          }),
        };
      });
      commit({ ...current, phases: updatedPhases });
    },
    [commit],
  );

  const updateFruit = useCallback(
    (phaseId: string, fruitId: string, title: string, context: string) => {
      const current = boardRef.current;
      const updatedPhases = current.phases.map((phase) => {
        if (phase.id !== phaseId) return phase;
        return {
          ...phase,
          fruits: phase.fruits.map((fruit) =>
            fruit.id === fruitId ? { ...fruit, title, context } : fruit,
          ),
        };
      });
      commit({ ...current, phases: updatedPhases });
    },
    [commit],
  );

  const deleteFruit = useCallback(
    (phaseId: string, fruitId: string) => {
      const current = boardRef.current;
      const updatedPhases = current.phases.map((phase) => {
        if (phase.id !== phaseId) return phase;
        return {
          ...phase,
          fruits: phase.fruits.filter((fruit) => fruit.id !== fruitId),
        };
      });
      commit({ ...current, phases: updatedPhases }, { immediate: true });
    },
    [commit],
  );

  const addFruit = useCallback(
    (phaseId: string) => {
      const current = boardRef.current;
      const phase = current.phases.find((item) => item.id === phaseId);
      if (!phase) return;

      const newFruit: Fruit = {
        id: `fruit-${Date.now()}`,
        title: "New idea",
        context: "Describe this idea here...",
        status: "normal" as const,
      };

      const updatedPhases = current.phases.map((item) => {
        if (item.id !== phaseId) return item;
        return { ...item, fruits: [...item.fruits, newFruit] };
      });
      commit({ ...current, phases: updatedPhases }, { immediate: true });
    },
    [commit],
  );

  const reorderFruits = useCallback(
    (phaseId: string, newFruits: Fruit[]) => {
      const current = boardRef.current;
      const updatedPhases = current.phases.map((phase) => {
        if (phase.id !== phaseId) return phase;
        return { ...phase, fruits: newFruits };
      });
      commit({ ...current, phases: updatedPhases }, { immediate: true });
    },
    [commit],
  );

  const moveFruitToLastPhase = useCallback(
    (phaseId: string, fruitId: string) => {
      const current = boardRef.current;
      if (current.phases.length === 0) return;
      const lastPhase = current.phases[current.phases.length - 1];
      if (lastPhase.id === phaseId) return;

      const fromPhase = current.phases.find((phase) => phase.id === phaseId);
      if (!fromPhase) return;

      const fruit = fromPhase.fruits.find((item) => item.id === fruitId);
      if (!fruit) return;

      const updatedPhases = current.phases.map((phase) => {
        if (phase.id === phaseId) {
          return {
            ...phase,
            fruits: phase.fruits.filter((item) => item.id !== fruitId),
          };
        }
        if (phase.id === lastPhase.id) {
          return { ...phase, fruits: [...phase.fruits, fruit] };
        }
        return phase;
      });
      commit({ ...current, phases: updatedPhases }, { immediate: true });
    },
    [commit],
  );

  const moveFruit = useCallback(
    (
      fromPhaseId: string,
      fruitId: string,
      toPhaseId: string,
      targetIndex?: number,
    ) => {
      if (fromPhaseId === toPhaseId) return;
      const current = boardRef.current;

      const fromPhase = current.phases.find((phase) => phase.id === fromPhaseId);
      const toPhase = current.phases.find((phase) => phase.id === toPhaseId);
      if (!fromPhase || !toPhase) return;

      const fruit = fromPhase.fruits.find((item) => item.id === fruitId);
      if (!fruit) return;

      const updatedPhases = current.phases.map((phase) => {
        if (phase.id === fromPhaseId) {
          return {
            ...phase,
            fruits: phase.fruits.filter((item) => item.id !== fruitId),
          };
        }
        return phase;
      });

      const targetIdx = updatedPhases.findIndex(
        (phase) => phase.id === toPhaseId,
      );
      if (targetIdx === -1) return;

      const targetFruits = [...updatedPhases[targetIdx].fruits];
      let insertAt = targetIndex ?? targetFruits.length;
      if (insertAt < 0) insertAt = 0;
      if (insertAt > targetFruits.length) insertAt = targetFruits.length;

      targetFruits.splice(insertAt, 0, fruit);
      updatedPhases[targetIdx] = {
        ...updatedPhases[targetIdx],
        fruits: targetFruits,
      };

      commit({ ...current, phases: updatedPhases }, { immediate: true });
    },
    [commit],
  );

  const clearPhases = useCallback(() => {
    const current = boardRef.current;
    commit({ ...current, phases: [] }, { immediate: true });
  }, [commit]);

  const deletePhase = useCallback(
    (index: number) => {
      const current = boardRef.current;
      const newPhases = current.phases.filter((_, phaseIndex) => phaseIndex !== index);
      commit({ ...current, phases: newPhases }, { immediate: true });
    },
    [commit],
  );

  const updateObjective = useCallback(
    (newObjective: string) => {
      const current = boardRef.current;
      commit({ ...current, objective: newObjective });
    },
    [commit],
  );

  const forkPhase = useCallback(
    (phaseIndex: number) => {
      onForkPhase?.(phaseIndex);
    },
    [onForkPhase],
  );

  const updatePhasePosition = useCallback(
    (phaseId: string, position: PhasePosition) => {
      const current = boardRef.current;
      const updatedPhases = current.phases.map((phase) =>
        phase.id === phaseId ? { ...phase, position } : phase,
      );
      commit({ ...current, phases: updatedPhases });
    },
    [commit],
  );

  return {
    updateFruitStatus,
    updateFruit,
    deleteFruit,
    addFruit,
    reorderFruits,
    moveFruitToLastPhase,
    moveFruit,
    clearPhases,
    deletePhase,
    updateObjective,
    forkPhase,
    updatePhasePosition,
  };
}
