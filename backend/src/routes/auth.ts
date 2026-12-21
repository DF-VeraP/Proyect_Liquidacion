import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { checkIpBlocked, clearFailedAttempts, getClientIp, recordFailedAttempt } from '../lib/ipBlock';
import { generateFourDigitCode, sendTempCodeEmail } from '../lib/mailer';
import { requireAuth, signToken } from '../middleware/auth';

export const authRouter = Router();

// Rate limiter en memoria para /forgot-password (evita spam SMTP: máx 3 solicitudes cada 5 min por IP)
const forgotRateMap = new Map<string, { count: number; resetAt: number }>();
const FORGOT_MAX_REQUESTS = 3;
const FORGOT_WINDOW_MS = 5 * 60 * 1000;

function checkForgotRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = forgotRateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    forgotRateMap.set(ip, { count: 1, resetAt: now + FORGOT_WINDOW_MS });
    return true;
  }
  if (entry.count >= FORGOT_MAX_REQUESTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

const loginSchema = z.object({
  email: z.string().email('Correo inválido'),
  password: z.string().min(1, 'Ingresa tu contraseña o código temporal'),
});

const forgotSchema = z.object({
  email: z.string().email('Correo inválido'),
});

const changePasswordSchema = z.object({
  newPassword: z.string().min(6, 'La nueva contraseña debe tener al menos 6 caracteres'),
});

// POST /api/auth/login
authRouter.post('/login', async (req, res) => {
  const ip = getClientIp(req);

  try {
    const blockStatus = await checkIpBlocked(ip);
    if (blockStatus.blocked) {
      const mins = Math.ceil(blockStatus.remainingSeconds / 60);
      res.status(429).json({
        error: `Tu IP está bloqueada temporalmente por exceder los intentos permitidos. Intenta de nuevo en ${mins} minuto(s) o solicita desbloqueo al administrador.`,
        blocked: true,
        remainingSeconds: blockStatus.remainingSeconds,
      });
      return;
    }

    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const credential = parsed.data.password.trim();

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.active) {
      const fail = await recordFailedAttempt(ip);
      if (fail.blockedNow) {
        res.status(429).json({
          error: 'Has alcanzado el límite de 5 intentos fallidos. Tu IP ha sido bloqueada por 10 minutos.',
          blocked: true,
        });
        return;
      }
      res.status(401).json({
        error: `Credenciales inválidas. Te quedan ${fail.attemptsLeft} intento(s).`,
      });
      return;
    }

    let authenticated = false;
    let loggedInWithTempCode = false;

    // 1. Verificar si coincide con código temporal activo (no expirado)
    if (user.tempCodeHash && user.tempCodeExpiresAt) {
      const now = new Date();
      if (user.tempCodeExpiresAt > now) {
        const matchesTemp = await bcrypt.compare(credential, user.tempCodeHash);
        if (matchesTemp) {
          authenticated = true;
          loggedInWithTempCode = true;
        }
      } else {
        // Si intentó usar un código expirado, avisar claramente
        const matchesExpired = await bcrypt.compare(credential, user.tempCodeHash);
        if (matchesExpired) {
          const fail = await recordFailedAttempt(ip);
          res.status(401).json({
            error: fail.blockedNow
              ? 'Código expirado y límite de intentos alcanzado. Tu IP fue bloqueada por 10 minutos.'
              : `El código temporal ha expirado. Solicita uno nuevo. Te quedan ${fail.attemptsLeft} intento(s).`,
          });
          return;
        }
      }
    }

    // 2. Si no entró con código temporal, verificar contraseña normal
    if (!authenticated && user.passwordHash) {
      const matchesPassword = await bcrypt.compare(credential, user.passwordHash);
      if (matchesPassword) {
        authenticated = true;
      }
    }

    if (!authenticated) {
      const fail = await recordFailedAttempt(ip);
      if (fail.blockedNow) {
        res.status(429).json({
          error: 'Has alcanzado el límite de 5 intentos fallidos. Tu IP ha sido bloqueada por 10 minutos.',
          blocked: true,
        });
        return;
      }
      res.status(401).json({
        error: `Credenciales inválidas. Te quedan ${fail.attemptsLeft} intento(s).`,
      });
      return;
    }

    // Login exitoso: limpiar intentos fallidos de esta IP
    await clearFailedAttempts(ip);

    let mustChangePassword = user.mustChangePassword;
    if (loggedInWithTempCode) {
      // Invalidar el código temporal inmediatamente tras su primer uso (OTP de un solo uso)
      mustChangePassword = true;
      await prisma.user.update({
        where: { id: user.id },
        data: {
          mustChangePassword: true,
          tempCodeHash: null,
          tempCodeExpiresAt: null,
          tempCodePurpose: null,
        },
      });
    }

    const token = signToken(user.id);
    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        canCountCash: user.canCountCash,
        mustChangePassword,
      },
    });
  } catch (err) {
    console.error('Error en /login:', err);
    res.status(500).json({ error: 'Error interno al iniciar sesión.' });
  }
});

