import type { NextFunction, Request, Response } from 'express';
import type { UserPublic } from '../src/types';
import { getSessionUser } from './db';

const COOKIE_NAME = 'fruitstorm_session';

export function getSessionCookieName(): string {
  return COOKIE_NAME;
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    let value = part.slice(idx + 1).trim();
    try {
      value = decodeURIComponent(value);
    } catch {
      // Ignore malformed percent-encoding and keep the raw value.
    }
    if (key) out[key] = value;
  }
  return out;
}

/**
 * Secure cookies only work over HTTPS. Docker on a LAN IP (http://192.168.x.x)
 * must NOT set Secure — the browser will drop the session and every authed
 * route returns 401 (login appears to work from the JSON body alone).
 *
 * Set COOKIE_SECURE=true when serving behind real HTTPS (or a TLS terminator).
 */
function shouldUseSecureCookies(): boolean {
  const explicitValue = (process.env.COOKIE_SECURE ?? '').trim().toLowerCase();
  return explicitValue === 'true' || explicitValue === '1' || explicitValue === 'yes';
}

export function setSessionCookie(
  res: Response,
  sessionId: string,
  expiresAt: number,
): void {
  const maxAge = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(sessionId)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (shouldUseSecureCookies()) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response): void {
  const parts = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (shouldUseSecureCookies()) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

export interface AuthedRequest extends Request {
  user?: UserPublic;
  sessionId?: string;
}

export function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): void {
  const cookies = parseCookies(req.headers.cookie);
  const sessionId = cookies[COOKIE_NAME];
  if (!sessionId) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }
  const session = getSessionUser(sessionId);
  if (!session) {
    clearSessionCookie(res);
    res.status(401).json({ error: 'Session expired' });
    return;
  }
  req.user = session.user;
  req.sessionId = sessionId;
  next();
}

export function requireAdmin(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): void {
  requireAuth(req, res, () => {
    if (req.user?.role !== 'admin') {
      res.status(403).json({ error: 'Admin access required' });
      return;
    }
    next();
  });
}
