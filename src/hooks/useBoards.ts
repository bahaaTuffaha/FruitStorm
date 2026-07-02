import { useCallback, useEffect, useState } from 'react';
import type { Board } from '../types';

const STORAGE_KEY = 'brainstorm-boards-v1';

function loadBoards(): Board[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    // Migrate old boards that didn't have focuses
    return parsed.map((b: any) => ({
      ...b,
      focuses: Array.isArray(b.focuses) ? b.focuses : [],
    }));
  } catch {
    return [];
  }
}

function saveBoards(boards: Board[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(boards));
  } catch {
    // ignore quota errors
  }
}

export function useBoards() {
  const [boards, setBoards] = useState<Board[]>(() => loadBoards());

  useEffect(() => {
    saveBoards(boards);
  }, [boards]);

  const createBoard = useCallback((title: string, initialData: Partial<Board> = {}) => {
    const newBoard: Board = {
      id: `board-${Date.now()}`,
      title: title.trim() || 'Untitled Board',
      objective: '',
      focuses: [],
      phases: [],
      createdAt: Date.now(),
      ...initialData,
    };
    setBoards((prev) => [newBoard, ...prev]);
    return newBoard.id;
  }, []);

  const updateBoard = useCallback((updated: Board) => {
    setBoards((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
  }, []);

  const deleteBoard = useCallback((id: string) => {
    setBoards((prev) => prev.filter((b) => b.id !== id));
  }, []);

  const getBoard = useCallback((id: string) => boards.find((b) => b.id === id), [boards]);

  return {
    boards,
    createBoard,
    updateBoard,
    deleteBoard,
    getBoard,
  };
}
