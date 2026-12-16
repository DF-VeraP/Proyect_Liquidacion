import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth, requirePasswordChanged } from '../middleware/auth';

export const goalsRouter = Router();

const upsertGoalSchema = z.object({
  userId: z.string().min(1).optional(),
  year: z.number().int().min(2020).max(2100),
  month: z.number().int().min(1).max(12),
  targetAmount: z.number().int().nonnegative(),
  workingDays: z.number().int().min(1).max(31),
});

// GET /api/goals?year=2026&month=12&userId=...
goalsRouter.get('/', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const now = new Date();
    const year = Number(req.query.year) || now.getFullYear();
    const month = Number(req.query.month) || now.getMonth() + 1;
    const requestedUserId = typeof req.query.userId === 'string' ? req.query.userId : undefined;

    const targetUserId =
      req.user!.role === 'ADMIN' && requestedUserId ? requestedUserId : req.user!.id;

    const goal = await prisma.monthlyGoal.findUnique({
      where: {
        userId_year_month: {
          userId: targetUserId,
          year,
          month,
        },
      },
    });

    const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;
    const liquidations = await prisma.liquidation.findMany({
      where: {
        userId: targetUserId,
        date: { startsWith: monthPrefix },
      },
      select: {
        totalAmount: true,
        totalCommission: true,
      },
    });

    const accumulatedSales = liquidations.reduce((s, l) => s + l.totalAmount, 0);
    const accumulatedCommission = liquidations.reduce((s, l) => s + l.totalCommission, 0);
    const daysWorked = liquidations.length;

    const targetAmount = goal?.targetAmount ?? 0;
    const workingDays = goal?.workingDays ?? 25;
    const remainingDays = Math.max(0, workingDays - daysWorked);
    const remainingAmount = Math.max(0, targetAmount - accumulatedSales);
    const dailyAverageNeeded =
      targetAmount > 0 && remainingDays > 0 ? Math.ceil(remainingAmount / remainingDays) : 0;

    res.json({
      goal: {
        userId: targetUserId,
        year,
        month,
        targetAmount,
        workingDays,
        daysWorked,
        remainingDays,
        accumulatedSales,
        accumulatedCommission,
        remainingAmount,
        dailyAverageNeeded,
      },
    });
  } catch (err) {
    console.error('Error GET /goals:', err);
    res.status(500).json({ error: 'Error al consultar la meta mensual.' });
  }
});

// PUT /api/goals (El propio vendedor ajusta su meta y días hábiles del mes)
goalsRouter.put('/', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const parsed = upsertGoalSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos' });
      return;
    }

    const { year, month, targetAmount, workingDays } = parsed.data;
    const targetUserId =
      req.user!.role === 'ADMIN' && parsed.data.userId ? parsed.data.userId : req.user!.id;

    const goal = await prisma.monthlyGoal.upsert({
      where: {
        userId_year_month: { userId: targetUserId, year, month },
      },
      update: { targetAmount, workingDays },
      create: { userId: targetUserId, year, month, targetAmount, workingDays },
    });

    res.json({ goal });
  } catch (err) {
    console.error('Error PUT /goals:', err);
    res.status(500).json({ error: 'Error al guardar la meta mensual.' });
  }
});
