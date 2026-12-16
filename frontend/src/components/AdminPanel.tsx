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
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatCOP, getCurrentMonthISO } from '../lib/format';
import { IpBlockRecord, LiquidationRecord, Product, User } from '../types';

export const AdminPanel: React.FC = () => {
  const [tab, setTab] = useState<'summary' | 'users' | 'products' | 'ips'>('summary');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Datos
  const [users, setUsers] = useState<User[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [ipBlocks, setIpBlocks] = useState<IpBlockRecord[]>([]);
  const [liquidations, setLiquidations] = useState<LiquidationRecord[]>([]);

  // Filtros resumen
  const [month, setMonth] = useState(getCurrentMonthISO());
  const [filterUserId, setFilterUserId] = useState('');

  // Form nuevo vendedor
  const [newVendorName, setNewVendorName] = useState('');
  const [newVendorEmail, setNewVendorEmail] = useState('');
  const [newVendorCanCount, setNewVendorCanCount] = useState(false);

  // Form nuevo producto
  const [newProdName, setNewProdName] = useState('');
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdComm, setNewProdComm] = useState('');

  function clearAlerts() {
    setMessage(null);
    setError(null);
  }

  async function loadUsers() {
    const data = await apiRequest<{ users: User[] }>('/admin/users');
    setUsers(data.users);
  }

  async function loadProducts() {
    const data = await apiRequest<{ products: Product[] }>('/products?all=true');
    setProducts(data.products);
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
    clearAlerts();
    try {
      const res = await apiRequest<{ message: string }>('/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          name: newVendorName,
          email: newVendorEmail,
          canCountCash: newVendorCanCount,
        }),
      });
      setMessage(res.message);
      setNewVendorName('');
      setNewVendorEmail('');
      setNewVendorCanCount(false);
      await loadUsers();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function toggleUserField(u: User, field: 'canCountCash' | 'active') {
    clearAlerts();
    try {
      await apiRequest(`/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ [field]: !u[field] }),
      });
      await loadUsers();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleResendCode(userId: string) {
    clearAlerts();
    try {
      const res = await apiRequest<{ message: string }>(`/admin/users/${userId}/resend-code`, {
        method: 'POST',
      });
      setMessage(res.message);
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    clearAlerts();
    try {
      await apiRequest('/products', {
        method: 'POST',
        body: JSON.stringify({
          name: newProdName,
          price: Number(newProdPrice),
          commission: Number(newProdComm),
        }),
      });
      setMessage('Producto creado.');
      setNewProdName('');
      setNewProdPrice('');
      setNewProdComm('');
      await loadProducts();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleUpdateProduct(p: Product, patch: Partial<Product>) {
    clearAlerts();
    try {
      await apiRequest(`/products/${p.id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      await loadProducts();
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleUnblockIp(id: string) {
    clearAlerts();
    try {
      await apiRequest(`/admin/ip-blocks/${id}`, { method: 'DELETE' });
      setMessage('IP desbloqueada.');
      await loadIpBlocks();
    } catch (err: any) {
      setError(err.message);
    }
  }

  const totalLiquidado = liquidations.reduce((s, l) => s + l.totalAmount, 0);
  const totalComisiones = liquidations.reduce((s, l) => s + l.totalCommission, 0);

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-4 pb-16">
      {/* Navegación Admin */}
      <div className="flex flex-wrap gap-2 mb-5">
        {[
          { id: 'summary', label: 'Resumen', icon: BarChart3 },
          { id: 'users', label: 'Vendedores', icon: Users },
          { id: 'products', label: 'Productos', icon: Package },
          { id: 'ips', label: `IPs Bloqueadas (${ipBlocks.length})`, icon: ShieldBan },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                clearAlerts();
                setTab(t.id as any);
              }}
              className={`px-3.5 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 transition ${
                tab === t.id
                  ? 'bg-teal-700 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {message && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          {message}
        </div>
      )}
      {error && (
        <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
          {error}
        </div>
      )}

      {/* TAB: RESUMEN */}
      {tab === 'summary' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3 items-center justify-between">
            <div className="flex flex-wrap gap-3 items-center">
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
              />
              <select
                value={filterUserId}
                onChange={(e) => setFilterUserId(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm bg-white"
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
            <div className="bg-teal-700 text-white rounded-2xl p-4">
              <div className="text-xs uppercase text-teal-100">Total a Liquidar</div>
              <div className="text-2xl font-bold mt-1">{formatCOP(totalLiquidado)}</div>
            </div>
            <div className="bg-emerald-600 text-white rounded-2xl p-4">
              <div className="text-xs uppercase text-emerald-100">Total Comisiones</div>
              <div className="text-2xl font-bold mt-1">{formatCOP(totalComisiones)}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs uppercase text-slate-500">Liquidaciones</div>
              <div className="text-2xl font-bold text-slate-900 mt-1">{liquidations.length}</div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3">Fecha</th>
                  <th className="px-4 py-3">Vendedor</th>
                  <th className="px-4 py-3 text-right">Total Liquidar</th>
                  <th className="px-4 py-3 text-right">Comisión</th>
                  <th className="px-4 py-3 text-right">Efectivo</th>
                  <th className="px-4 py-3 text-right">Cuadre</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {liquidations.map((l) => (
                  <tr key={l.id || l.clientId} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium">{l.date}</td>
                    <td className="px-4 py-3">{l.user?.name || '-'}</td>
                    <td className="px-4 py-3 text-right font-bold text-teal-700">
                      {formatCOP(l.totalAmount)}
                    </td>
                    <td className="px-4 py-3 text-right text-emerald-700">
                      {formatCOP(l.totalCommission)}
                    </td>
                    <td className="px-4 py-3 text-right">{formatCOP(l.totalCash)}</td>
                    <td className="px-4 py-3 text-right font-semibold">{formatCOP(l.cashDifference)}</td>
                  </tr>
                ))}
                {liquidations.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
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
            className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3"
          >
            <h3 className="font-bold text-slate-800 flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-teal-600" />
              Registrar nuevo vendedor
            </h3>
            <div className="grid sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                placeholder="Nombre completo"
                value={newVendorName}
                onChange={(e) => setNewVendorName(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="email"
                required
                placeholder="correo@vendedor.com"
                value={newVendorEmail}
                onChange={(e) => setNewVendorEmail(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <label className="flex items-center gap-2 text-sm text-slate-700 px-2">
                <input
                  type="checkbox"
                  checked={newVendorCanCount}
                  onChange={(e) => setNewVendorCanCount(e.target.checked)}
                  className="rounded text-teal-600"
                />
                Permitir conteo por denominación
              </label>
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold"
            >
              Crear y enviar código temporal (4 dígitos)
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3">Nombre</th>
                  <th className="px-4 py-3">Correo</th>
                  <th className="px-4 py-3">Rol</th>
                  <th className="px-4 py-3 text-center">Conteo Dinero</th>
                  <th className="px-4 py-3 text-center">Activo</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-medium">{u.name}</td>
                    <td className="px-4 py-3 text-slate-600">{u.email}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                          u.role === 'ADMIN'
                            ? 'bg-purple-100 text-purple-800'
                            : 'bg-teal-100 text-teal-800'
                        }`}
                      >
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      {u.role === 'VENDOR' ? (
                        <input
                          type="checkbox"
                          checked={u.canCountCash}
                          onChange={() => toggleUserField(u, 'canCountCash')}
                          className="w-4 h-4 accent-teal-600 cursor-pointer"
                        />
                      ) : (
                        <span className="text-xs text-slate-400">Siempre</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {u.role === 'VENDOR' ? (
                        <input
                          type="checkbox"
                          checked={Boolean(u.active)}
                          onChange={() => toggleUserField(u, 'active')}
                          className="w-4 h-4 accent-teal-600 cursor-pointer"
                        />
                      ) : (
                        <span className="text-xs text-slate-400">Sí</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {u.role === 'VENDOR' && (
                        <button
                          type="button"
                          onClick={() => handleResendCode(u.id)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Reenviar código
                        </button>
                      )}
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
            className="bg-white rounded-2xl border border-slate-200 p-4 grid sm:grid-cols-4 gap-3"
          >
            <input
              type="text"
              required
              placeholder="Nombre del producto"
              value={newProdName}
              onChange={(e) => setNewProdName(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <input
              type="number"
              required
              min={0}
              placeholder="Precio empresa ($)"
              value={newProdPrice}
              onChange={(e) => setNewProdPrice(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <input
              type="number"
              required
              min={0}
              placeholder="Comisión ($)"
              value={newProdComm}
              onChange={(e) => setNewProdComm(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Agregar
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3">Producto</th>
                  <th className="px-4 py-3">Precio Empresa</th>
                  <th className="px-4 py-3">Comisión</th>
                  <th className="px-4 py-3 text-center">Activo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5 font-semibold">{p.name}</td>
                    <td className="px-4 py-2.5">
                      <input
                        type="number"
                        defaultValue={p.price}
                        onBlur={(e) => {
                          const val = Number(e.target.value);
                          if (val !== p.price) handleUpdateProduct(p, { price: val });
                        }}
                        className="w-28 px-2 py-1 rounded-lg border border-slate-300"
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <input
                        type="number"
                        defaultValue={p.commission}
                        onBlur={(e) => {
                          const val = Number(e.target.value);
                          if (val !== p.commission) handleUpdateProduct(p, { commission: val });
                        }}
                        className="w-28 px-2 py-1 rounded-lg border border-slate-300"
                      />
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={p.active}
                        onChange={() => handleUpdateProduct(p, { active: !p.active })}
                        className="w-4 h-4 accent-teal-600 cursor-pointer"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: IPS BLOQUEADAS */}
      {tab === 'ips' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="font-semibold text-sm text-slate-800">
              IPs bloqueadas (5 intentos fallidos = 10 min)
            </span>
            <button
              type="button"
              onClick={() => loadIpBlocks()}
              className="text-xs font-semibold text-teal-700 hover:underline flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Actualizar
            </button>
          </div>
          {ipBlocks.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-sm">
              No hay IPs bloqueadas en este momento.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {ipBlocks.map((b) => (
                <div key={b.id} className="p-4 flex items-center justify-between">
                  <div>
                    <div className="font-mono font-bold text-slate-900">{b.ip}</div>
                    <div className="text-xs text-slate-500">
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
    </div>
  );
};
