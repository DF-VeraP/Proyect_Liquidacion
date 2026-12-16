export type Role = 'ADMIN' | 'VENDOR';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  active?: boolean;
  canCountCash: boolean;
  mustChangePassword: boolean;
  createdAt?: string;
}

export interface Product {
  id: string;
  name: string;
  price: number;
  commission: number;
  active: boolean;
  sortOrder: number;
}

export interface LiquidationItemInput {
  productId?: string | null;
  productName: string;
  unitPrice: number;
  unitCommission: number;
  quantity: number;
  subtotal?: number;
  commissionSubtotal?: number;
}

export interface LiquidationRecord {
  id?: string;
  clientId: string;
  userId?: string;
  user?: { id: string; name: string; email: string };
  date: string; // YYYY-MM-DD
  items: LiquidationItemInput[];
  coins: Record<string, number>;
  bills: Record<string, number>;
  totalAmount: number;
  totalCommission: number;
  totalCoins: number;
  totalBills: number;
  totalCash: number;
  cashDifference: number;
  notes?: string | null;
  synced?: boolean;
  updatedAt?: string;
}

export interface MonthlyGoalSummary {
  userId: string;
  year: number;
  month: number;
  targetAmount: number;
  workingDays: number;
  daysWorked: number;
  remainingDays: number;
  accumulatedSales: number;
  accumulatedCommission: number;
  remainingAmount: number;
  dailyAverageNeeded: number;
}

export interface IpBlockRecord {
  id: string;
  ip: string;
  failedAttempts: number;
  blockedUntil: string;
  remainingSeconds: number;
}

export const COIN_DENOMINATIONS = ['1000', '500', '200', '100', '50'] as const;
export const BILL_DENOMINATIONS = ['100000', '50000', '20000', '10000', '5000', '2000'] as const;
