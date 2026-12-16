import { Request } from 'express';
import { prisma } from './prisma';

export const MAX_LOGIN_ATTEMPTS = 5;
export const IP_BLOCK_MINUTES = 10;

export function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim().length > 0) {
    return xff.split(',')[0].trim();
  }
  if (Array.isArray(xff) && xff.length > 0) {
    return xff[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export async function checkIpBlocked(ip: string): Promise<{ blocked: boolean; remainingSeconds: number }> {
  const record = await prisma.ipBlock.findUnique({ where: { ip } });
  if (!record || !record.blockedUntil) {
    return { blocked: false, remainingSeconds: 0 };
  }

  const now = new Date();
  if (record.blockedUntil > now) {
    const remainingSeconds = Math.ceil((record.blockedUntil.getTime() - now.getTime()) / 1000);
    return { blocked: true, remainingSeconds };
  }

  // El bloqueo expiró: limpiar estado
  await prisma.ipBlock.update({
    where: { ip },
    data: { failedAttempts: 0, blockedUntil: null },
  });
  return { blocked: false, remainingSeconds: 0 };
}

export async function recordFailedAttempt(ip: string): Promise<{
  blockedNow: boolean;
  attemptsLeft: number;
  blockedUntil: Date | null;
}> {
  const now = new Date();
  const existing = await prisma.ipBlock.findUnique({ where: { ip } });

  const nextAttempts = (existing?.failedAttempts || 0) + 1;
  const shouldBlock = nextAttempts >= MAX_LOGIN_ATTEMPTS;
  const blockedUntil = shouldBlock ? new Date(now.getTime() + IP_BLOCK_MINUTES * 60 * 1000) : null;

  await prisma.ipBlock.upsert({
    where: { ip },
    update: {
      failedAttempts: nextAttempts,
      blockedUntil,
      lastAttemptAt: now,
    },
    create: {
      ip,
      failedAttempts: nextAttempts,
      blockedUntil,
      lastAttemptAt: now,
    },
  });

  return {
    blockedNow: shouldBlock,
    attemptsLeft: Math.max(0, MAX_LOGIN_ATTEMPTS - nextAttempts),
    blockedUntil,
  };
}

export async function clearFailedAttempts(ip: string): Promise<void> {
  await prisma.ipBlock.deleteMany({ where: { ip } });
}
