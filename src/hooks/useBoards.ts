import { useCallback, useEffect, useState } from 'react';
import type { Board, Phase } from '../types';

const STORAGE_KEY = 'brainstorm-boards-v1';

function migrateStoredBoard(raw: unknown): Board | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;

  if (typeof record.id !== 'string' || !Array.isArray(record.phases)) {
    return null;
  }

  return {
    id: record.id,
    title: typeof record.title === 'string' ? record.title : 'Untitled Board',
    objective: typeof record.objective === 'string' ? record.objective : '',
    focuses: Array.isArray(record.focuses)
      ? record.focuses.filter((f): f is string => typeof f === 'string')
      : [],
    phases: record.phases as Phase[],
    createdAt: typeof record.createdAt === 'number' ? record.createdAt : Date.now(),
  };
}

function loadBoards(): Board[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .map(migrateStoredBoard)
      .filter((b): b is Board => b !== null);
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