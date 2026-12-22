import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth, requirePasswordChanged } from '../middleware/auth';

export const liquidationsRouter = Router();

const itemSchema = z.object({
  productId: z.string().nullable().optional(),
  productName: z.string().min(1),
  unitPrice: z.number().int().nonnegative(),
  unitCommission: z.number().int().nonnegative(),
  quantity: z.number().int().nonnegative(),
});

const syncLiquidationSchema = z.object({
  clientId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha debe tener formato YYYY-MM-DD'),
  items: z.array(itemSchema),
  coins: z.record(z.string(), z.number().int().nonnegative()).optional().default({}),
  bills: z.record(z.string(), z.number().int().nonnegative()).optional().default({}),
  notes: z.string().max(500).nullable().optional(),
});

function sumRecord(rec: Record<string, number>): number {
  return Object.values(rec).reduce((acc, val) => acc + (Number.isFinite(val) ? val : 0), 0);
}

// GET /api/liquidations?month=YYYY-MM&year=YYYY&date=YYYY-MM-DD&userId=...
liquidationsRouter.get('/', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;
    const month = typeof req.query.month === 'string' ? req.query.month : undefined;
    const year = typeof req.query.year === 'string' ? req.query.year : undefined;
    const requestedUserId = typeof req.query.userId === 'string' ? req.query.userId : undefined;

    const targetUserId =
      req.user!.role === 'ADMIN' ? (requestedUserId || undefined) : req.user!.id;

    const where: any = {};
    if (targetUserId) {
      where.userId = targetUserId;
    }
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      where.date = date;
    } else if (month && /^\d{4}-\d{2}$/.test(month)) {
      where.date = { startsWith: month };
    } else if (year && /^\d{4}$/.test(year)) {
      where.date = { startsWith: year };
    }

    const liquidations = await prisma.liquidation.findMany({
      where,
      include: {
        items: true,
        user: { select: { id: true, name: true, email: true } },
      },
      orderBy: [{ date: 'desc' }, { updatedAt: 'desc' }],
    });

    res.json({ liquidations });
  } catch (err) {
    console.error('Error GET /liquidations:', err);
    res.status(500).json({ error: 'Error al consultar liquidaciones.' });
  }
});

// POST /api/liquidations/sync (Idempotente para soporte offline/online)
liquidationsRouter.post('/sync', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const parsed = syncLiquidationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos de liquidación inválidos' });
      return;
    }

    const user = req.user!;
    const { clientId, date, items, coins, bills, notes } = parsed.data;

    // Validar que la fecha no sea futura (zona horaria Colombia)
    const todayColombia = new Date().toLocaleDateString('en-CA', {
      timeZone: 'America/Bogota',
    });
    if (date > todayColombia) {
      res.status(400).json({ error: 'No puedes registrar liquidaciones con fecha futura.' });
      return;
    }

    const computedItems = items
      .filter((it) => it.quantity > 0)
      .map((it) => ({
        productId: it.productId || null,
        productName: it.productName,
        unitPrice: it.unitPrice,
        unitCommission: it.unitCommission,
        quantity: it.quantity,
        subtotal: it.unitPrice * it.quantity,
        commissionSubtotal: it.unitCommission * it.quantity,
      }));

    const totalAmount = computedItems.reduce((sum, it) => sum + it.subtotal, 0);
    const totalCommission = computedItems.reduce((sum, it) => sum + it.commissionSubtotal, 0);

    // Solo guardar conteo de efectivo si es Admin o tiene el permiso canCountCash
    const allowCashCount = user.role === 'ADMIN' || user.canCountCash;
    const safeCoins = allowCashCount ? coins : {};
    const safeBills = allowCashCount ? bills : {};
    const totalCoins = allowCashCount ? sumRecord(safeCoins) : 0;
    const totalBills = allowCashCount ? sumRecord(safeBills) : 0;
    const totalCash = totalCoins + totalBills;
    const cashDifference = allowCashCount ? totalCash - totalAmount : 0;

    // Buscar por clientId para soportar múltiples ventas en un mismo día y edición idempotente
    const existing = await prisma.liquidation.findUnique({
      where: { clientId },
    });

    if (existing && existing.userId !== user.id && user.role !== 'ADMIN') {
      res.status(403).json({ error: 'No tienes permiso para modificar esta liquidación.' });
      return;
    }

    let saved;
    if (existing) {
      saved = await prisma.$transaction(async (tx) => {
        await tx.liquidationItem.deleteMany({ where: { liquidationId: existing.id } });
        return tx.liquidation.update({
          where: { id: existing.id },
          data: {
            date,
            totalAmount,
            totalCommission,
            coinsJson: safeCoins,
            billsJson: safeBills,
            totalCoins,
            totalBills,
            totalCash,
            cashDifference,
            notes: notes ?? null,
            items: {
              create: computedItems,
            },
          },
          include: { items: true },
        });
      });
    } else {
      saved = await prisma.liquidation.create({
        data: {
          clientId,
          userId: user.id,
          date,
          totalAmount,
          totalCommission,
          coinsJson: safeCoins,
          billsJson: safeBills,
          totalCoins,
          totalBills,
          totalCash,
          cashDifference,
          notes: notes ?? null,
          items: {
            create: computedItems,
          },
        },
        include: { items: true },
      });
    }

    res.json({ liquidation: saved });
  } catch (err) {
    console.error('Error POST /liquidations/sync:', err);
    res.status(500).json({ error: 'Error al guardar la liquidación.' });
  }
});

// DELETE /api/liquidations/:id
liquidationsRouter.delete('/:id', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const existing = await prisma.liquidation.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      res.status(404).json({ error: 'Liquidación no encontrada.' });
      return;
    }
    if (req.user!.role !== 'ADMIN' && existing.userId !== req.user!.id) {
      res.status(403).json({ error: 'No tienes permiso para eliminar esta liquidación.' });
      return;
    }

    await prisma.liquidation.delete({ where: { id: existing.id } });
    res.json({ message: 'Liquidación eliminada.' });
  } catch (err) {
    console.error('Error DELETE /liquidations/:id:', err);
    res.status(500).json({ error: 'Error al eliminar la liquidación.' });
  }
});
