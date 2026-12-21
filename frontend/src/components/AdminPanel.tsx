import React, { useEffect, useState } from 'react';
import {
  Users,
  Package,
  ShieldBan,
  BarChart3,
  UserPlus,
  RefreshCw,
  Unlock,
  Plus,
  Pencil,
  Save,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatCOP, formatThousands, getCurrentMonthISO, parseThousands } from '../lib/format';
import { IpBlockRecord, LiquidationRecord, Product, User } from '../types';

interface Props {
  onToast: (text: string, type?: 'success' | 'error', durationMs?: number) => void;
}

export const AdminPanel: React.FC<Props> = ({ onToast }) => {
  const [tab, setTab] = useState<'summary' | 'users' | 'products' | 'ips'>('summary');

  const [users, setUsers] = useState<User[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productDrafts, setProductDrafts] = useState<
    Record<string, { price: string; commission: string }>
  >({});
  const [savingPrices, setSavingPrices] = useState(false);

  const [ipBlocks, setIpBlocks] = useState<IpBlockRecord[]>([]);
  const [liquidations, setLiquidations] = useState<LiquidationRecord[]>([]);

  // Filtros resumen
  const [month, setMonth] = useState(getCurrentMonthISO());
  const [filterUserId, setFilterUserId] = useState('');

  // Form nuevo vendedor
  const [newVendorName, setNewVendorName] = useState('');
  const [newVendorEmail, setNewVendorEmail] = useState('');
  const [newVendorCanCount, setNewVendorCanCount] = useState(false);

  // Modal editar vendedor seleccionado
  const [editingVendor, setEditingVendor] = useState<User | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editCanCount, setEditCanCount] = useState(false);
  const [editActive, setEditActive] = useState(true);

  // Form nuevo producto (con miles)
  const [newProdName, setNewProdName] = useState('');
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdComm, setNewProdComm] = useState('');

  async function loadUsers() {
    const data = await apiRequest<{ users: User[] }>('/admin/users');
    setUsers(data.users);
  }

  async function loadProducts() {
    const data = await apiRequest<{ products: Product[] }>('/products?all=true');
    setProducts(data.products);
    const drafts: Record<string, { price: string; commission: string }> = {};
    for (const p of data.products) {
      drafts[p.id] = {
        price: formatThousands(p.price),
        commission: formatThousands(p.commission),
      };
    }
    setProductDrafts(drafts);
  }

  async function loadIpBlocks() {
    const data = await apiRequest<{ blocks: IpBlockRecord[] }>('/admin/ip-blocks');
    setIpBlocks(data.blocks);
  }

  async function loadLiquidations() {
    const params = new URLSearchParams({ month });
    if (filterUserId) params.set('userId', filterUserId);
    const data = await apiRequest<{ liquidations: LiquidationRecord[] }>(
      `/liquidations?${params.toString()}`
    );
    setLiquidations(data.liquidations);
  }

  useEffect(() => {
    loadUsers().catch(() => {});
    loadProducts().catch(() => {});
    loadIpBlocks().catch(() => {});
  }, []);

  useEffect(() => {
    loadLiquidations().catch(() => {});
  }, [month, filterUserId, tab]);

  async function handleCreateVendor(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest<{ message: string }>('/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          name: newVendorName,
          email: newVendorEmail,
          canCountCash: newVendorCanCount,
        }),
      });
      onToast('Vendedor creado y código enviado por correo');
      setNewVendorName('');
      setNewVendorEmail('');
      setNewVendorCanCount(false);
      await loadUsers();
    } catch (err: any) {
      onToast(err.message || 'Error al crear vendedor', 'error', 2200);
    }
  }

  function openEditVendor(u: User) {
    setEditingVendor(u);
    setEditName(u.name);
    setEditEmail(u.email);
    setEditCanCount(u.canCountCash);
    setEditActive(Boolean(u.active));
  }

  async function handleSaveVendorEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingVendor) return;
    try {
      await apiRequest(`/admin/users/${editingVendor.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          email: editEmail.trim().toLowerCase(),
          canCountCash: editCanCount,
          active: editActive,
        }),
      });
      setEditingVendor(null);
      await loadUsers();
      onToast('Vendedor actualizado correctamente');
    } catch (err: any) {
      onToast(err.message || 'Error al actualizar vendedor', 'error', 2200);
    }
  }

  async function handleResendCode(userId: string) {
    try {
      await apiRequest<{ message: string }>(`/admin/users/${userId}/resend-code`, {
        method: 'POST',
      });
      onToast('Código temporal reenviado (24h)');
    } catch (err: any) {
      onToast(err.message || 'Error al reenviar código', 'error', 2200);
    }
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/products', {
        method: 'POST',
        body: JSON.stringify({
          name: newProdName.trim(),
          price: parseThousands(newProdPrice),
          commission: parseThousands(newProdComm),
        }),
      });
      onToast('Producto agregado al catálogo');
      setNewProdName('');
      setNewProdPrice('');
      setNewProdComm('');
      await loadProducts();
    } catch (err: any) {
      onToast(err.message || 'Error al crear producto', 'error', 2200);
    }
  }

  async function handleToggleProductActive(p: Product) {
    try {
      await apiRequest(`/products/${p.id}`, {
        method: 'PUT',
        body: JSON.stringify({ active: !p.active }),
      });
      await loadProducts();
      onToast(`Producto ${!p.active ? 'activado' : 'inactivado'}`);
    } catch (err: any) {
      onToast(err.message || 'Error al actualizar producto', 'error', 2200);
    }
  }

  async function handleBatchUpdatePrices() {
    setSavingPrices(true);
    try {
      let updatedCount = 0;
      for (const p of products) {
        const draft = productDrafts[p.id];
        if (!draft) continue;
        const nextPrice = parseThousands(draft.price);
        const nextComm = parseThousands(draft.commission);
        if (nextPrice !== p.price || nextComm !== p.commission) {
          await apiRequest(`/products/${p.id}`, {
            method: 'PUT',
            body: JSON.stringify({ price: nextPrice, commission: nextComm }),
          });
          updatedCount++;
        }
      }
      await loadProducts();
      onToast(
        updatedCount > 0
          ? `${updatedCount} producto(s) actualizados (fechas anteriores intactas)`
          : 'No había cambios pendientes en los precios'
      );
    } catch (err: any) {
      onToast(err.message || 'Error al actualizar precios', 'error', 2200);
    } finally {
      setSavingPrices(false);
    }
  }

  async function handleUnblockIp(id: string) {
    try {
      await apiRequest(`/admin/ip-blocks/${id}`, { method: 'DELETE' });
      await loadIpBlocks();
      onToast('IP desbloqueada correctamente');
    } catch (err: any) {
      onToast(err.message || 'Error al desbloquear IP', 'error', 2200);
    }
  }

  const totalLiquidado = liquidations.reduce((s, l) => s + l.totalAmount, 0);
  const totalComisiones = liquidations.reduce((s, l) => s + l.totalCommission, 0);

  return (
    <div className="max-w-6xl mx-auto pb-16 space-y-5">
      {/* Navegación Admin (sin iconos) */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {[
          { id: 'summary', label: 'Resumen' },
          { id: 'users', label: 'Vendedores' },
          { id: 'products', label: 'Productos' },
          { id: 'ips', label: `IPs Bloqueadas (${ipBlocks.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as any)}
            className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition ${
              tab === t.id
                ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 shadow-sm'
                : 'bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB: RESUMEN */}
      {tab === 'summary' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-base">Resumen de Liquidaciones</h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Filtra por mes o por vendedor para revisar ventas y cuadres
              </p>
            </div>
            <div className="flex flex-wrap gap-2 items-center">
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs sm:text-sm"
              />
              <select
                value={filterUserId}
                onChange={(e) => setFilterUserId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs sm:text-sm"
              >
                <option value="">Todos los vendedores</option>
                {users
                  .filter((u) => u.role === 'VENDOR')
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white dark:bg-neutral-900 border-2 border-neutral-900 dark:border-neutral-200 rounded-2xl p-4 shadow-sm">
              <div className="text-xs uppercase font-semibold text-neutral-500 dark:text-neutral-400">
                Total a Liquidar
              </div>
              <div className="text-2xl font-bold font-mono text-neutral-900 dark:text-neutral-100 mt-1">
                {formatCOP(totalLiquidado)}
              </div>
            </div>
            <div className="bg-white dark:bg-neutral-900 border-2 border-neutral-900 dark:border-neutral-200 rounded-2xl p-4 shadow-sm">
              <div className="text-xs uppercase font-semibold text-neutral-500 dark:text-neutral-400">
                Total Comisiones
              </div>
              <div className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                {formatCOP(totalComisiones)}
              </div>
            </div>
            <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 shadow-sm">
              <div className="text-xs uppercase font-semibold text-neutral-500 dark:text-neutral-400">
                Liquidaciones
              </div>
              <div className="text-2xl font-bold font-mono text-neutral-900 dark:text-neutral-100 mt-1">
                {liquidations.length}
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-x-auto shadow-sm">
            <table className="w-full text-xs sm:text-sm text-left">
              <thead className="bg-neutral-50 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400">
                <tr>
                  <th className="px-4 py-3">Fecha</th>
                  <th className="px-4 py-3">Vendedor</th>
                  <th className="px-4 py-3 text-right">Total Liquidar</th>
                  <th className="px-4 py-3 text-right">Comisión</th>
                  <th className="px-4 py-3 text-right">Efectivo</th>
                  <th className="px-4 py-3 text-right">Cuadre</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {liquidations.map((l) => (
                  <tr key={l.id || l.clientId} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                    <td className="px-4 py-3 font-medium font-mono">{l.date}</td>
                    <td className="px-4 py-3">{l.user?.name || '-'}</td>
                    <td className="px-4 py-3 text-right font-bold font-mono text-neutral-900 dark:text-neutral-100">
                      {formatCOP(l.totalAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-700 dark:text-emerald-400">
                      {formatCOP(l.totalCommission)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">{formatCOP(l.totalCash)}</td>
                    <td className="px-4 py-3 text-right font-semibold font-mono">
                      {formatCOP(l.cashDifference)}
                    </td>
                  </tr>
                ))}
                {liquidations.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-neutral-400">
                      Sin registros para este filtro.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: VENDEDORES */}
      {tab === 'users' && (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateVendor}
            className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-4 space-y-3 shadow-sm"
          >
            <h3 className="font-bold text-sm flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-neutral-700 dark:text-neutral-300" />
              Registrar nuevo vendedor
            </h3>
            <div className="grid sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                placeholder="Nombre completo"
                value={newVendorName}
                onChange={(e) => setNewVendorName(e.target.value)}
                className="px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm"
              />
              <input
                type="email"
                required
                placeholder="correo@vendedor.com"
                value={newVendorEmail}
                onChange={(e) => setNewVendorEmail(e.target.value)}
                className="px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm"
              />
              <label className="flex items-center gap-2 text-xs sm:text-sm px-2">
                <input
                  type="checkbox"
                  checked={newVendorCanCount}
                  onChange={(e) => setNewVendorCanCount(e.target.checked)}
                  className="rounded accent-neutral-900 dark:accent-neutral-100 w-4 h-4"
                />
                Permitir conteo por denominación
              </label>
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-neutral-900 text-xs sm:text-sm font-semibold"
            >
              Crear y enviar código temporal (4 dígitos)
            </button>
          </form>

          <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-x-auto shadow-sm">
            <table className="w-full text-xs sm:text-sm text-left">
              <thead className="bg-neutral-50 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400">
                <tr>
                  <th className="px-4 py-3">Nombre</th>
                  <th className="px-4 py-3">Correo</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3 text-center">Conteo Dinero</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {users
                  .filter((u) => u.role === 'VENDOR')
                  .map((u) => (
                    <tr key={u.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                      <td className="px-4 py-3 font-semibold">{u.name}</td>
                      <td className="px-4 py-3 text-neutral-600 dark:text-neutral-400">{u.email}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                            u.active
                              ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                              : 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
                          }`}
                        >
                          {u.active ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="text-xs font-medium">
                          {u.canCountCash ? 'Permitido' : 'No'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditVendor(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 text-xs font-semibold hover:bg-neutral-200 dark:hover:bg-neutral-700"
                          >
                            <Pencil className="w-3.5 h-3.5" /> Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResendCode(u.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800"
                          >
                            <RefreshCw className="w-3.5 h-3.5" /> Código
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: PRODUCTOS */}
      {tab === 'products' && (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateProduct}
            className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-4 grid sm:grid-cols-4 gap-3 shadow-sm"
          >
            <input
              type="text"
              required
              placeholder="Nombre del producto"
              value={newProdName}
              onChange={(e) => setNewProdName(e.target.value)}
              className="px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm"
            />
            <input
              type="text"
              inputMode="numeric"
              required
              placeholder="Precio empresa (ej. 12.550)"
              value={newProdPrice}
              onChange={(e) => setNewProdPrice(formatThousands(e.target.value))}
              className="px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm font-mono"
            />
            <input
              type="text"
              inputMode="numeric"
              required
              placeholder="Comisión (ej. 1.950)"
              value={newProdComm}
              onChange={(e) => setNewProdComm(formatThousands(e.target.value))}
              className="px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm font-mono"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-neutral-900 text-sm font-semibold flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Agregar
            </button>
          </form>

          <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-x-auto shadow-sm">
            <div className="px-4 py-3 bg-neutral-50 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm">Precios y Comisiones</h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Actualizar precios solo aplica a liquidaciones nuevas; las fechas anteriores conservan su valor histórico.
                </p>
              </div>
              <button
                type="button"
                disabled={savingPrices}
                onClick={handleBatchUpdatePrices}
                className="px-4 py-2 rounded-xl bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-neutral-900 text-xs sm:text-sm font-semibold flex items-center gap-1.5 disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {savingPrices ? 'Actualizando...' : 'Actualizar precios'}
              </button>
            </div>
            <table className="w-full text-xs sm:text-sm text-left">
              <thead className="bg-neutral-50 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400">
                <tr>
                  <th className="px-4 py-3">Producto</th>
                  <th className="px-4 py-3">Precio Empresa</th>
                  <th className="px-4 py-3">Comisión</th>
                  <th className="px-4 py-3 text-center">Activo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {products.map((p) => {
                  const draft = productDrafts[p.id] || {
                    price: formatThousands(p.price),
                    commission: formatThousands(p.commission),
                  };
                  return (
                    <tr key={p.id}>
                      <td className="px-4 py-2.5 font-semibold">{p.name}</td>
                      <td className="px-4 py-2.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={draft.price}
                          onChange={(e) =>
                            setProductDrafts((prev) => ({
                              ...prev,
                              [p.id]: { ...draft, price: formatThousands(e.target.value) },
                            }))
                          }
                          className="w-28 px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-mono text-right"
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={draft.commission}
                          onChange={(e) =>
                            setProductDrafts((prev) => ({
                              ...prev,
                              [p.id]: { ...draft, commission: formatThousands(e.target.value) },
                            }))
                          }
                          className="w-28 px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-mono text-right"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={p.active}
                          onChange={() => handleToggleProductActive(p)}
                          className="w-4 h-4 accent-neutral-900 dark:accent-neutral-100 cursor-pointer"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: IPS BLOQUEADAS */}
      {tab === 'ips' && (
        <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden shadow-sm">
          <div className="px-4 py-3 bg-neutral-50 dark:bg-neutral-800/60 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
            <span className="font-semibold text-sm">
              IPs bloqueadas (5 intentos fallidos = 10 min)
            </span>
            <button
              type="button"
              onClick={() => loadIpBlocks()}
              className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 hover:underline flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Actualizar
            </button>
          </div>
          {ipBlocks.length === 0 ? (
            <div className="p-8 text-center text-neutral-400 text-sm">
              No hay IPs bloqueadas en este momento.
            </div>
          ) : (
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {ipBlocks.map((b) => (
                <div key={b.id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-mono font-bold">{b.ip}</div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400">
                      Intentos fallidos: {b.failedAttempts} · Tiempo restante:{' '}
                      {Math.ceil(b.remainingSeconds / 60)} min
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUnblockIp(b.id)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Unlock className="w-3.5 h-3.5" /> Desbloquear
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal: Editar / Inactivar vendedor seleccionado */}
      {editingVendor && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleSaveVendorEdit}
            className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
              <h3 className="font-bold">Editar Vendedor</h3>
              <button
                type="button"
                onClick={() => setEditingVendor(null)}
                className="text-neutral-400 hover:text-neutral-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Nombre completo</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Correo electrónico</label>
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-sm pt-1">
                <input
                  type="checkbox"
                  checked={editCanCount}
                  onChange={(e) => setEditCanCount(e.target.checked)}
                  className="w-4 h-4 accent-neutral-900 dark:accent-neutral-100"
                />
                Permitir conteo de dinero por denominación
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={editActive}
                  onChange={(e) => setEditActive(e.target.checked)}
                  className="w-4 h-4 accent-neutral-900 dark:accent-neutral-100"
                />
                Vendedor activo (desmarcar para inactivar)
              </label>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingVendor(null)}
                className="flex-1 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 text-sm font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-neutral-900 text-sm font-semibold"
              >
                Guardar cambios
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
