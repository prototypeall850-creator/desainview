import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE_NAME = 'dv_session';
const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sha256(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

/** Constant-time equality check over SHA-256 digests so secret length is not leaked. */
export function verifyAccessKey(supplied: string | undefined, expected: string): boolean {
  if (!expected) return true;
  if (!supplied) return false;
  return timingSafeEqual(sha256(supplied), sha256(expected));
}

function computeSessionSignature(exp: number, secret: string): string {
  return createHmac('sha256', secret).update(`dv:v1:${exp}`).digest('base64url');
}

export function createSessionCookieValue(secret: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS;
  const sig = computeSessionSignature(exp, secret);
  return `${exp}.${sig}`;
}

export function parseCookieHeader(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return undefined;
}

export function verifySessionCookie(cookieHeader: string | undefined, secret: string): boolean {
  if (!secret) return true;
  const token = parseCookieHeader(cookieHeader, SESSION_COOKIE_NAME);
  if (!token) return false;
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const exp = Number(token.slice(0, dot));
  const sig = token.slice(dot + 1);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expectedSig = computeSessionSignature(exp, secret);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function isRequestAuthorized(
  headerKey: string | undefined,
  cookieHeader: string | undefined,
  secret: string
): boolean {
  if (!secret) return true;
  if (verifyAccessKey(headerKey, secret)) return true;
  return verifySessionCookie(cookieHeader, secret);
}

export function buildSessionSetCookieHeader(secret: string, isHttps: boolean): string {
  const val = encodeURIComponent(createSessionCookieValue(secret));
  const parts = [
    `${SESSION_COOKIE_NAME}=${val}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearSessionCookieHeader(): string {
  return `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}

// Simple in-memory rate limiter for unlock attempts
const unlockAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_UNLOCK_ATTEMPTS = 12;
const UNLOCK_WINDOW_MS = 15 * 60 * 1000;

export function checkUnlockRateLimit(ip: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const entry = unlockAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    unlockAttempts.set(ip, { count: 1, resetAt: now + UNLOCK_WINDOW_MS });
    return { allowed: true };
  }
  if (entry.count >= MAX_UNLOCK_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  entry.count += 1;
  return { allowed: true };
}

export function resetUnlockRateLimit(ip: string) {
  unlockAttempts.delete(ip);
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}
