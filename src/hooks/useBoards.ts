import { useCallback, useEffect, useRef, useState } from 'react';
import type { Board, BoardMode, Phase } from '../types';
import { api } from '../lib/api';

/** Quiet period before a non-urgent save (status toggles, etc.). */
const SAVE_DEBOUNCE_MILLISECONDS = 400;

/** Client-side counter stored on the board so older network writes cannot overwrite newer ones. */
export type BoardWithSaveRevision = Board & { saveRevision?: number };

export type BoardSaveOptions = {
  /**
   * Persist as soon as possible (still does not block the UI).
   * Use for destructive edits: delete fruit/phase, clear phases.
   * Default: debounced (better for rapid status toggles).
   */
  immediate?: boolean;
};

function getSaveRevision(board: Board): number {
  const value = (board as BoardWithSaveRevision).saveRevision;
  return typeof value === 'number' ? value : 0;
}

function withSaveRevision(board: Board, saveRevision: number): BoardWithSaveRevision {
  return { ...board, saveRevision };
}

function normalizeBoard(raw: Board): BoardWithSaveRevision {
  const saveRevision = getSaveRevision(raw);
  return {
    ...raw,
    mode: raw.mode === 'explore' ? 'explore' : 'phases',
    focuses: Array.isArray(raw.focuses) ? raw.focuses : [],
    phases: Array.isArray(raw.phases) ? (raw.phases as Phase[]) : [],
    ...(saveRevision > 0 ? { saveRevision } : {}),
  };
}

