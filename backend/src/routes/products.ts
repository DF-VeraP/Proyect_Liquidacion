import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAdmin, requireAuth, requirePasswordChanged } from '../middleware/auth';

export const productsRouter = Router();

const productSchema = z.object({
  name: z.string().min(1, 'El nombre es obligatorio').max(80),
  price: z.number().int().nonnegative('El precio debe ser mayor o igual a 0'),
  commission: z.number().int().nonnegative('La comisión debe ser mayor o igual a 0'),
  active: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

// GET /api/products
productsRouter.get('/', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const includeAll = req.query.all === 'true' && req.user?.role === 'ADMIN';
    const products = await prisma.product.findMany({
      where: includeAll ? undefined : { active: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    res.json({ products });
  } catch (err) {
    console.error('Error GET /products:', err);
    res.status(500).json({ error: 'Error al cargar los productos.' });
  }
});

// POST /api/products (Admin)
productsRouter.post('/', requireAuth, requirePasswordChanged, requireAdmin, async (req, res) => {
  try {
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos' });
      return;
    }

    const { name, price, commission, active = true, sortOrder } = parsed.data;
    const count = await prisma.product.count();

    const product = await prisma.product.create({
      data: {
        name: name.trim(),
        price,
        commission,
        active,
        sortOrder: sortOrder ?? count + 1,
      },
    });
    res.status(201).json({ product });
  } catch (err: any) {
    if (err?.code === 'P2002') {
      res.status(409).json({ error: 'Ya existe un producto con ese nombre.' });
      return;
    }
    console.error('Error POST /products:', err);
    res.status(500).json({ error: 'Error al crear el producto.' });
  }
});

// PUT /api/products/:id (Admin)
productsRouter.put('/:id', requireAuth, requirePasswordChanged, requireAdmin, async (req, res) => {
  try {
    const parsed = productSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datos inválidos' });
      return;
    }

    const product = await prisma.product.update({
      where: { id: req.params.id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name.trim() } : {}),
        ...(parsed.data.price !== undefined ? { price: parsed.data.price } : {}),
        ...(parsed.data.commission !== undefined ? { commission: parsed.data.commission } : {}),
        ...(parsed.data.active !== undefined ? { active: parsed.data.active } : {}),
        ...(parsed.data.sortOrder !== undefined ? { sortOrder: parsed.data.sortOrder } : {}),
      },
    });
    res.json({ product });
  } catch (err: any) {
    if (err?.code === 'P2025') {
      res.status(404).json({ error: 'Producto no encontrado.' });
      return;
    }
    if (err?.code === 'P2002') {
      res.status(409).json({ error: 'Ya existe otro producto con ese nombre.' });
      return;
    }
    console.error('Error PUT /products/:id:', err);
    res.status(500).json({ error: 'Error al actualizar el producto.' });
  }
});
