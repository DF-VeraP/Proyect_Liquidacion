import React, { useEffect, useMemo, useState } from 'react';
import {
  Wifi,
  WifiOff,
  RefreshCw,
  Save,
  Copy,
  Calendar,
  TrendingUp,
  Coins,
  Banknote,
  ClipboardList,
  Plus,
  Search,
  X,
  Package,
  Trash2,
  RotateCcw,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { localDb } from '../lib/db';
import {
  formatCOP,
  formatThousands,
  getCurrentMonthISO,
  getTodayISO,
  parseThousands,
} from '../lib/format';
import {
  BILL_DENOMINATIONS,
  COIN_DENOMINATIONS,
  LiquidationRecord,
  MonthlyGoalSummary,
  Product,
  User,
} from '../types';

interface Props {
  user: User;
  onToast: (text: string, type?: 'success' | 'error', durationMs?: number) => void;
}

const DEFAULT_PRODUCT_NAMES = ['yogurt', 'jugo', 'tajadox250', 'enterox250'];

export const VendorPanel: React.FC<Props> = ({ user, onToast }) => {
  const [tab, setTab] = useState<'today' | 'products' | 'history'>('today');
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [syncing, setSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  // Estado del formulario de venta (siempre inicia limpio con los 4 productos por defecto)
  const [editingClientId, setEditingClientId] = useState<string | null>(null);
  const [date, setDate] = useState<string>(getTodayISO());
  const [products, setProducts] = useState<Product[]>([]);
  const [addedProductIds, setAddedProductIds] = useState<string[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [coins, setCoins] = useState<Record<string, number>>({});
  const [bills, setBills] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState('');

  // Estado de Meta e Historial
  const [historyMonth, setHistoryMonth] = useState<string>(getCurrentMonthISO());
  const [filterMode, setFilterMode] = useState<'last5' | 'month' | 'year' | 'date'>('last5');
  const [filterYear, setFilterYear] = useState<string>(getTodayISO().slice(0, 4));
  const [filterDate, setFilterDate] = useState<string>(getTodayISO());
  const [history, setHistory] = useState<LiquidationRecord[]>([]);
  const [selectedDay, setSelectedDay] = useState<LiquidationRecord | null>(null);
  const [goal, setGoal] = useState<MonthlyGoalSummary | null>(null);
  const [goalTargetInput, setGoalTargetInput] = useState('23000000');
  const [goalDaysInput, setGoalDaysInput] = useState('25');

  const canCountCash = user.canCountCash;

  function resetFormToNewSale() {
    setEditingClientId(null);
    setAddedProductIds([]);
    setQuantities({});
    setCoins({});
    setBills({});
    setNotes('');
  }

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      syncPending();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    async function loadProducts() {
      try {
        if (navigator.onLine) {
          const data = await apiRequest<{ products: Product[] }>('/products');
          setProducts(data.products);
          await localDb.products.clear();
          await localDb.products.bulkPut(data.products);
          return;
        }
      } catch {
        // Fallback offline
      }
      const cached = await localDb.products.orderBy('sortOrder').toArray();
      setProducts(cached);
    }
    loadProducts();
    refreshPendingCount();
  }, [user.id]);

  useEffect(() => {
    loadHistoryAndGoal();
  }, [historyMonth, filterMode, filterYear, filterDate, tab, isOnline]);

  async function refreshPendingCount() {
    const unsynced = await localDb.liquidations
      .where('userId')
      .equals(user.id)
      .filter((l) => !l.synced)
      .count();
    setPendingCount(unsynced);
  }

  async function syncPending() {
    if (!navigator.onLine) return;
    setSyncing(true);
    try {
      const unsynced = await localDb.liquidations
        .where('userId')
        .equals(user.id)
        .filter((l) => !l.synced)
        .toArray();
      for (const rec of unsynced) {
        await apiRequest('/liquidations/sync', {
          method: 'POST',
          body: JSON.stringify({
            clientId: rec.clientId,
            date: rec.date,
            items: rec.items,
            coins: rec.coins,
            bills: rec.bills,
            notes: rec.notes,
          }),
        });
        await localDb.liquidations.update(rec.clientId, { synced: true });
      }
      await refreshPendingCount();
      await loadHistoryAndGoal();
      if (unsynced.length > 0) {
        onToast(`${unsynced.length} venta(s) sincronizada(s)`);
      }
    } catch {
      onToast('Error al sincronizar pendientes', 'error');
    } finally {
      setSyncing(false);
    }
  }

  async function loadHistoryAndGoal() {
    const [yStr, mStr] = historyMonth.split('-');
    const year = Number(yStr);
    const month = Number(mStr);

    const queryParam =
      filterMode === 'date'
        ? `date=${filterDate}`
        : filterMode === 'year'
        ? `year=${filterYear}`
        : `month=${historyMonth}`;

    if (navigator.onLine) {
      try {
        const [liqRes, goalRes] = await Promise.all([
          apiRequest<{ liquidations: any[] }>(`/liquidations?${queryParam}`),
          apiRequest<{ goal: MonthlyGoalSummary }>(`/goals?year=${year}&month=${month}`),
        ]);

        const mapped: LiquidationRecord[] = liqRes.liquidations.map((l) => ({
          id: l.id,
          clientId: l.clientId,
          userId: l.userId,
          date: l.date,
          items: l.items,
          coins: l.coinsJson || {},
          bills: l.billsJson || {},
          totalAmount: l.totalAmount,
          totalCommission: l.totalCommission,
          totalCoins: l.totalCoins,
          totalBills: l.totalBills,
          totalCash: l.totalCash,
          cashDifference: l.cashDifference,
          notes: l.notes,
          synced: true,
        }));

        const localUnsynced = await localDb.liquidations
          .where('userId')
          .equals(user.id)
          .filter((l) => {
            if (l.synced) return false;
            if (filterMode === 'date') return l.date === filterDate;
            if (filterMode === 'year') return l.date.startsWith(filterYear);
            return l.date.startsWith(historyMonth);
          })
          .toArray();

        const byClient = new Map<string, LiquidationRecord>();
        for (const r of mapped) byClient.set(r.clientId, r);
        for (const r of localUnsynced) byClient.set(r.clientId, r);

        setHistory(Array.from(byClient.values()).sort((a, b) => b.date.localeCompare(a.date)));
        setGoal(goalRes.goal);
        if (goalRes.goal) {
          setGoalTargetInput(String(goalRes.goal.targetAmount || 23000000));
          setGoalDaysInput(String(goalRes.goal.workingDays || 25));
        }
        return;
      } catch {
        // Fallback offline
      }
    }

    const localList = await localDb.liquidations
      .where('userId')
      .equals(user.id)
      .filter((l) => {
        if (filterMode === 'date') return l.date === filterDate;
        if (filterMode === 'year') return l.date.startsWith(filterYear);
        return l.date.startsWith(historyMonth);
      })
      .toArray();
    setHistory(localList.sort((a, b) => b.date.localeCompare(a.date)));
  }

  const visibleProducts = useMemo(() => {
    return products.filter(
      (p) =>
        DEFAULT_PRODUCT_NAMES.includes(p.name.toLowerCase()) ||
        addedProductIds.includes(p.id)
    );
  }, [products, addedProductIds]);

  const availableToAdd = useMemo(() => {
    const visibleSet = new Set(visibleProducts.map((p) => p.id));
    const q = searchQuery.trim().toLowerCase();
    return products.filter(
      (p) => !visibleSet.has(p.id) && (q === '' || p.name.toLowerCase().includes(q))
    );
  }, [products, visibleProducts, searchQuery]);

  function handleRemoveExtraProduct(productId: string) {
    setAddedProductIds((prev) => prev.filter((id) => id !== productId));
    setQuantities((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  }

  function handleLoadSaleForEdit(rec: LiquidationRecord) {
    setEditingClientId(rec.clientId);
    setDate(rec.date);
    const q: Record<string, number> = {};
    const extras: string[] = [];
    for (const item of rec.items) {
      if (item.productId) {
        q[item.productId] = item.quantity;
        const prod = products.find((p) => p.id === item.productId);
        if (prod && !DEFAULT_PRODUCT_NAMES.includes(prod.name.toLowerCase())) {
          extras.push(prod.id);
        }
      }
    }
    setAddedProductIds(extras);
    setQuantities(q);
    setCoins(rec.coins || {});
    setBills(rec.bills || {});
    setNotes(rec.notes || '');
    setSelectedDay(null);
    setTab('today');
  }

  async function handleSaveMyGoal(e: React.FormEvent) {
    e.preventDefault();
    const [yStr, mStr] = historyMonth.split('-');
    try {
      await apiRequest('/goals', {
        method: 'PUT',
        body: JSON.stringify({
          year: Number(yStr),
          month: Number(mStr),
          targetAmount: parseThousands(goalTargetInput),
          workingDays: Math.min(31, Math.max(1, Number(goalDaysInput) || 1)),
        }),
      });
      await loadHistoryAndGoal();
      onToast('Meta y días hábiles actualizados');
    } catch {
      onToast('No se pudo actualizar la meta (requiere conexión)', 'error');
    }
  }

  const computed = useMemo(() => {
    let totalAmount = 0;
    let totalCommission = 0;
    const items = visibleProducts.map((p) => {
      const qty = Math.max(0, Number(quantities[p.id] || 0));
      const subtotal = qty * p.price;
      const commissionSubtotal = qty * p.commission;
      totalAmount += subtotal;
      totalCommission += commissionSubtotal;
      return {
        productId: p.id,
        productName: p.name,
        unitPrice: p.price,
        unitCommission: p.commission,
        quantity: qty,
        subtotal,
        commissionSubtotal,
      };
    });

    const totalCoins = COIN_DENOMINATIONS.reduce((s, d) => s + Number(coins[d] || 0), 0);
    const totalBills = BILL_DENOMINATIONS.reduce((s, d) => s + Number(bills[d] || 0), 0);
    const totalCash = totalCoins + totalBills;
    const cashDifference = totalCash - totalAmount;

    return { items, totalAmount, totalCommission, totalCoins, totalBills, totalCash, cashDifference };
  }, [visibleProducts, quantities, coins, bills]);

  async function handleSave() {
    if (date > getTodayISO()) {
      onToast('No puedes registrar ventas con fecha futura', 'error', 2000);
      setDate(getTodayISO());
      return;
    }
    const activeItems = computed.items.filter((i) => i.quantity > 0);
    if (activeItems.length === 0) {
      onToast('Agrega al menos 1 producto antes de guardar', 'error');
      return;
    }

    const clientId = editingClientId || `${user.id}-${date}-${Date.now()}`;
    const record = {
      clientId,
      userId: user.id,
      date,
      items: activeItems,
      coins: canCountCash ? coins : {},
      bills: canCountCash ? bills : {},
      totalAmount: computed.totalAmount,
      totalCommission: computed.totalCommission,
      totalCoins: canCountCash ? computed.totalCoins : 0,
      totalBills: canCountCash ? computed.totalBills : 0,
      totalCash: canCountCash ? computed.totalCash : 0,
      cashDifference: canCountCash ? computed.cashDifference : 0,
      notes: notes || null,
      synced: false,
    };

    await localDb.liquidations.put(record);
    await refreshPendingCount();

    let syncedNow = false;
    if (navigator.onLine) {
      try {
        await apiRequest('/liquidations/sync', {
          method: 'POST',
          body: JSON.stringify({
            clientId: record.clientId,
            date: record.date,
            items: record.items,
            coins: record.coins,
            bills: record.bills,
            notes: record.notes,
          }),
        });
        await localDb.liquidations.update(clientId, { synced: true });
        await refreshPendingCount();
        syncedNow = true;
        loadHistoryAndGoal();
      } catch {
        // Queda pendiente offline
      }
    }

    // Autoborrado inmediato y dejar los 4 productos por defecto
    resetFormToNewSale();
    onToast(
      syncedNow ? 'Venta guardada correctamente' : 'Guardado offline (pendiente sincronizar)',
      'success',
      1400
    );
  }

  function handleCopyWhatsApp() {
    const lines = [
      `*Liquidación ${date}*`,
      `Vendedor: ${user.name}`,
      '',
      ...computed.items
        .filter((i) => i.quantity > 0)
        .map((i) => `• ${i.productName}: ${i.quantity} × ${formatCOP(i.unitPrice)} = ${formatCOP(i.subtotal || 0)}`),
      '',
      `*Total a liquidar:* ${formatCOP(computed.totalAmount)}`,
      `*Ganancia (comisión):* ${formatCOP(computed.totalCommission)}`,
    ];

    if (canCountCash) {
      lines.push(`*Total efectivo contado:* ${formatCOP(computed.totalCash)}`);
      lines.push(`*Diferencia:* ${formatCOP(computed.cashDifference)}`);
    }

    navigator.clipboard.writeText(lines.join('\n'));
    onToast('Resumen copiado para WhatsApp', 'success', 1400);
  }

  return (
    <div className="max-w-4xl mx-auto pb-20">
      {/* Barra de estado Online/Offline */}
      <div className="flex items-center justify-between bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 px-3.5 py-2.5 mb-4 shadow-sm">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-medium">
          {isOnline ? (
            <>
              <Wifi className="w-4 h-4 text-emerald-600" />
              <span className="text-emerald-700 dark:text-emerald-400">En línea</span>
            </>
          ) : (
            <>
              <WifiOff className="w-4 h-4 text-amber-600" />
              <span className="text-amber-700 dark:text-amber-400">Modo Offline</span>
            </>
          )}
        </div>

        {pendingCount > 0 && (
          <button
            type="button"
            onClick={syncPending}
            disabled={!isOnline || syncing}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 hover:bg-amber-200 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {pendingCount} pendiente(s)
          </button>
        )}
      </div>

      {/* Tabs (sin iconos) */}
      <div className="grid grid-cols-3 gap-1.5 bg-neutral-200/80 dark:bg-neutral-800 p-1 rounded-xl mb-4">
        <button
          type="button"
          onClick={() => setTab('today')}
          className={`py-2 rounded-lg text-xs sm:text-sm font-semibold transition ${
            tab === 'today'
              ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
          }`}
        >
          Liquidar
        </button>
        <button
          type="button"
          onClick={() => setTab('products')}
          className={`py-2 rounded-lg text-xs sm:text-sm font-semibold transition ${
            tab === 'products'
              ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
          }`}
        >
          Productos
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`py-2 rounded-lg text-xs sm:text-sm font-semibold transition ${
            tab === 'history'
              ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm'
              : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
          }`}
        >
          Historial
        </button>
      </div>

      {tab === 'today' ? (
        <div className="space-y-4">
          {/* Banner si está editando una venta del historial */}
          {editingClientId && (
            <div className="bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
              <span className="font-semibold text-amber-900 dark:text-amber-200">
                Editando venta del {date}
              </span>
              <button
                type="button"
                onClick={() => {
                  resetFormToNewSale();
                  setDate(getTodayISO());
                }}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-white dark:bg-neutral-800 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 font-semibold text-xs"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Nueva venta
              </button>
            </div>
          )}

          {/* Selector de fecha */}
          <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-3.5 sm:p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-neutral-700 dark:text-neutral-200 font-semibold text-sm">
              <Calendar className="w-5 h-5 text-neutral-700 dark:text-neutral-300" />
              <span>Fecha de liquidación</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDate(getTodayISO())}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  date === getTodayISO()
                    ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                }`}
              >
                Hoy
              </button>
              <input
                type="date"
                max={getTodayISO()}
                value={date}
                onChange={(e) => {
                  const next = e.target.value;
                  if (next > getTodayISO()) {
                    onToast('Solo puedes seleccionar hoy o días anteriores', 'error', 1800);
                    setDate(getTodayISO());
                    return;
                  }
                  setDate(next);
                }}
                className="px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm font-medium focus:ring-2 focus:ring-neutral-900 dark:ring-neutral-100 outline-none"
              />
            </div>
          </div>

          {/* Lista de productos (4 por defecto + botón agregar otro + eliminar extra) */}
          <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-neutral-50 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2">
              <span className="font-semibold text-neutral-800 dark:text-neutral-100 text-sm">
                Productos sacados
              </span>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setShowAddModal(true);
                }}
                className="px-3 py-1.5 rounded-lg bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-neutral-900 text-xs font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Agregar otro producto
              </button>
            </div>
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800 max-h-[340px] overflow-y-auto">
              {visibleProducts.map((p) => {
                const qty = quantities[p.id] || 0;
                const sub = qty * p.price;
                const comm = qty * p.commission;
                const isDefault = DEFAULT_PRODUCT_NAMES.includes(p.name.toLowerCase());
                return (
                  <div key={p.id} className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-[130px] flex items-center gap-2">
                      {!isDefault && (
                        <button
                          type="button"
                          onClick={() => handleRemoveExtraProduct(p.id)}
                          className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30"
                          title="Quitar producto de esta venta"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                      <div>
                        <div className="font-semibold text-neutral-900 dark:text-neutral-100 text-sm">
                          {p.name}
                        </div>
                        <div className="text-xs text-neutral-500 dark:text-neutral-400">
                          {formatCOP(p.price)} · Com: {formatCOP(p.commission)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setQuantities((prev) => ({
                            ...prev,
                            [p.id]: Math.max(0, (prev[p.id] || 0) - 1),
                          }))
                        }
                        className="w-8 h-8 rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 font-bold"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        value={qty === 0 ? '' : qty}
                        placeholder="0"
                        onChange={(e) =>
                          setQuantities((prev) => ({
                            ...prev,
                            [p.id]: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                          }))
                        }
                        className="w-14 text-center py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-semibold text-sm focus:ring-2 focus:ring-neutral-900 dark:ring-neutral-100 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setQuantities((prev) => ({
                            ...prev,
                            [p.id]: (prev[p.id] || 0) + 1,
                          }))
                        }
                        className="w-8 h-8 rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 font-bold text-neutral-700 dark:text-neutral-300"
                      >
                        +
                      </button>
                    </div>

                    <div className="text-right min-w-[95px]">
                      <div className="font-bold text-neutral-900 dark:text-neutral-100 text-sm font-mono">
                        {formatCOP(sub)}
                      </div>
                      <div className="text-xs text-emerald-600 dark:text-emerald-400 font-medium font-mono">
                        +{formatCOP(comm)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Resumen de totales */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-white dark:bg-neutral-900 border-2 border-neutral-900 dark:border-neutral-200 rounded-2xl p-4 shadow-sm">
              <div className="text-xs uppercase font-semibold tracking-wider text-neutral-500 dark:text-neutral-400">
                Total a liquidar
              </div>
              <div className="text-xl sm:text-2xl font-bold font-mono text-neutral-900 dark:text-neutral-100 mt-1">
                {formatCOP(computed.totalAmount)}
              </div>
            </div>
            <div className="bg-white dark:bg-neutral-900 border-2 border-neutral-900 dark:border-neutral-200 rounded-2xl p-4 shadow-sm">
              <div className="text-xs uppercase font-semibold tracking-wider text-neutral-500 dark:text-neutral-400">
                Tu ganancia
              </div>
              <div className="text-xl sm:text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                {formatCOP(computed.totalCommission)}
              </div>
            </div>
          </div>

          {/* Conteo de dinero por denominación (con formato de miles 1.000) */}
          {canCountCash && (
            <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-4 shadow-sm space-y-4">
              <h3 className="font-bold text-neutral-800 dark:text-neutral-100 flex items-center gap-2 text-sm">
                <Banknote className="w-5 h-5 text-neutral-700 dark:text-neutral-300" />
                Conteo de dinero por denominación (valor total)
              </h3>

              <div className="grid sm:grid-cols-2 gap-4">
                {/* Monedas */}
                <div className="bg-neutral-50 dark:bg-neutral-800/50 rounded-xl p-3 space-y-2">
                  <div className="text-xs font-bold uppercase text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                    <Coins className="w-4 h-4" /> Monedas
                  </div>
                  {COIN_DENOMINATIONS.map((den) => (
                    <div key={den} className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">{formatCOP(Number(den))}</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="0"
                        value={coins[den] ? formatThousands(coins[den]) : ''}
                        onChange={(e) =>
                          setCoins((prev) => ({
                            ...prev,
                            [den]: parseThousands(e.target.value),
                          }))
                        }
                        className="w-32 text-right px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-sm font-mono bg-white dark:bg-neutral-900"
                      />
                    </div>
                  ))}
                  <div className="pt-2 border-t border-neutral-200 dark:border-neutral-700 flex justify-between text-sm font-bold font-mono">
                    <span className="font-sans">SubTotal Monedas</span>
                    <span>{formatCOP(computed.totalCoins)}</span>
                  </div>
                </div>

                {/* Billetes */}
                <div className="bg-neutral-50 dark:bg-neutral-800/50 rounded-xl p-3 space-y-2">
                  <div className="text-xs font-bold uppercase text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                    <Banknote className="w-4 h-4" /> Billetes
                  </div>
                  {BILL_DENOMINATIONS.map((den) => (
                    <div key={den} className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">{formatCOP(Number(den))}</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="0"
                        value={bills[den] ? formatThousands(bills[den]) : ''}
                        onChange={(e) =>
                          setBills((prev) => ({
                            ...prev,
                            [den]: parseThousands(e.target.value),
                          }))
                        }
                        className="w-32 text-right px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-sm font-mono bg-white dark:bg-neutral-900"
                      />
                    </div>
                  ))}
                  <div className="pt-2 border-t border-neutral-200 dark:border-neutral-700 flex justify-between text-sm font-bold font-mono">
                    <span className="font-sans">SubTotal Billetes</span>
                    <span>{formatCOP(computed.totalBills)}</span>
                  </div>
                </div>
              </div>

              {/* Cuadre */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="p-3 rounded-xl bg-neutral-100 dark:bg-neutral-800">
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">Total Dinero</div>
                  <div className="text-lg font-bold font-mono">{formatCOP(computed.totalCash)}</div>
                </div>
                <div
                  className={`p-3 rounded-xl ${
                    computed.cashDifference === 0
                      ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-300'
                      : computed.cashDifference > 0
                      ? 'bg-neutral-200 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100'
                      : 'bg-red-50 dark:bg-red-900/30 text-red-800 dark:text-red-300'
                  }`}
                >
                  <div className="text-xs opacity-80">Diferencia (Cuadre)</div>
                  <div className="text-lg font-bold font-mono">{formatCOP(computed.cashDifference)}</div>
                </div>
              </div>
            </div>
          )}

          {/* Botones de acción */}
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={handleSave}
              className="flex-1 py-3.5 rounded-xl bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-neutral-900 font-bold flex items-center justify-center gap-2 shadow-md"
            >
              <Save className="w-5 h-5" />
              {editingClientId ? 'Guardar Cambios' : 'Guardar Venta'}
            </button>
            <button
              type="button"
              onClick={handleCopyWhatsApp}
              className="px-4 py-3.5 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 font-semibold flex items-center gap-2"
              title="Copiar resumen para WhatsApp"
            >
              <Copy className="w-5 h-5" />
              <span className="hidden sm:inline">Copiar</span>
            </button>
          </div>
        </div>
      ) : tab === 'products' ? (
        /* Pestaña Lista de Productos */
        <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-x-auto">
          <div className="px-4 py-3 bg-neutral-50 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-sm">Lista de Productos</h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Valor de tienda = Precio empresa + Comisión
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Buscar producto..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-neutral-300 dark:border-neutral-700 text-sm bg-white dark:bg-neutral-900 focus:ring-2 focus:ring-neutral-900 dark:ring-neutral-100 outline-none"
              />
            </div>
          </div>
          <table className="w-full text-xs sm:text-sm text-left">
            <thead className="bg-neutral-50 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 text-xs">
              <tr>
                <th className="px-3 py-2.5 text-center">#</th>
                <th className="px-3 py-2.5">Producto</th>
                <th className="px-3 py-2.5 text-right">Precio</th>
                <th className="px-3 py-2.5 text-right">Comisión</th>
                <th className="px-3 py-2.5 text-right">Valor Tienda</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {products
                .filter((p) =>
                  catalogSearch.trim() === ''
                    ? true
                    : p.name.toLowerCase().includes(catalogSearch.trim().toLowerCase())
                )
                .map((p, idx) => (
                  <tr key={p.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                    <td className="px-3 py-2.5 text-center text-neutral-500 font-mono">{idx + 1}</td>
                    <td className="px-3 py-2.5 font-semibold">{p.name}</td>
                    <td className="px-3 py-2.5 text-right font-mono">{formatCOP(p.price)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-emerald-700 dark:text-emerald-400">
                      {formatCOP(p.commission)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-neutral-900 dark:text-neutral-100">
                      {formatCOP(p.price + p.commission)}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : (
        /* Pestaña Meta e Historial */
        <div className="space-y-4">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-4 flex items-center justify-between">
            <span className="font-semibold text-sm">Mes de la meta</span>
            <input
              type="month"
              value={historyMonth}
              onChange={(e) => setHistoryMonth(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm font-medium"
            />
          </div>

          {goal && (
            <form
              onSubmit={handleSaveMyGoal}
              className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-4 shadow-sm space-y-3"
            >
              <div className="flex justify-between items-center">
                <h3 className="font-bold text-sm">Mi Meta Mensual (Editable)</h3>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200">
                  {goal.daysWorked} / {goal.workingDays} días
                </span>
              </div>
              <div className="grid sm:grid-cols-3 gap-2.5 items-end">
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Meta del mes ($)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formatThousands(goalTargetInput)}
                    onChange={(e) => setGoalTargetInput(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm font-mono font-medium"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                    Días hábiles
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={goalDaysInput}
                    onChange={(e) => setGoalDaysInput(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm font-medium"
                  />
                </div>
                <button
                  type="submit"
                  className="py-2 px-3 rounded-lg bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-neutral-900 text-xs font-semibold"
                >
                  Actualizar Meta
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-sm pt-1">
                <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-800">
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">Meta</div>
                  <div className="font-bold font-mono">{formatCOP(goal.targetAmount)}</div>
                </div>
                <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-800">
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">Acumulado</div>
                  <div className="font-bold font-mono text-neutral-900 dark:text-neutral-100">
                    {formatCOP(goal.accumulatedSales)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-800">
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">Ganancia Mes</div>
                  <div className="font-bold font-mono text-emerald-700 dark:text-emerald-400">
                    {formatCOP(goal.accumulatedCommission)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/30">
                  <div className="text-xs text-amber-700 dark:text-amber-300">Prom. diario</div>
                  <div className="font-bold font-mono text-amber-900 dark:text-amber-200">
                    {formatCOP(goal.dailyAverageNeeded)}
                  </div>
                </div>
              </div>
            </form>
          )}

          <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden">
            <div className="p-4 bg-neutral-50 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-sm">Historial de Ventas</span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={filterMode}
                    onChange={(e) => setFilterMode(e.target.value as any)}
                    className="px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-semibold bg-white dark:bg-neutral-900"
                  >
                    <option value="last5">Últimos 5 días</option>
                    <option value="month">Este mes</option>
                    <option value="year">Este año</option>
                    <option value="date">Fecha específica</option>
                  </select>
                  {filterMode === 'year' && (
                    <input
                      type="number"
                      min={2020}
                      max={2100}
                      value={filterYear}
                      onChange={(e) => setFilterYear(e.target.value)}
                      className="w-24 px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-mono bg-white dark:bg-neutral-900"
                    />
                  )}
                  {filterMode === 'date' && (
                    <input
                      type="date"
                      value={filterDate}
                      onChange={(e) => setFilterDate(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-mono bg-white dark:bg-neutral-900"
                    />
                  )}
                </div>
              </div>

              {(() => {
                const visibleList = filterMode === 'last5' ? history.slice(0, 5) : history;
                const sumSales = visibleList.reduce((s, r) => s + r.totalAmount, 0);
                const sumComm = visibleList.reduce((s, r) => s + r.totalCommission, 0);
                return (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700">
                      <div className="text-xs text-neutral-500 dark:text-neutral-400">
                        Sumatoria Ventas (filtro)
                      </div>
                      <div className="text-base font-bold font-mono text-neutral-900 dark:text-neutral-100">
                        {formatCOP(sumSales)}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700">
                      <div className="text-xs text-neutral-500 dark:text-neutral-400">
                        Sumatoria Ganancia (filtro)
                      </div>
                      <div className="text-base font-bold font-mono text-emerald-700 dark:text-emerald-400">
                        {formatCOP(sumComm)}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
            {history.length === 0 ? (
              <div className="p-8 text-center text-neutral-400 text-sm">
                {filterMode === 'date'
                  ? 'Sin datos en esta fecha.'
                  : 'No hay liquidaciones registradas para este filtro.'}
              </div>
            ) : (
              <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {(filterMode === 'last5' ? history.slice(0, 5) : history).map((item) => (
                  <div
                    key={item.clientId}
                    onClick={() => setSelectedDay(item)}
                    className="p-4 flex items-center justify-between hover:bg-neutral-50 dark:hover:bg-neutral-800/40 cursor-pointer"
                  >
                    <div>
                      <div className="font-bold flex items-center gap-2 text-sm">
                        <span>{item.date}</span>
                        {!item.synced && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200">
                            Pendiente sync
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400">
                        {item.items.length} producto(s) · Ganancia: {formatCOP(item.totalCommission)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold font-mono text-neutral-900 dark:text-neutral-100">
                        {formatCOP(item.totalAmount)}
                      </div>
                      {canCountCash && (
                        <div className="text-xs text-neutral-500 dark:text-neutral-400 font-mono">
                          Cuadre: {formatCOP(item.cashDifference)}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal detalle de lo vendido en un día */}
      {selectedDay && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
              <div>
                <h3 className="font-bold">Liquidación del {selectedDay.date}</h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Detalle de productos vendidos y totales
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDay(null)}
                className="text-neutral-400 hover:text-neutral-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="max-h-60 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-800 text-sm">
              {selectedDay.items.map((it, i) => (
                <div key={i} className="p-3 flex items-center justify-between">
                  <div>
                    <div className="font-semibold">{it.productName}</div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400">
                      {it.quantity} × {formatCOP(it.unitPrice)} (Com: {formatCOP(it.unitCommission)})
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="font-bold">
                      {formatCOP(it.subtotal ?? it.quantity * it.unitPrice)}
                    </div>
                    <div className="text-xs text-emerald-600 dark:text-emerald-400">
                      +{formatCOP(it.commissionSubtotal ?? it.quantity * it.unitCommission)}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-sm">
              <div className="p-3 rounded-xl bg-neutral-100 dark:bg-neutral-800">
                <div className="text-xs text-neutral-700 dark:text-neutral-300">Total a liquidar</div>
                <div className="font-bold font-mono text-neutral-900 dark:text-neutral-300 dark:text-neutral-600">
                  {formatCOP(selectedDay.totalAmount)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/30">
                <div className="text-xs text-emerald-700 dark:text-emerald-300">Ganancia</div>
                <div className="font-bold font-mono text-emerald-900 dark:text-emerald-100">
                  {formatCOP(selectedDay.totalCommission)}
                </div>
              </div>
            </div>

            {canCountCash && (
              <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-800 text-xs flex justify-between font-mono">
                <span>Efectivo: <strong>{formatCOP(selectedDay.totalCash)}</strong></span>
                <span>Cuadre: <strong>{formatCOP(selectedDay.cashDifference)}</strong></span>
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSelectedDay(null)}
                className="flex-1 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 text-sm font-semibold"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => handleLoadSaleForEdit(selectedDay)}
                className="flex-1 py-2.5 rounded-xl bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-neutral-900 text-sm font-semibold"
              >
                Editar esta venta
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal buscador para agregar otro producto */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold">Agregar otro producto</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-neutral-400 hover:text-neutral-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-3" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Escribe para buscar (ej: Bufala, Campesino, Kumis)..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm focus:ring-2 focus:ring-neutral-900 dark:ring-neutral-100 outline-none"
              />
            </div>

            <div className="max-h-64 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-800">
              {availableToAdd.length === 0 ? (
                <div className="p-6 text-center text-sm text-neutral-400">
                  No se encontraron productos disponibles.
                </div>
              ) : (
                availableToAdd.map((p) => (
                  <div
                    key={p.id}
                    className="p-3 flex items-center justify-between hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
                  >
                    <div>
                      <div className="font-semibold text-sm">{p.name}</div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400">
                        {formatCOP(p.price)} · Com: {formatCOP(p.commission)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAddedProductIds((prev) => [...prev, p.id]);
                        setQuantities((prev) => ({ ...prev, [p.id]: (prev[p.id] || 0) + 1 }));
                        setShowAddModal(false);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-neutral-900 text-xs font-semibold"
                    >
                      + Agregar
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
