import { Router } from 'express';
import {
  clearSessionCookie,
  requireAuth,
  setSessionCookie,
  type AuthedRequest,
} from '../auth-middleware';
import {
  createSession,
  createUser,
  deleteSession,
  findUserByUsername,
  getUserLlmConfig,
  needsInitialSetup,
  setUserLlmConfig,
} from '../db';
import { verifyPassword } from '../crypto';
import type { LLMConfig } from '../../src/types';
import { DEFAULT_LLM_CONFIG } from '../../src/types';

export const authRouter = Router();

const MIN_PASSWORD_LEN = 8;
const MIN_USERNAME_LEN = 2;

function publicUser(user: {
  id: string;
  username: string;
  role: string;
  createdAt?: number;
  created_at?: number;
  updatedAt?: number;
  updated_at?: number;
}) {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    createdAt: user.createdAt ?? user.created_at ?? Date.now(),
    updatedAt: user.updatedAt ?? user.updated_at ?? Date.now(),
  };
}

/** Open WebUI-style: empty install → UI must create the first admin. */
authRouter.get('/setup-status', (_req, res) => {
  res.json({ needsSetup: needsInitialSetup() });
});

/**
 * Create the first admin account. Only allowed when the user table is empty.
 * Password is chosen by the operator — never a shipped default.
 */
authRouter.post('/setup', (req, res) => {
  if (!needsInitialSetup()) {
    res.status(403).json({
      error: 'Setup already completed. Sign in or ask an admin for an account.',
    });
    return;
  }

  const username = String(req.body?.username ?? '').trim();
  const password = String(req.body?.password ?? '');
  const confirm = String(req.body?.confirmPassword ?? req.body?.confirm ?? '');

  if (username.length < MIN_USERNAME_LEN) {
    res.status(400).json({
      error: `Username must be at least ${MIN_USERNAME_LEN} characters`,
    });
    return;
  }
  if (password.length < MIN_PASSWORD_LEN) {
    res.status(400).json({
      error: `Password must be at least ${MIN_PASSWORD_LEN} characters`,
    });
    return;
  }
  if (password !== confirm) {
    res.status(400).json({ error: 'Passwords do not match' });
    return;
  }

  try {
    const user = createUser(username, password, 'admin');
    const session = createSession(user.id);
    setSessionCookie(res, session.id, session.expiresAt);
    res.status(201).json({ user: publicUser(user) });
  } catch (e: unknown) {
    res.status(400).json({
      error: e instanceof Error ? e.message : 'Could not complete setup',
    });
  }
});

authRouter.post('/login', (req, res) => {
  if (needsInitialSetup()) {
    res.status(403).json({
      error: 'Initial setup required. Create the first admin account.',
      needsSetup: true,
    });
    return;
  }

  const username = String(req.body?.username ?? '').trim();
  const password = String(req.body?.password ?? '');

  if (!username || !password) {
    res.status(400).json({ error: 'Username and password are required' });
    return;
  }

  const user = findUserByUsername(username);
  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid username or password' });
    return;
  }

  const session = createSession(user.id);
  setSessionCookie(res, session.id, session.expiresAt);

  res.json({
    user: publicUser({
      id: user.id,
      username: user.username,
      role: user.role,
      created_at: user.created_at,
      updated_at: user.updated_at,
    }),
  });
});

authRouter.post('/logout', (req, res) => {
  // Cookie cleared either way; delete session when present
  const cookieHeader = req.headers.cookie;
  const match = cookieHeader
    ?.split(';')
    .map((phase) => p.trim())
    .find((phase) => p.startsWith('fruitstorm_session='));
  if (match) {
    const sessionId = decodeURIComponent(match.split('=').slice(1).join('='));
    if (sessionId) deleteSession(sessionId);
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user });
});

authRouter.get('/llm-config', requireAuth, (req: AuthedRequest, res) => {
  res.json({ config: getUserLlmConfig(req.user!.id) });
});

authRouter.put('/llm-config', requireAuth, (req: AuthedRequest, res) => {
  const body = req.body ?? {};
  const config: LLMConfig = {
    baseURL: String(body.baseURL ?? DEFAULT_LLM_CONFIG.baseURL).trim(),
    apiKey: String(body.apiKey ?? ''),
    model: String(body.model ?? DEFAULT_LLM_CONFIG.model).trim(),
  };
  if (!config.baseURL || !config.model) {
    res.status(400).json({ error: 'Base URL and model are required' });
    return;
  }
  const ok = setUserLlmConfig(req.user!.id, config);
  if (!ok) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  // Return what is actually stored
  res.json({ config: getUserLlmConfig(req.user!.id) });
});
