import Dexie, { Table } from 'dexie';
import { LiquidationRecord, Product } from '../types';

export interface LocalLiquidation extends LiquidationRecord {
  userId: string;
  synced: boolean;
}

class LiquidacionDB extends Dexie {
  products!: Table<Product, string>;
  liquidations!: Table<LocalLiquidation, string>;

  constructor() {
    super('liquidacion_pwa_db_v2');
    this.version(1).stores({
      products: 'id, name, sortOrder',
      liquidations: 'clientId, userId, date, synced',
    });
  }
}

export const localDb = new LiquidacionDB();