// POST /api/auth/forgot-password
authRouter.post('/forgot-password', async (req, res) => {
  const ip = getClientIp(req);

  try {
    const blockStatus = await checkIpBlocked(ip);
    if (blockStatus.blocked) {
      res.status(429).json({
        error: 'Tu IP está bloqueada temporalmente. Contacta al administrador.',
        blocked: true,
      });
      return;
    }

    if (!checkForgotRateLimit(ip)) {
      res.status(429).json({
        error: 'Has solicitado demasiados códigos. Espera 5 minutos antes de intentar de nuevo.',
      });
      return;
    }

    const parsed = forgotSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Correo inválido' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user || !user.active) {
      res.status(404).json({ error: 'No existe una cuenta activa con ese correo electrónico.' });
      return;
    }

    const code = generateFourDigitCode();
    const tempCodeHash = await bcrypt.hash(code, 10);
    // Expiración estricta menor a 1 minuto: 55 segundos
    const expiresAt = new Date(Date.now() + 55 * 1000);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        tempCodeHash,
        tempCodeExpiresAt: expiresAt,
        tempCodePurpose: 'RESET',
        mustChangePassword: true,
      },
    });

    await sendTempCodeEmail({
      to: user.email,
      name: user.name,
      code,
      purpose: 'RESET',
    });

    res.json({
      message: 'Se ha enviado un código temporal de 4 dígitos a tu correo. Expira en 55 segundos.',
      expiresInSeconds: 55,
    });
  } catch (err) {
    console.error('Error en /forgot-password:', err);
    res.status(500).json({ error: 'No se pudo enviar el correo de recuperación.' });
  }
});

// POST /api/auth/change-password
authRouter.post('/change-password', requireAuth, async (req, res) => {
  try {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Contraseña inválida' });
      return;
    }

    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    const updated = await prisma.user.update({
      where: { id: req.user!.id },
      data: {
        passwordHash,
        mustChangePassword: false,
        tempCodeHash: null,
        tempCodeExpiresAt: null,
        tempCodePurpose: null,
      },
    });

    res.json({
      message: 'Contraseña actualizada correctamente.',
      user: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        role: updated.role,
        canCountCash: updated.canCountCash,
        mustChangePassword: updated.mustChangePassword,
      },
    });
  } catch (err) {
    console.error('Error en /change-password:', err);
    res.status(500).json({ error: 'Error al cambiar la contraseña.' });
  }
});

// GET /api/auth/me
authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

const updateProfileSchema = z.object({
  name: z.string().min(2, 'El nombre debe tener al menos 2 caracteres').max(100).optional(),
  email: z.string().email('Correo inválido').optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().min(6, 'La nueva contraseña debe tener al menos 6 caracteres').optional(),
});

// PATCH /api/auth/profile (Admin y Vendedor editan sus propios datos personales)
authRouter.patch('/profile', requireAuth, async (req, res) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos' });
      return;
    }

    const userId = req.user!.id;
    const currentUser = await prisma.user.findUnique({ where: { id: userId } });
    if (!currentUser) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }

    const dataToUpdate: any = {};

    if (parsed.data.name !== undefined) {
      dataToUpdate.name = parsed.data.name.trim();
    }

    if (parsed.data.email !== undefined) {
      const normalizedEmail = parsed.data.email.trim().toLowerCase();
      if (normalizedEmail !== currentUser.email) {
        const exists = await prisma.user.findUnique({ where: { email: normalizedEmail } });
        if (exists) {
          res.status(409).json({ error: 'Ese correo ya está en uso por otra cuenta.' });
          return;
        }
        dataToUpdate.email = normalizedEmail;
      }
    }

    if (parsed.data.newPassword) {
      if (!parsed.data.currentPassword) {
        res.status(400).json({ error: 'Debes ingresar tu contraseña actual para cambiarla.' });
        return;
      }
      if (!currentUser.passwordHash) {
        res.status(400).json({ error: 'No tienes una contraseña configurada aún.' });
        return;
      }
      const validCurrent = await bcrypt.compare(parsed.data.currentPassword, currentUser.passwordHash);
      if (!validCurrent) {
        res.status(401).json({ error: 'La contraseña actual es incorrecta.' });
        return;
      }
      dataToUpdate.passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: dataToUpdate,
    });

    res.json({
      message: 'Datos personales actualizados correctamente.',
      user: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        role: updated.role,
        canCountCash: updated.canCountCash,
        mustChangePassword: updated.mustChangePassword,
      },
    });
  } catch (err) {
    console.error('Error PATCH /auth/profile:', err);
    res.status(500).json({ error: 'No se pudieron actualizar los datos personales.' });
  }
});
