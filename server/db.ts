import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'url';
import type { Board, LLMConfig, UserPublic, UserRole } from '../src/types';
import { DEFAULT_LLM_CONFIG } from '../src/types';
import { hashPassword, newId } from './crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultDataDir = path.resolve(__dirname, '../data');
const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : defaultDataDir;
const dbPath = path.join(dataDir, 'fruitstorm.db');

let db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!db) throw new Error('Database not initialized. Call initDb() first.');
  return db;
}

export function initDb(): void {
  fs.mkdirSync(dataDir, { recursive: true });
  db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL COLLATE NOCASE UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'user')),
      llm_config TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS boards (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      data TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_boards_user ON boards(user_id);
  `);

  // Headless only: both env vars must be explicitly set. Never invent defaults.
  trySeedAdminFromEnv();
  console.log(`[fruitstorm-db] ready at ${dbPath}`);
}

/** True when no users exist — UI should show first-admin setup. */
export function needsInitialSetup(): boolean {
  return countUsers() === 0;
}

export function countUsers(): number {
  const row = getDb()
    .prepare('SELECT COUNT(*) AS c FROM users')
    .get() as { c: number };
  return row.c;
}

/**
 * Optional automated bootstrap (Docker/K8s). Only runs when BOTH
 * ADMIN_USERNAME and ADMIN_PASSWORD are set — never hardcodes credentials.
 */
function trySeedAdminFromEnv(): void {
  if (countUsers() > 0) return;

  const username = process.env.ADMIN_USERNAME?.trim();
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password) {
    console.log(
      '[fruitstorm-db] no users yet — complete first-time admin setup in the UI',
    );
    return;
  }

  if (username.length < 2 || password.length < 8) {
    console.warn(
      '[fruitstorm-db] ADMIN_USERNAME/ADMIN_PASSWORD set but invalid ' +
        '(username ≥ 2 chars, password ≥ 8). Skipping seed; use UI setup.',
    );
    return;
  }

  createUser(username, password, 'admin');
  console.log(
    `[fruitstorm-db] headless admin created from env: "${username}"`,
  );
}

// --- Users ---

interface UserRow {
  id: string;
  username: string;
  password_hash: string;
  role: UserRole;
  llm_config: string | null;
  created_at: number;
  updated_at: number;
}

export function rowToUserPublic(row: UserRow): UserPublic {
  return {
    id: row.id,
    username: row.username,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function findUserByUsername(username: string): UserRow | undefined {
  return getDb()
    .prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE')
    .get(username.trim()) as UserRow | undefined;
}

export function findUserById(id: string): UserRow | undefined {
  return getDb()
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(id) as UserRow | undefined;
}

export function listUsers(): UserPublic[] {
  const rows = getDb()
    .prepare(
      'SELECT id, username, role, created_at, updated_at FROM users ORDER BY created_at ASC',
    )
    .all() as Array<{
    id: string;
    username: string;
    role: UserRole;
    created_at: number;
    updated_at: number;
  }>;
  return rows.map((row) => ({
    id: row.id,
    username: row.username,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export function createUser(
  username: string,
  password: string,
  role: UserRole,
): UserPublic {
  const now = Date.now();
  const id = newId('user');
  getDb()
    .prepare(
      `INSERT INTO users (id, username, password_hash, role, llm_config, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      username.trim(),
      hashPassword(password),
      role,
      JSON.stringify(DEFAULT_LLM_CONFIG),
      now,
      now,
    );
  return {
    id,
    username: username.trim(),
    role,
    createdAt: now,
    updatedAt: now,
  };
}

export function updateUser(
  id: string,
  patch: { username?: string; password?: string; role?: UserRole },
): UserPublic | null {
  const existing = findUserById(id);
  if (!existing) return null;

  const username = patch.username?.trim() || existing.username;
  const role = patch.role ?? existing.role;
  const passwordHash = patch.password
    ? hashPassword(patch.password)
    : existing.password_hash;
  const now = Date.now();

  getDb()
    .prepare(
      `UPDATE users SET username = ?, password_hash = ?, role = ?, updated_at = ? WHERE id = ?`,
    )
    .run(username, passwordHash, role, now, id);

  return {
    id,
    username,
    role,
    createdAt: existing.created_at,
    updatedAt: now,
  };
}

export function deleteUser(id: string): boolean {
  const result = getDb().prepare('DELETE FROM users WHERE id = ?').run(id);
  return result.changes > 0;
}

