import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient, Role } from '@prisma/client';

const prisma = new PrismaClient();

// Catálogo inicial basado en la pestaña de Diciembre de Ventas.xlsx
const INITIAL_PRODUCTS = [
  { name: 'Yogurt', price: 12550, commission: 1950, sortOrder: 1 },
  { name: 'Jugo', price: 6520, commission: 1480, sortOrder: 2 },
  { name: 'Tajadox250', price: 6950, commission: 550, sortOrder: 3 },
  { name: 'Enterox250', price: 6800, commission: 600, sortOrder: 4 },
  { name: 'Q_Campesino', price: 11350, commission: 1150, sortOrder: 5 },
  { name: 'Q_Tajadox500', price: 13100, commission: 850, sortOrder: 6 },
  { name: 'Q_Enterox500', price: 12150, commission: 950, sortOrder: 7 },
  { name: 'Q_Bufala', price: 16950, commission: 1550, sortOrder: 8 },
  { name: 'GarrafaX1000', price: 8450, commission: 2050, sortOrder: 9 },
  { name: 'M_Bandeja', price: 13200, commission: 1800, sortOrder: 10 },
  { name: 'Q_YapVaca', price: 16450, commission: 1050, sortOrder: 11 },
  { name: 'Kumis_3L', price: 18700, commission: 3300, sortOrder: 12 },
];

async function main() {
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@liquidacion.local').toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || 'Admin1234!';
  const adminName = process.env.ADMIN_NAME || 'Administrador';

  const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(adminPassword, 10);
    await prisma.user.create({
      data: {
        name: adminName,
        email: adminEmail,
        passwordHash,
        role: Role.ADMIN,
        active: true,
        canCountCash: true,
        mustChangePassword: false,
      },
    });
    console.log(`Admin creado: ${adminEmail}`);
  } else {
    console.log(`Admin ya existe: ${adminEmail}`);
  }

  for (const prod of INITIAL_PRODUCTS) {
    await prisma.product.upsert({
      where: { name: prod.name },
      update: {},
      create: {
        name: prod.name,
        price: prod.price,
        commission: prod.commission,
        sortOrder: prod.sortOrder,
        active: true,
      },
    });
  }
  console.log(`Catálogo inicial verificado (${INITIAL_PRODUCTS.length} productos).`);
}

main()
  .catch((e) => {
    console.error('Error en seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
