import Dexie, { Table } from 'dexie';
import { LiquidationRecord, Product } from '../types';

export interface LocalLiquidation extends LiquidationRecord {
  synced: boolean;
}

class LiquidacionDB extends Dexie {
  products!: Table<Product, string>;
  liquidations!: Table<LocalLiquidation, string>;

  constructor() {
    super('liquidacion_pwa_db');
    this.version(1).stores({
      products: 'id, name, sortOrder',
      liquidations: 'date, clientId, synced',
    });
  }
}

export const localDb = new LiquidacionDB();