export function countAdmins(): number {
  const row = getDb()
    .prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'admin'`)
    .get() as { c: number };
  return row.c;
}

export function getUserLlmConfig(userId: string): LLMConfig {
  const user = findUserById(userId);
  if (!user?.llm_config) return { ...DEFAULT_LLM_CONFIG };
  try {
    const parsed = JSON.parse(user.llm_config) as Partial<LLMConfig>;
    return {
      baseURL: parsed.baseURL || DEFAULT_LLM_CONFIG.baseURL,
      apiKey: parsed.apiKey ?? '',
      model: parsed.model || DEFAULT_LLM_CONFIG.model,
    };
  } catch {
    return { ...DEFAULT_LLM_CONFIG };
  }
}

export function setUserLlmConfig(userId: string, config: LLMConfig): boolean {
  const payload = JSON.stringify({
    baseURL: config.baseURL,
    apiKey: config.apiKey ?? '',
    model: config.model,
  });
  const result = getDb()
    .prepare(`UPDATE users SET llm_config = ?, updated_at = ? WHERE id = ?`)
    .run(payload, Date.now(), userId);
  return result.changes > 0;
}

// --- Sessions ---

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

export function createSession(userId: string): { id: string; expiresAt: number } {
  const id = newId('sess');
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  getDb()
    .prepare(
      `INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`,
    )
    .run(id, userId, expiresAt, now);
  return { id, expiresAt };
}

export function getSessionUser(
  sessionId: string,
): { user: UserPublic; expiresAt: number } | null {
  const row = getDb()
    .prepare(
      `SELECT s.expires_at, u.id, u.username, u.role, u.created_at, u.updated_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = ?`,
    )
    .get(sessionId) as
    | {
        expires_at: number;
        id: string;
        username: string;
        role: UserRole;
        created_at: number;
        updated_at: number;
      }
    | undefined;

  if (!row) return null;
  if (row.expires_at < Date.now()) {
    deleteSession(sessionId);
    return null;
  }
  return {
    expiresAt: row.expires_at,
    user: {
      id: row.id,
      username: row.username,
      role: row.role,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
  };
}

export function deleteSession(sessionId: string): void {
  getDb().prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
}

export function deleteUserSessions(userId: string): void {
  getDb().prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

// --- Boards ---

interface BoardRow {
  id: string;
  user_id: string;
  title: string;
  data: string;
  created_at: number;
  updated_at: number;
}

function parseBoard(row: BoardRow): Board {
  const data = JSON.parse(row.data) as Board;
  return {
    ...data,
    id: row.id,
    title: row.title,
    createdAt: row.created_at,
  };
}

export function listBoardsForUser(userId: string): Board[] {
  const rows = getDb()
    .prepare(
      `SELECT * FROM boards WHERE user_id = ? ORDER BY updated_at DESC`,
    )
    .all(userId) as BoardRow[];
  return rows.map(parseBoard);
}

export function getBoardForUser(
  userId: string,
  boardId: string,
): Board | null {
  const row = getDb()
    .prepare(`SELECT * FROM boards WHERE id = ? AND user_id = ?`)
    .get(boardId, userId) as BoardRow | undefined;
  return row ? parseBoard(row) : null;
}

export function insertBoard(userId: string, board: Board): Board {
  const now = Date.now();
  const payload: Board = { ...board, createdAt: board.createdAt || now };
  getDb()
    .prepare(
      `INSERT INTO boards (id, user_id, title, data, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      payload.id,
      userId,
      payload.title,
      JSON.stringify(payload),
      payload.createdAt,
      now,
    );
  return payload;
}

export function updateBoardForUser(
  userId: string,
  board: Board,
): Board | null {
  // Re-check existence at write time so a concurrent delete wins
  const existing = getBoardForUser(userId, board.id);
  if (!existing) return null;

  // Stale-write protection: ignore PUTs older than what we already stored
  type BoardWithSaveRevision = Board & { saveRevision?: number };
  const incomingRevision =
    typeof (board as BoardWithSaveRevision).saveRevision === 'number'
      ? (board as BoardWithSaveRevision).saveRevision!
      : 0;
  const storedRevision =
    typeof (existing as BoardWithSaveRevision).saveRevision === 'number'
      ? (existing as BoardWithSaveRevision).saveRevision!
      : 0;
  if (
    incomingRevision > 0 &&
    storedRevision > 0 &&
    incomingRevision < storedRevision
  ) {
    const error = new Error('STALE_REVISION') as Error & { code?: string };
    error.code = 'STALE_REVISION';
    throw error;
  }

  const now = Date.now();
  const payload: Board = { ...board };
  const result = getDb()
    .prepare(
      `UPDATE boards SET title = ?, data = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
    )
    .run(payload.title, JSON.stringify(payload), now, payload.id, userId);
  // If a delete landed between SELECT and UPDATE, treat as missing
  if (!result.changes) return null;
  return payload;
}

export function deleteBoardForUser(userId: string, boardId: string): boolean {
  const result = getDb()
    .prepare(`DELETE FROM boards WHERE id = ? AND user_id = ?`)
    .run(boardId, userId);
  // changes === 0 → already gone (treat as success for idempotent clients)
  return true;
}
