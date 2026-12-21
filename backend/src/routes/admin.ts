import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { generateFourDigitCode, sendTempCodeEmail } from '../lib/mailer';
import { requireAdmin, requireAuth, requirePasswordChanged } from '../middleware/auth';

export const adminRouter = Router();

adminRouter.use(requireAuth, requirePasswordChanged, requireAdmin);

const createVendorSchema = z.object({
  name: z.string().min(2, 'Nombre muy corto').max(100),
  email: z.string().email('Correo inválido'),
  canCountCash: z.boolean().optional().default(false),
});

const updateVendorSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  email: z.string().email('Correo inválido').optional(),
  active: z.boolean().optional(),
  canCountCash: z.boolean().optional(),
});

// GET /api/admin/users
adminRouter.get('/users', async (_req, res) => {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        canCountCash: true,
        mustChangePassword: true,
        createdAt: true,
      },
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
    });
    res.json({ users });
  } catch (err) {
    console.error('Error GET /admin/users:', err);
    res.status(500).json({ error: 'Error al listar usuarios.' });
  }
});

// POST /api/admin/users (Crear vendedor y enviar código temporal de 4 dígitos válido 24h)
adminRouter.post('/users', async (req, res) => {
  try {
    const parsed = createVendorSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const name = parsed.data.name.trim();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      res.status(409).json({ error: 'Ya existe un usuario registrado con ese correo.' });
      return;
    }

    const code = generateFourDigitCode();
    const tempCodeHash = await bcrypt.hash(code, 10);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 horas para bienvenida

    const user = await prisma.user.create({
      data: {
        name,
        email,
        role: 'VENDOR',
        active: true,
        canCountCash: parsed.data.canCountCash,
        mustChangePassword: true,
        tempCodeHash,
        tempCodeExpiresAt: expiresAt,
        tempCodePurpose: 'WELCOME',
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        canCountCash: true,
        mustChangePassword: true,
        createdAt: true,
      },
    });

    await sendTempCodeEmail({
      to: user.email,
      name: user.name,
      code,
      purpose: 'WELCOME',
    });

    res.status(201).json({
      user,
      message: 'Vendedor creado y código temporal de bienvenida enviado por correo (válido 24h).',
    });
  } catch (err) {
    console.error('Error POST /admin/users:', err);
    res.status(500).json({ error: 'Error al crear el vendedor.' });
  }
});

// PATCH /api/admin/users/:id
adminRouter.patch('/users/:id', async (req, res) => {
  try {
    const parsed = updateVendorSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos' });
      return;
    }

    const user = await prisma.user.update({
      where: { id: req.params.id },
      data: parsed.data,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        canCountCash: true,
        mustChangePassword: true,
      },
    });
    res.json({ user });
  } catch (err: any) {
    if (err?.code === 'P2025') {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }
    console.error('Error PATCH /admin/users/:id:', err);
    res.status(500).json({ error: 'Error al actualizar usuario.' });
  }
});

// POST /api/admin/users/:id/resend-code
adminRouter.post('/users/:id/resend-code', async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!user) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }

    const code = generateFourDigitCode();
    const tempCodeHash = await bcrypt.hash(code, 10);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        tempCodeHash,
        tempCodeExpiresAt: expiresAt,
        tempCodePurpose: 'WELCOME',
        mustChangePassword: true,
      },
    });

    await sendTempCodeEmail({
      to: user.email,
      name: user.name,
      code,
      purpose: 'WELCOME',
    });

    res.json({ message: 'Código temporal reenviado correctamente (válido 24h).' });
  } catch (err) {
    console.error('Error POST /admin/users/:id/resend-code:', err);
    res.status(500).json({ error: 'Error al reenviar código temporal.' });
  }
});

// GET /api/admin/ip-blocks
adminRouter.get('/ip-blocks', async (_req, res) => {
  try {
    const now = new Date();
    const blocks = await prisma.ipBlock.findMany({
      where: {
        blockedUntil: { gt: now },
      },
      orderBy: { blockedUntil: 'desc' },
    });

    res.json({
      blocks: blocks.map((b) => ({
        id: b.id,
        ip: b.ip,
        failedAttempts: b.failedAttempts,
        blockedUntil: b.blockedUntil,
        remainingSeconds: b.blockedUntil
          ? Math.max(0, Math.ceil((b.blockedUntil.getTime() - now.getTime()) / 1000))
          : 0,
      })),
    });
  } catch (err) {
    console.error('Error GET /admin/ip-blocks:', err);
    res.status(500).json({ error: 'Error al listar IPs bloqueadas.' });
  }
});

// DELETE /api/admin/ip-blocks/:id
adminRouter.delete('/ip-blocks/:id', async (req, res) => {
  try {
    await prisma.ipBlock.delete({ where: { id: req.params.id } });
    res.json({ message: 'IP desbloqueada correctamente.' });
  } catch (err: any) {
    if (err?.code === 'P2025') {
      res.status(404).json({ error: 'Registro de bloqueo no encontrado.' });
      return;
    }
    console.error('Error DELETE /admin/ip-blocks/:id:', err);
    res.status(500).json({ error: 'Error al desbloquear la IP.' });
  }
});
