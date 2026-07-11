import { useCallback } from "react";
import type { Board, Fruit, FruitStatus, PhasePosition } from "../types";
import { fruitDisplayTitle } from "../lib/fruit";

interface UseBoardActionsProps {
  board: Board;
  onUpdateBoard: (updated: Board) => void;
  onForkPhase?: (phaseIndex: number) => void;
}

export function useBoardActions({
  board,
  onUpdateBoard,
  onForkPhase,
}: UseBoardActionsProps) {
  const updateFruitStatus = useCallback(
    (phaseId: string, fruitId: string, status: FruitStatus) => {
      const updatedPhases = board.phases.map((p) => {
        if (p.id !== phaseId) return p;
        return {
          ...p,
          fruits: p.fruits.map((f) => {
            if (f.id !== fruitId) return f;
            const normalized: Fruit = {
              ...f,
              title: fruitDisplayTitle(f, 'Idea'),
              context: f.context || "",
              status,
            };
            return normalized;
          }),
        };
      });
      onUpdateBoard({ ...board, phases: updatedPhases });
    },
    [board, onUpdateBoard],
  );

  const updateFruit = useCallback(
    (
      phaseId: string,
      fruitId: string,
      title: string,
      context: string,
    ) => {
      const updatedPhases = board.phases.map((p) => {
        if (p.id !== phaseId) return p;
        return {
          ...p,
          fruits: p.fruits.map((f) =>
            f.id === fruitId ? { ...f, title, context } : f,
          ),
        };
      });
      onUpdateBoard({ ...board, phases: updatedPhases });
    },
    [board, onUpdateBoard],
  );

  const deleteFruit = useCallback(
    (phaseId: string, fruitId: string) => {
      const updatedPhases = board.phases.map((p) => {
        if (p.id !== phaseId) return p;
        return {
          ...p,
          fruits: p.fruits.filter((f) => f.id !== fruitId),
        };
      });
      onUpdateBoard({ ...board, phases: updatedPhases });
    },
    [board, onUpdateBoard],
  );

  const addFruit = useCallback(
    (phaseId: string) => {
      const phase = board.phases.find((p) => p.id === phaseId);
      if (!phase) return;

      const newFruit: Fruit = {
        id: `fruit-${Date.now()}`,
        title: "New idea",
        context: "Describe this idea here...",
        status: "normal" as const,
      };

      const updatedPhases = board.phases.map((p) => {
        if (p.id !== phaseId) return p;
        return { ...p, fruits: [...p.fruits, newFruit] };
      });
      onUpdateBoard({ ...board, phases: updatedPhases });
    },
    [board, onUpdateBoard],
  );

  const reorderFruits = useCallback(
    (phaseId: string, newFruits: Fruit[]) => {
      const updatedPhases = board.phases.map((p) => {
        if (p.id !== phaseId) return p;
        return { ...p, fruits: newFruits };
      });
      onUpdateBoard({ ...board, phases: updatedPhases });
    },
    [board, onUpdateBoard],
  );

  const moveFruitToLastPhase = useCallback(
    (phaseId: string, fruitId: string) => {
      if (board.phases.length === 0) return;
      const lastPhase = board.phases[board.phases.length - 1];
      if (lastPhase.id === phaseId) return;

      const fromPhase = board.phases.find((p) => p.id === phaseId);
      if (!fromPhase) return;

      const fruit = fromPhase.fruits.find((f) => f.id === fruitId);
      if (!fruit) return;

      const updatedPhases = board.phases.map((p) => {
        if (p.id === phaseId) {
          return { ...p, fruits: p.fruits.filter((f) => f.id !== fruitId) };
        }
        if (p.id === lastPhase.id) {
          return { ...p, fruits: [...p.fruits, fruit] };
        }
        return p;
      });
      onUpdateBoard({ ...board, phases: updatedPhases });
    },
    [board, onUpdateBoard],
  );

  const moveFruit = useCallback(
    (
      fromPhaseId: string,
      fruitId: string,
      toPhaseId: string,
      targetIndex?: number
    ) => {
      if (fromPhaseId === toPhaseId) return;

      const fromPhase = board.phases.find((p) => p.id === fromPhaseId);
      const toPhase = board.phases.find((p) => p.id === toPhaseId);
      if (!fromPhase || !toPhase) return;

      const fruit = fromPhase.fruits.find((f) => f.id === fruitId);
      if (!fruit) return;

      // Remove from source
      const updatedPhases = board.phases.map((p) => {
        if (p.id === fromPhaseId) {
          return { ...p, fruits: p.fruits.filter((f) => f.id !== fruitId) };
        }
        return p;
      });

      // Find the (possibly updated) target and insert
      const targetIdx = updatedPhases.findIndex((p) => p.id === toPhaseId);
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

      onUpdateBoard({ ...board, phases: updatedPhases });
    },
    [board, onUpdateBoard]
  );

  const clearPhases = useCallback(() => {
    onUpdateBoard({ ...board, phases: [] });
  }, [board, onUpdateBoard]);

  const deletePhase = useCallback(
    (index: number) => {
      const newPhases = board.phases.filter((_, i) => i !== index);
      onUpdateBoard({ ...board, phases: newPhases });
    },
    [board, onUpdateBoard],
  );

  const updateObjective = useCallback(
    (newObjective: string) => {
      onUpdateBoard({ ...board, objective: newObjective });
    },
    [board, onUpdateBoard],
  );

  const forkPhase = useCallback(
    (phaseIndex: number) => {
      onForkPhase?.(phaseIndex);
    },
    [onForkPhase],
  );

  const updatePhasePosition = useCallback(
    (phaseId: string, position: PhasePosition) => {
      const current = board;
      const updatedPhases = current.phases.map((p) =>
        p.id === phaseId ? { ...p, position } : p,
      );
      onUpdateBoard({ ...current, phases: updatedPhases });
    },
    [board, onUpdateBoard],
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