export function useBoards(enabled: boolean) {
  const [boards, setBoards] = useState<Board[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);

  /** Newest in-memory board per id (what the user currently sees). */
  const latestBoardByIdRef = useRef(new Map<string, BoardWithSaveRevision>());

  /** Board ids that have local changes not yet confirmed saved. */
  const unsavedBoardIdsRef = useRef(new Set<string>());

  /** Debounce timers per board id. */
  const debounceTimerByBoardIdRef = useRef(
    new Map<string, ReturnType<typeof setTimeout>>(),
  );

  /** Promise chain per board so saves run in order and always end on the latest snapshot. */
  const saveQueueByBoardIdRef = useRef(new Map<string, Promise<void>>());

  /** Board ids with an HTTP save currently in progress. */
  const boardsCurrentlySavingRef = useRef(new Set<string>());

  /** Boards removed this session — never write them again. */
  const deletedBoardIdsRef = useRef(new Set<string>());

  /** Last saveRevision issued per board id. */
  const saveRevisionByBoardIdRef = useRef(new Map<string, number>());

  const nextSaveRevision = (boardId: string): number => {
    const next = (saveRevisionByBoardIdRef.current.get(boardId) ?? 0) + 1;
    saveRevisionByBoardIdRef.current.set(boardId, next);
    return next;
  };

  const storeLatestBoard = (board: BoardWithSaveRevision) => {
    latestBoardByIdRef.current.set(board.id, board);
  };

  const persistBoardToServer = useCallback(async (board: BoardWithSaveRevision) => {
    if (deletedBoardIdsRef.current.has(board.id)) return;

    boardsCurrentlySavingRef.current.add(board.id);
    try {
      if (deletedBoardIdsRef.current.has(board.id)) return;

      const response = await fetch(`/api/boards/${board.id}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board }),
        // Let the browser finish the request if the user refreshes mid-save
        keepalive: true,
      });

      // Board was deleted while this request was running — ensure it stays gone
      if (deletedBoardIdsRef.current.has(board.id)) {
        try {
          await fetch(`/api/boards/${board.id}`, {
            method: 'DELETE',
            credentials: 'include',
            keepalive: true,
          });
        } catch {
          /* already gone or will be cleaned up later */
        }
        return;
      }

      // 409 = server rejected an older revision; a newer save will follow
      if (!response.ok && response.status !== 409) {
        const responseText = await response.text().catch(() => '');
        console.error('Failed to save board', response.status, responseText);
        return;
      }

      // Clear "unsaved" only if nothing newer was typed/clicked during this request
      const latestBoard = latestBoardByIdRef.current.get(board.id);
      if (
        latestBoard &&
        getSaveRevision(latestBoard) === getSaveRevision(board)
      ) {
        unsavedBoardIdsRef.current.delete(board.id);
      }
    } catch (error) {
      if (deletedBoardIdsRef.current.has(board.id)) return;
      console.error('Failed to save board', error);
    } finally {
      boardsCurrentlySavingRef.current.delete(board.id);
    }
  }, []);

  /**
   * Queue a save for this board. Multiple edits share one chain:
   * after each network write, if the board is still unsaved, write again
   * with the newest snapshot (so rapid deletes always land as the final set).
   */
  const queueBoardSave = useCallback(
    (boardId: string) => {
      if (deletedBoardIdsRef.current.has(boardId)) return;

      const previousSave =
        saveQueueByBoardIdRef.current.get(boardId) ?? Promise.resolve();

      const nextSave = previousSave
        .catch(() => undefined)
        .then(async () => {
          for (;;) {
            if (deletedBoardIdsRef.current.has(boardId)) return;
            if (!unsavedBoardIdsRef.current.has(boardId)) return;

            const snapshot = latestBoardByIdRef.current.get(boardId);
            if (!snapshot) {
              unsavedBoardIdsRef.current.delete(boardId);
              return;
            }

            await persistBoardToServer(snapshot);

            // Still marked unsaved → a newer edit happened during the request
            if (!unsavedBoardIdsRef.current.has(boardId)) return;

            const latestBoard = latestBoardByIdRef.current.get(boardId);
            if (
              latestBoard &&
              getSaveRevision(latestBoard) === getSaveRevision(snapshot)
            ) {
              unsavedBoardIdsRef.current.delete(boardId);
              return;
            }
          }
        });

      saveQueueByBoardIdRef.current.set(boardId, nextSave);
    },
    [persistBoardToServer],
  );

  const scheduleBoardSave = useCallback(
    (boardId: string, immediate: boolean) => {
      if (deletedBoardIdsRef.current.has(boardId)) return;

      const existingTimer = debounceTimerByBoardIdRef.current.get(boardId);
      if (existingTimer) {
        clearTimeout(existingTimer);
        debounceTimerByBoardIdRef.current.delete(boardId);
      }

      if (immediate) {
        queueBoardSave(boardId);
        return;
      }

      const timer = setTimeout(() => {
        debounceTimerByBoardIdRef.current.delete(boardId);
        queueBoardSave(boardId);
      }, SAVE_DEBOUNCE_MILLISECONDS);

      debounceTimerByBoardIdRef.current.set(boardId, timer);
    },
    [queueBoardSave],
  );

  /** Flush pending saves now (leaving a board, logout, unmount). */
  const flushBoard = useCallback(
    async (boardId?: string) => {
      const boardIds = boardId
        ? deletedBoardIdsRef.current.has(boardId)
          ? []
          : [boardId]
        : Array.from(unsavedBoardIdsRef.current).filter(
            (id) => !deletedBoardIdsRef.current.has(id),
          );

      for (const id of boardIds) {
        const timer = debounceTimerByBoardIdRef.current.get(id);
        if (timer) {
          clearTimeout(timer);
          debounceTimerByBoardIdRef.current.delete(id);
        }
        unsavedBoardIdsRef.current.add(id);
        queueBoardSave(id);
      }

      await Promise.all(
        boardIds.map(
          (id) => saveQueueByBoardIdRef.current.get(id) ?? Promise.resolve(),
        ),
      );
    },
    [queueBoardSave],
  );

  const reload = useCallback(async () => {
    if (!enabled) {
      setBoards([]);
      setLoading(false);
      return;
    }

    await flushBoard();
    setLoading(true);
    setError(null);

    try {
      const data = await api<{ boards: Board[] }>('/api/boards');
      const list = data.boards
        .map(normalizeBoard)
        .filter((board) => !deletedBoardIdsRef.current.has(board.id));

      latestBoardByIdRef.current = new Map(
        list.map((board) => [board.id, board]),
      );
      for (const board of list) {
        saveRevisionByBoardIdRef.current.set(
          board.id,
          getSaveRevision(board),
        );
      }
      setBoards(list);
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : 'Failed to load boards',
      );
      setBoards([]);
    } finally {
      setLoading(false);
    }
  }, [enabled, flushBoard]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Best-effort save when the tab is closed or refreshed
  useEffect(() => {
    const persistUnsavedOnPageLeave = () => {
      unsavedBoardIdsRef.current.forEach((boardId) => {
        if (deletedBoardIdsRef.current.has(boardId)) return;
        const board = latestBoardByIdRef.current.get(boardId);
        if (!board) return;
        try {
          void fetch(`/api/boards/${board.id}`, {
            method: 'PUT',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ board }),
            keepalive: true,
          });
        } catch {
          /* browser may abort; best effort only */
        }
      });
    };

    window.addEventListener('pagehide', persistUnsavedOnPageLeave);
    window.addEventListener('beforeunload', persistUnsavedOnPageLeave);

    return () => {
      window.removeEventListener('pagehide', persistUnsavedOnPageLeave);
      window.removeEventListener('beforeunload', persistUnsavedOnPageLeave);
      void flushBoard();
    };
  }, [flushBoard]);

  const createBoard = useCallback(
    async (
      title: string,
      initialData: Partial<Board> & { mode?: BoardMode } = {},
    ): Promise<string> => {
      const mode: BoardMode =
        initialData.mode === 'explore' ? 'explore' : 'phases';

      const data = await api<{ board: Board }>('/api/boards', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim() || 'Untitled Board',
          mode,
          board: {
            title: title.trim() || 'Untitled Board',
            mode,
            objective: initialData.objective ?? '',
            focuses: initialData.focuses ?? [],
            phases: initialData.phases ?? [],
            createdAt: Date.now(),
          },
        }),
      });

      const board = normalizeBoard(data.board);
      deletedBoardIdsRef.current.delete(board.id);
      storeLatestBoard(board);
      saveRevisionByBoardIdRef.current.set(board.id, getSaveRevision(board));
      setBoards((previous) => [
        board,
        ...previous.filter((item) => item.id !== board.id),
      ]);
      return board.id;
    },
    [],
  );

  /**
   * Update UI immediately. Network save is debounced by default,
   * or immediate for destructive edits. The save queue always
   * persists the latest snapshot after a burst of changes.
   */
  const updateBoard = useCallback(
    (updated: Board, options?: BoardSaveOptions) => {
      if (deletedBoardIdsRef.current.has(updated.id)) return;

      const saveRevision = nextSaveRevision(updated.id);
      const board = normalizeBoard(withSaveRevision(updated, saveRevision));

      storeLatestBoard(board);
      unsavedBoardIdsRef.current.add(board.id);
      setBoards((previous) =>
        previous.map((item) => (item.id === board.id ? board : item)),
      );
      scheduleBoardSave(board.id, Boolean(options?.immediate));
    },
    [scheduleBoardSave],
  );

  const deleteBoard = useCallback(
    async (boardId: string) => {
      deletedBoardIdsRef.current.add(boardId);

      const timer = debounceTimerByBoardIdRef.current.get(boardId);
      if (timer) {
        clearTimeout(timer);
        debounceTimerByBoardIdRef.current.delete(boardId);
      }
      unsavedBoardIdsRef.current.delete(boardId);
      latestBoardByIdRef.current.delete(boardId);

      setBoards((previous) => previous.filter((item) => item.id !== boardId));

      await (saveQueueByBoardIdRef.current.get(boardId) ?? Promise.resolve()).catch(
        () => undefined,
      );

      try {
        const response = await fetch(`/api/boards/${boardId}`, {
          method: 'DELETE',
          credentials: 'include',
          keepalive: true,
        });
        if (!response.ok && response.status !== 404) {
          throw new Error('Delete failed');
        }
      } catch (deleteError) {
        console.error('Failed to delete board', deleteError);
        deletedBoardIdsRef.current.delete(boardId);
        void reload();
        throw deleteError;
      }
    },
    [reload],
  );

  const getBoard = useCallback(
    (boardId: string) => boards.find((board) => board.id === boardId),
    [boards],
  );

  return {
    boards,
    loading,
    error,
    reload,
    createBoard,
    updateBoard,
    deleteBoard,
    getBoard,
    flushBoard,
  };
}
