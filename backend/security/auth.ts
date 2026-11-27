import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { dbExecute, dbQueryOne, isDbTrue } from '../db/database.ts';

const ACCESS_SECRET = process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 16
  ? process.env.JWT_SECRET
  : randomBytes(32).toString('hex');

const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET && process.env.JWT_REFRESH_SECRET.length >= 16
  ? process.env.JWT_REFRESH_SECRET
  : randomBytes(32).toString('hex');

export type UserRole = 'shipper' | 'driver' | 'admin';

export interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
  fullName: string;
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  authUser?: JwtPayload;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return timingSafeEqual(keyBuf, derivedBuf);
}

export function hashToken(token: string): string {
  return createHmac('sha256', REFRESH_SECRET).update(token).digest('hex');
}

export function signJwt(
  payload: Omit<JwtPayload, 'iat' | 'exp'>,
  expiresInSeconds = 900,
  useRefreshSecret = false
): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: JwtPayload = {
    ...payload,
    iat: now,
    exp: now + expiresInSeconds,
  };
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(JSON.stringify(fullPayload));
  const secret = useRefreshSecret ? REFRESH_SECRET : ACCESS_SECRET;
  const sig = base64UrlEncode(
    createHmac('sha256', secret).update(`${header}.${body}`).digest()
  );
  return `${header}.${body}.${sig}`;
}

export function verifyJwt(token: string, useRefreshSecret = false): JwtPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const secret = useRefreshSecret ? REFRESH_SECRET : ACCESS_SECRET;
    const expectedSig = base64UrlEncode(
      createHmac('sha256', secret).update(`${header}.${body}`).digest()
    );
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const decoded = JSON.parse(base64UrlDecode(body).toString('utf8')) as JwtPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!decoded.sub || !decoded.role || decoded.exp < now) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Provide Bearer JWT.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyJwt(token, false);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired access token.' });
    return;
  }

  try {
    const userRow = await dbQueryOne<{ id: string; role: UserRole; is_active: unknown }>(
      'SELECT id, role, is_active FROM users WHERE id = ?',
      [payload.sub]
    );

    if (!userRow || !isDbTrue(userRow.is_active)) {
      res.status(403).json({ error: 'Account is suspended or does not exist.' });
      return;
    }

    req.authUser = {
      ...payload,
      role: userRow.role,
    };
    next();
  } catch (err) {
    console.error('Auth verification DB error:', err);
    res.status(500).json({ error: 'Authentication check failed.' });
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(req.authUser.role)) {
      res.status(403).json({ error: `Forbidden: requires role ${roles.join(' or ')}.` });
      return;
    }
    next();
  };
}

export async function writeAuditLog(params: {
  actorUserId: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
}): Promise<void> {
  try {
    await dbExecute(
      `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, entity_type, entity_id, details_json, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        cryptoRandomUuid(),
        params.actorUserId,
        params.actorRole,
        params.action,
        params.entityType,
        params.entityId ?? '',
        JSON.stringify(params.details ?? {}),
        params.ipAddress ?? '',
      ]
    );
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

function cryptoRandomUuid(): string {
  return randomBytes(16).toString('hex').replace(
    /^(.{8})(.{4})(.{4})(.{4})(.{12})$/,
    '$1-$2-$3-$4-$5'
  );
}
