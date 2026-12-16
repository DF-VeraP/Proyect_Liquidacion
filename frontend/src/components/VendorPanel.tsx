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
  CheckCircle2,
  ClipboardList,
  Plus,
  Search,
  X,
  Package,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { localDb } from '../lib/db';
import { formatCOP, getCurrentMonthISO, getTodayISO } from '../lib/format';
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
}

const DEFAULT_PRODUCT_NAMES = ['yogurt', 'jugo', 'tajadox250', 'enterox250'];

export const VendorPanel: React.FC<Props> = ({ user }) => {
  const [tab, setTab] = useState<'today' | 'products' | 'history'>('today');
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [syncing, setSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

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
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [historyMonth, setHistoryMonth] = useState<string>(getCurrentMonthISO());
  const [filterMode, setFilterMode] = useState<'last5' | 'month' | 'year' | 'date'>('last5');
  const [filterYear, setFilterYear] = useState<string>(getTodayISO().slice(0, 4));
  const [filterDate, setFilterDate] = useState<string>(getTodayISO());
  const [history, setHistory] = useState<LiquidationRecord[]>([]);
  const [selectedDay, setSelectedDay] = useState<LiquidationRecord | null>(null);
  const [goal, setGoal] = useState<MonthlyGoalSummary | null>(null);
  const [goalTargetInput, setGoalTargetInput] = useState('23000000');
  const [goalDaysInput, setGoalDaysInput] = useState('25');

  const canCountCash = user.role === 'ADMIN' || user.canCountCash;

  // Escuchar cambios de conexión para sincronizar automáticamente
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

  // Cargar productos (online con fallback a IndexedDB offline)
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
        // Fallback a local
      }
      const cached = await localDb.products.orderBy('sortOrder').toArray();
      setProducts(cached);
    }
    loadProducts();
    refreshPendingCount();
  }, []);

  // Cargar liquidación existente para la fecha seleccionada
  useEffect(() => {
    async function loadForDate() {
      const local = await localDb.liquidations.get(date);
      if (local) {
        const q: Record<string, number> = {};
        for (const item of local.items) {
          if (item.productId) q[item.productId] = item.quantity;
        }
        setQuantities(q);
        setCoins(local.coins || {});
        setBills(local.bills || {});
        setNotes(local.notes || '');
      } else {
        setQuantities({});
        setCoins({});
        setBills({});
        setNotes('');
      }
    }
    loadForDate();
  }, [date]);

  // Cargar historial y meta cuando cambia el filtro o pestaña
  useEffect(() => {
    loadHistoryAndGoal();
  }, [historyMonth, filterMode, filterYear, filterDate, tab, isOnline]);

  async function refreshPendingCount() {
    const unsynced = await localDb.liquidations.filter((l) => !l.synced).count();
    setPendingCount(unsynced);
  }

  async function syncPending() {
    if (!navigator.onLine) return;
    setSyncing(true);
    try {
      const unsynced = await localDb.liquidations.filter((l) => !l.synced).toArray();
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
        await localDb.liquidations.update(rec.date, { synced: true });
      }
      await refreshPendingCount();
      await loadHistoryAndGoal();
    } catch (err) {
      console.error('Error sincronizando pendientes:', err);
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

        // Mezclar con registros locales no sincronizados
        const localUnsynced = await localDb.liquidations
          .filter((l) => !l.synced && l.date.startsWith(historyMonth))
          .toArray();

        const byDate = new Map<string, LiquidationRecord>();
        for (const r of mapped) byDate.set(r.date, r);
        for (const r of localUnsynced) byDate.set(r.date, r);

        setHistory(Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date)));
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
      .filter((l) => l.date.startsWith(historyMonth))
      .toArray();
    setHistory(localList.sort((a, b) => b.date.localeCompare(a.date)));
  }

  const visibleProducts = useMemo(() => {
    return products.filter(
      (p) =>
        DEFAULT_PRODUCT_NAMES.includes(p.name.toLowerCase()) ||
        addedProductIds.includes(p.id) ||
        (quantities[p.id] || 0) > 0
    );
  }, [products, addedProductIds, quantities]);

  const availableToAdd = useMemo(() => {
    const visibleSet = new Set(visibleProducts.map((p) => p.id));
    const q = searchQuery.trim().toLowerCase();
    return products.filter(
      (p) => !visibleSet.has(p.id) && (q === '' || p.name.toLowerCase().includes(q))
    );
  }, [products, visibleProducts, searchQuery]);

  async function handleSaveMyGoal(e: React.FormEvent) {
    e.preventDefault();
    const [yStr, mStr] = historyMonth.split('-');
    try {
      await apiRequest('/goals', {
        method: 'PUT',
        body: JSON.stringify({
          year: Number(yStr),
          month: Number(mStr),
          targetAmount: Math.max(0, Number(goalTargetInput) || 0),
          workingDays: Math.min(31, Math.max(1, Number(goalDaysInput) || 1)),
        }),
      });
      await loadHistoryAndGoal();
      setStatusMsg('Meta mensual y días hábiles actualizados.');
    } catch {
      setStatusMsg('No se pudo actualizar la meta (requiere conexión).');
    }
  }

  const computed = useMemo(() => {
    let totalAmount = 0;
    let totalCommission = 0;
    const items = products.map((p) => {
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
  }, [products, quantities, coins, bills]);

  async function handleSave() {
    setStatusMsg(null);
    const existingLocal = await localDb.liquidations.get(date);
    const clientId = existingLocal?.clientId || `${user.id}-${date}-${Date.now()}`;

    const record: LiquidationRecord & { synced: boolean } = {
      clientId,
      date,
      items: computed.items.filter((i) => i.quantity > 0),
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

    // 1. Guardar siempre primero en IndexedDB (Offline-first)
    await localDb.liquidations.put(record);
    await refreshPendingCount();

    // 2. Si hay internet, sincronizar inmediatamente con el VPS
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
        await localDb.liquidations.update(date, { synced: true });
        await refreshPendingCount();
        setStatusMsg('Liquidación guardada y sincronizada con el servidor.');
        loadHistoryAndGoal();
        return;
      } catch {
        // Queda pendiente para sincronizar luego
      }
    }

    setStatusMsg('Guardado en modo offline. Se sincronizará automáticamente al volver internet.');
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
    setStatusMsg('Resumen copiado al portapapeles para pegar en WhatsApp.');
  }

  return (
    <div className="max-w-3xl mx-auto px-3 sm:px-4 pb-24">
      {/* Barra de estado Online/Offline */}
      <div className="flex items-center justify-between bg-white rounded-xl border border-slate-200 px-3.5 py-2.5 mb-4 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-medium">
          {isOnline ? (
            <>
              <Wifi className="w-4 h-4 text-emerald-600" />
              <span className="text-emerald-700">En línea</span>
            </>
          ) : (
            <>
              <WifiOff className="w-4 h-4 text-amber-600" />
              <span className="text-amber-700">Modo Offline (guardando local)</span>
            </>
          )}
        </div>

        {pendingCount > 0 && (
          <button
            type="button"
            onClick={syncPending}
            disabled={!isOnline || syncing}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-amber-100 text-amber-800 hover:bg-amber-200 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {pendingCount} pendiente(s)
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 gap-2 bg-slate-200/70 p-1 rounded-xl mb-4">
        <button
          type="button"
          onClick={() => setTab('today')}
          className={`py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition ${
            tab === 'today' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
          }`}
        >
          <ClipboardList className="w-4 h-4" />
          Liquidar Día
        </button>
        <button
          type="button"
          onClick={() => setTab('products')}
          className={`py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition ${
            tab === 'products' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
          }`}
        >
          <Package className="w-4 h-4" />
          Productos
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition ${
            tab === 'history' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          Meta e Historial
        </button>
      </div>

      {tab === 'today' ? (
        <div className="space-y-4">
          {/* Selector de fecha */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-slate-700 font-semibold">
              <Calendar className="w-5 h-5 text-teal-600" />
              <span>Fecha de liquidación</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDate(getTodayISO())}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  date === getTodayISO()
                    ? 'bg-teal-600 text-white'
                    : 'bg-teal-50 text-teal-700 hover:bg-teal-100'
                }`}
              >
                Hoy
              </button>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-medium focus:ring-2 focus:ring-teal-500 outline-none"
              />
            </div>
          </div>

          {statusMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {/* Lista de productos (4 por defecto + botón agregar otro) */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-800 text-sm">Productos sacados hoy</span>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setShowAddModal(true);
                }}
                className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Agregar otro producto
              </button>
            </div>
            <div className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto">
              {visibleProducts.map((p) => {
                const qty = quantities[p.id] || 0;
                const sub = qty * p.price;
                const comm = qty * p.commission;
                return (
                  <div key={p.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-[140px]">
                      <div className="font-semibold text-slate-900">{p.name}</div>
                      <div className="text-xs text-slate-500">
                        Precio: {formatCOP(p.price)} · Com: {formatCOP(p.commission)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setQuantities((prev) => ({
                            ...prev,
                            [p.id]: Math.max(0, (prev[p.id] || 0) - 1),
                          }))
                        }
                        className="w-9 h-9 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold text-slate-700"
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
                        className="w-16 text-center py-1.5 rounded-lg border border-slate-300 font-semibold focus:ring-2 focus:ring-teal-500 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setQuantities((prev) => ({
                            ...prev,
                            [p.id]: (prev[p.id] || 0) + 1,
                          }))
                        }
                        className="w-9 h-9 rounded-lg bg-teal-50 hover:bg-teal-100 font-bold text-teal-700"
                      >
                        +
                      </button>
                    </div>

                    <div className="text-right min-w-[110px]">
                      <div className="font-bold text-slate-900 text-sm">{formatCOP(sub)}</div>
                      <div className="text-xs text-emerald-600 font-medium">+{formatCOP(comm)}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Resumen de totales */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-teal-700 text-white rounded-2xl p-4 shadow-sm">
              <div className="text-xs uppercase tracking-wider text-teal-100">Total a liquidar</div>
              <div className="text-2xl font-bold mt-1">{formatCOP(computed.totalAmount)}</div>
            </div>
            <div className="bg-emerald-600 text-white rounded-2xl p-4 shadow-sm">
              <div className="text-xs uppercase tracking-wider text-emerald-100">Tu ganancia (comisión)</div>
              <div className="text-2xl font-bold mt-1">{formatCOP(computed.totalCommission)}</div>
            </div>
          </div>

          {/* Conteo de dinero por denominación (solo si tiene permiso) */}
          {canCountCash && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-800 flex items-center gap-2">
                  <Banknote className="w-5 h-5 text-teal-600" />
                  Conteo de dinero por denominación (valor total)
                </h3>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                {/* Monedas */}
                <div className="bg-slate-50 rounded-xl p-3 space-y-2">
                  <div className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5">
                    <Coins className="w-4 h-4" /> Monedas
                  </div>
                  {COIN_DENOMINATIONS.map((den) => (
                    <div key={den} className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-700">{formatCOP(Number(den))}</span>
                      <input
                        type="number"
                        min={0}
                        step={Number(den)}
                        inputMode="numeric"
                        placeholder="0"
                        value={coins[den] ? coins[den] : ''}
                        onChange={(e) =>
                          setCoins((prev) => ({
                            ...prev,
                            [den]: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                          }))
                        }
                        className="w-32 text-right px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm bg-white"
                      />
                    </div>
                  ))}
                  <div className="pt-2 border-t border-slate-200 flex justify-between text-sm font-bold">
                    <span>SubTotal Monedas</span>
                    <span>{formatCOP(computed.totalCoins)}</span>
                  </div>
                </div>

                {/* Billetes */}
                <div className="bg-slate-50 rounded-xl p-3 space-y-2">
                  <div className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5">
                    <Banknote className="w-4 h-4" /> Billetes
                  </div>
                  {BILL_DENOMINATIONS.map((den) => (
                    <div key={den} className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-700">{formatCOP(Number(den))}</span>
                      <input
                        type="number"
                        min={0}
                        step={Number(den)}
                        inputMode="numeric"
                        placeholder="0"
                        value={bills[den] ? bills[den] : ''}
                        onChange={(e) =>
                          setBills((prev) => ({
                            ...prev,
                            [den]: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                          }))
                        }
                        className="w-32 text-right px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm bg-white"
                      />
                    </div>
                  ))}
                  <div className="pt-2 border-t border-slate-200 flex justify-between text-sm font-bold">
                    <span>SubTotal Billetes</span>
                    <span>{formatCOP(computed.totalBills)}</span>
                  </div>
                </div>
              </div>

              {/* Cuadre */}
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="p-3 rounded-xl bg-slate-100">
                  <div className="text-xs text-slate-500">Total Dinero Contado</div>
                  <div className="text-lg font-bold text-slate-900">{formatCOP(computed.totalCash)}</div>
                </div>
                <div
                  className={`p-3 rounded-xl ${
                    computed.cashDifference === 0
                      ? 'bg-emerald-50 text-emerald-800'
                      : computed.cashDifference > 0
                      ? 'bg-sky-50 text-sky-800'
                      : 'bg-red-50 text-red-800'
                  }`}
                >
                  <div className="text-xs opacity-80">Diferencia (Cuadre)</div>
                  <div className="text-lg font-bold">{formatCOP(computed.cashDifference)}</div>
                </div>
              </div>
            </div>
          )}

          {/* Botones de acción */}
          <div className="flex gap-3">
            <button
              type="button"
              onClick={handleSave}
              className="flex-1 py-3.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold flex items-center justify-center gap-2 shadow-md"
            >
              <Save className="w-5 h-5" />
              Guardar Liquidación
            </button>
            <button
              type="button"
              onClick={handleCopyWhatsApp}
              className="px-4 py-3.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold flex items-center gap-2"
              title="Copiar resumen para WhatsApp"
            >
              <Copy className="w-5 h-5" />
              <span className="hidden sm:inline">Copiar</span>
            </button>
          </div>
        </div>
      ) : tab === 'products' ? (
        /* Pestaña Lista de Productos */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-800 text-sm">Lista de Productos</h3>
              <p className="text-xs text-slate-500">
                Valor de tienda = Precio empresa + Comisión
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Buscar producto..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-300 text-sm bg-white focus:ring-2 focus:ring-teal-500 outline-none"
              />
            </div>
          </div>
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
              <tr>
                <th className="px-3 py-2.5 text-center">#</th>
                <th className="px-3 py-2.5">Producto / Descripción</th>
                <th className="px-3 py-2.5 text-right">Precio</th>
                <th className="px-3 py-2.5 text-right">Comisión</th>
                <th className="px-3 py-2.5 text-right">Valor de Tienda</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products
                .filter((p) =>
                  catalogSearch.trim() === ''
                    ? true
                    : p.name.toLowerCase().includes(catalogSearch.trim().toLowerCase())
                )
                .map((p, idx) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 text-center text-slate-500 font-mono">{idx + 1}</td>
                    <td className="px-3 py-2.5 font-semibold text-slate-900">{p.name}</td>
                    <td className="px-3 py-2.5 text-right font-mono">{formatCOP(p.price)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-emerald-700">
                      {formatCOP(p.commission)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-teal-700">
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
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between">
            <span className="font-semibold text-slate-700">Mes</span>
            <input
              type="month"
              value={historyMonth}
              onChange={(e) => setHistoryMonth(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-medium"
            />
          </div>

          {goal && (
            <form
              onSubmit={handleSaveMyGoal}
              className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3"
            >
              <div className="flex justify-between items-center">
                <h3 className="font-bold text-slate-800">Mi Meta Mensual (Editable)</h3>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-teal-50 text-teal-700">
                  {goal.daysWorked} / {goal.workingDays} días
                </span>
              </div>
              <div className="grid sm:grid-cols-3 gap-2.5 items-end">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Meta del mes ($)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={
                      goalTargetInput
                        ? Number(goalTargetInput.replace(/\D/g, '') || 0).toLocaleString('es-CO')
                        : ''
                    }
                    onChange={(e) => setGoalTargetInput(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-mono font-medium"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Días hábiles</label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={goalDaysInput}
                    onChange={(e) => setGoalDaysInput(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-medium"
                  />
                </div>
                <button
                  type="submit"
                  className="py-2 px-3 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
                >
                  Actualizar Meta
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm pt-1">
                <div className="p-3 rounded-xl bg-slate-50">
                  <div className="text-xs text-slate-500">Meta</div>
                  <div className="font-bold text-slate-900">{formatCOP(goal.targetAmount)}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50">
                  <div className="text-xs text-slate-500">Acumulado</div>
                  <div className="font-bold text-teal-700">{formatCOP(goal.accumulatedSales)}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50">
                  <div className="text-xs text-slate-500">Ganancia Mes</div>
                  <div className="font-bold text-emerald-700">{formatCOP(goal.accumulatedCommission)}</div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50">
                  <div className="text-xs text-amber-700">Prom. diario necesario</div>
                  <div className="font-bold text-amber-900">{formatCOP(goal.dailyAverageNeeded)}</div>
                </div>
              </div>
            </form>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-sm text-slate-800">Historial de Ventas</span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={filterMode}
                    onChange={(e) => setFilterMode(e.target.value as any)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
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
                      className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono bg-white"
                    />
                  )}
                  {filterMode === 'date' && (
                    <input
                      type="date"
                      value={filterDate}
                      onChange={(e) => setFilterDate(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono bg-white"
                    />
                  )}
                </div>
              </div>

              {/* Sumatorias según el filtro */}
              {(() => {
                const visibleList = filterMode === 'last5' ? history.slice(0, 5) : history;
                const sumSales = visibleList.reduce((s, r) => s + r.totalAmount, 0);
                const sumComm = visibleList.reduce((s, r) => s + r.totalCommission, 0);
                return (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-xl bg-white border border-slate-200">
                      <div className="text-xs text-slate-500">Sumatoria Ventas (filtro)</div>
                      <div className="text-base font-bold font-mono text-teal-700">{formatCOP(sumSales)}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-white border border-slate-200">
                      <div className="text-xs text-slate-500">Sumatoria Ganancia (filtro)</div>
                      <div className="text-base font-bold font-mono text-emerald-700">{formatCOP(sumComm)}</div>
                    </div>
                  </div>
                );
              })()}
            </div>
            {history.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-sm">
                {filterMode === 'date'
                  ? 'Sin datos en esta fecha.'
                  : 'No hay liquidaciones registradas para este filtro.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {(filterMode === 'last5' ? history.slice(0, 5) : history).map((item) => (
                  <div
                    key={item.clientId}
                    onClick={() => setSelectedDay(item)}
                    className="p-4 flex items-center justify-between hover:bg-slate-50 cursor-pointer"
                  >
                    <div>
                      <div className="font-bold text-slate-900 flex items-center gap-2">
                        <span>{item.date}</span>
                        {!item.synced && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                            Pendiente sync
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        {item.items.length} producto(s) · Ganancia: {formatCOP(item.totalCommission)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-teal-700">{formatCOP(item.totalAmount)}</div>
                      {canCountCash && (
                        <div className="text-xs text-slate-500">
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
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-slate-900">Liquidación del {selectedDay.date}</h3>
                <p className="text-xs text-slate-500">Detalle de productos vendidos y totales</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDay(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
              {selectedDay.items.length === 0 ? (
                <div className="p-4 text-center text-slate-400 text-xs">
                  Sin productos registrados en este día.
                </div>
              ) : (
                selectedDay.items.map((it, i) => (
                  <div key={i} className="p-3 flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-slate-900">{it.productName}</div>
                      <div className="text-xs text-slate-500">
                        {it.quantity} × {formatCOP(it.unitPrice)} (Com: {formatCOP(it.unitCommission)})
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <div className="font-bold text-slate-900">
                        {formatCOP(it.subtotal ?? it.quantity * it.unitPrice)}
                      </div>
                      <div className="text-xs text-emerald-600">
                        +{formatCOP(it.commissionSubtotal ?? it.quantity * it.unitCommission)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-sm">
              <div className="p-3 rounded-xl bg-teal-50">
                <div className="text-xs text-teal-700">Total a liquidar</div>
                <div className="font-bold font-mono text-teal-900">{formatCOP(selectedDay.totalAmount)}</div>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50">
                <div className="text-xs text-emerald-700">Ganancia</div>
                <div className="font-bold font-mono text-emerald-900">{formatCOP(selectedDay.totalCommission)}</div>
              </div>
            </div>

            {canCountCash && (
              <div className="p-3 rounded-xl bg-slate-50 text-xs flex justify-between">
                <span>Efectivo contado: <strong>{formatCOP(selectedDay.totalCash)}</strong></span>
                <span>Cuadre: <strong>{formatCOP(selectedDay.cashDifference)}</strong></span>
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSelectedDay(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => {
                  setDate(selectedDay.date);
                  setSelectedDay(null);
                  setTab('today');
                }}
                className="flex-1 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold"
              >
                Editar este día
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal buscador para agregar otro producto */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Agregar otro producto</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Escribe para buscar (ej: Bufala, Campesino, Kumis)..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-teal-500 outline-none"
              />
            </div>

            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
              {availableToAdd.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-400">
                  No se encontraron productos disponibles.
                </div>
              ) : (
                availableToAdd.map((p) => (
                  <div key={p.id} className="p-3 flex items-center justify-between hover:bg-slate-50">
                    <div>
                      <div className="font-semibold text-sm text-slate-900">{p.name}</div>
                      <div className="text-xs text-slate-500">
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
                      className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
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
