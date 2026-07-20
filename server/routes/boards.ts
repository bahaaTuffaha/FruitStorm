import { Router } from 'express';
import type { AuthedRequest } from '../auth-middleware';
import { requireAuth } from '../auth-middleware';
import {
  deleteBoardForUser,
  getBoardForUser,
  insertBoard,
  listBoardsForUser,
  updateBoardForUser,
} from '../db';
import type { Board, BoardMode } from '../../src/types';
import { newId } from '../crypto';

export const boardsRouter = Router();

boardsRouter.use(requireAuth);

function isBoardMode(value: unknown): value is BoardMode {
  return value === 'phases' || value === 'explore';
}

function normalizeBoard(raw: unknown, fallbackId?: string): Board | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const id =
    typeof record.id === 'string' && record.id
      ? record.id
      : fallbackId || newId('board');
  if (!Array.isArray(record.phases) && record.phases !== undefined) return null;

  const mode: BoardMode = isBoardMode(record.mode) ? record.mode : 'phases';

  return {
    id,
    title:
      typeof record.title === 'string' && record.title.trim()
        ? record.title.trim()
        : 'Untitled Board',
    objective: typeof record.objective === 'string' ? record.objective : '',
    focuses: Array.isArray(record.focuses)
      ? record.focuses.filter(
          (focus): focus is string => typeof focus === 'string',
        )
      : [],
    phases: Array.isArray(record.phases)
      ? (record.phases as Board['phases'])
      : [],
    createdAt:
      typeof record.createdAt === 'number' ? record.createdAt : Date.now(),
    mode,
  };
}

boardsRouter.get('/', (req: AuthedRequest, res) => {
  res.json({ boards: listBoardsForUser(req.user!.id) });
});

boardsRouter.get('/:id', (req: AuthedRequest, res) => {
  const board = getBoardForUser(req.user!.id, req.params.id);
  if (!board) {
    res.status(404).json({ error: 'Board not found' });
    return;
  }
  res.json({ board });
});

boardsRouter.post('/', (req: AuthedRequest, res) => {
  const body = req.body ?? {};
  const mode: BoardMode = isBoardMode(body.mode) ? body.mode : 'phases';
  const title =
    typeof body.title === 'string' && body.title.trim()
      ? body.title.trim()
      : 'Untitled Board';

  const partial = normalizeBoard(body.board ?? body, newId('board'));
  const board: Board = {
    id: partial?.id || newId('board'),
    title: partial?.title || title,
    objective: partial?.objective || '',
    focuses: partial?.focuses || [],
    phases: partial?.phases || [],
    createdAt: partial?.createdAt || Date.now(),
    mode: partial?.mode || mode,
  };

  // Explicit create fields win
  if (typeof body.title === 'string' && body.title.trim()) board.title = body.title.trim();
  if (isBoardMode(body.mode)) board.mode = body.mode;

  const saved = insertBoard(req.user!.id, board);
  res.status(201).json({ board: saved });
});

boardsRouter.put('/:id', (req: AuthedRequest, res) => {
  const bodyBoard = req.body?.board ?? req.body;
  const normalized = normalizeBoard(
    { ...bodyBoard, id: req.params.id },
    req.params.id,
  );
  if (!normalized) {
    res.status(400).json({ error: 'Invalid board payload' });
    return;
  }
  if (normalized.id !== req.params.id) {
    res.status(400).json({ error: 'Board id mismatch' });
    return;
  }
  // Preserve client save revision for stale-write checks
  if (
    bodyBoard &&
    typeof bodyBoard === 'object' &&
    typeof (bodyBoard as { saveRevision?: unknown }).saveRevision === 'number'
  ) {
    (normalized as Board & { saveRevision: number }).saveRevision = (
      bodyBoard as { saveRevision: number }
    ).saveRevision;
  }
  try {
    const saved = updateBoardForUser(req.user!.id, normalized);
    if (!saved) {
      res.status(404).json({ error: 'Board not found' });
      return;
    }
    res.json({ board: saved });
  } catch (e: unknown) {
    if (
      e instanceof Error &&
      ((e as Error & { code?: string }).code === 'STALE_REVISION' ||
        e.message === 'STALE_REVISION')
    ) {
      res.status(409).json({ error: 'Stale board revision' });
      return;
    }
    throw e;
  }
});

boardsRouter.delete('/:id', (req: AuthedRequest, res) => {
  // Idempotent: always 200 once auth ok (missing board = already deleted)
  deleteBoardForUser(req.user!.id, req.params.id);
  res.json({ ok: true });
});
