import { Router } from 'express';
import type { AuthedRequest } from '../auth-middleware';
import { requireAdmin } from '../auth-middleware';
import {
  countAdmins,
  createUser,
  deleteUser,
  deleteUserSessions,
  findUserById,
  findUserByUsername,
  listUsers,
  updateUser,
} from '../db';
import type { UserRole } from '../../src/types';

export const usersRouter = Router();

usersRouter.use(requireAdmin);

usersRouter.get('/', (_req, res) => {
  res.json({ users: listUsers() });
});

usersRouter.post('/', (req, res) => {
  const username = String(req.body?.username ?? '').trim();
  const password = String(req.body?.password ?? '');
  const role = (req.body?.role === 'admin' ? 'admin' : 'user') as UserRole;

  if (!username || username.length < 2) {
    res.status(400).json({ error: 'Username must be at least 2 characters' });
    return;
  }
  if (!password || password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters' });
    return;
  }
  if (findUserByUsername(username)) {
    res.status(409).json({ error: 'Username already taken' });
    return;
  }

  try {
    const user = createUser(username, password, role);
    res.status(201).json({ user });
  } catch (e: unknown) {
    res.status(400).json({
      error: e instanceof Error ? e.message : 'Could not create user',
    });
  }
});

usersRouter.patch('/:id', (req: AuthedRequest, res) => {
  const id = req.params.id;
  const existing = findUserById(id);
  if (!existing) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const patch: { username?: string; password?: string; role?: UserRole } = {};
  if (typeof req.body?.username === 'string' && req.body.username.trim()) {
    const name = req.body.username.trim();
    const clash = findUserByUsername(name);
    if (clash && clash.id !== id) {
      res.status(409).json({ error: 'Username already taken' });
      return;
    }
    patch.username = name;
  }
  if (typeof req.body?.password === 'string' && req.body.password.length > 0) {
    if (req.body.password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters' });
      return;
    }
    patch.password = req.body.password;
  }
  if (req.body?.role === 'admin' || req.body?.role === 'user') {
    if (existing.role === 'admin' && req.body.role === 'user' && countAdmins() <= 1) {
      res.status(400).json({ error: 'Cannot demote the last admin' });
      return;
    }
    patch.role = req.body.role;
  }

  const user = updateUser(id, patch);
  if (patch.password) deleteUserSessions(id);
  res.json({ user });
});

usersRouter.delete('/:id', (req: AuthedRequest, res) => {
  const id = req.params.id;
  if (id === req.user?.id) {
    res.status(400).json({ error: 'You cannot delete your own account' });
    return;
  }
  const existing = findUserById(id);
  if (!existing) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  if (existing.role === 'admin' && countAdmins() <= 1) {
    res.status(400).json({ error: 'Cannot delete the last admin' });
    return;
  }
  deleteUser(id);
  res.json({ ok: true });
});
