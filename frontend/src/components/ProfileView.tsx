import React, { useState } from 'react';
import { UserCircle, Mail, Lock, Eye, EyeOff, Save, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { User } from '../types';

interface Props {
  user: User;
  onUserUpdated: (user: User) => void;
}

export const ProfileView: React.FC<Props> = ({ user, onUserUpdated }) => {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    setLoading(true);
    try {
      const payload: any = { name, email };
      if (newPassword.trim()) {
        payload.currentPassword = currentPassword;
        payload.newPassword = newPassword;
      }
      const res = await apiRequest<{ message: string; user: User }>('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      localStorage.setItem('liq_user', JSON.stringify(res.user));
      onUserUpdated(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setMessage(res.message);
    } catch (err: any) {
      setError(err.message || 'No se pudo actualizar tu perfil.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-lg mx-auto bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-5 sm:p-6 shadow-sm space-y-5">
      <div className="flex items-center gap-3 pb-3 border-b border-neutral-100 dark:border-neutral-800">
        <div className="w-11 h-11 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-center">
          <UserCircle className="w-6 h-6" />
        </div>
        <div>
          <h2 className="text-lg font-bold">Mis Datos Personales</h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Actualiza tu nombre, correo electrónico o contraseña
          </p>
        </div>
      </div>

      {message && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-neutral-700 mb-1">Nombre completo</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 focus:ring-2 focus:ring-neutral-900 dark:ring-neutral-100 outline-none"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-neutral-700 mb-1">Correo electrónico</label>
          <div className="relative">
            <Mail className="w-4 h-4 text-neutral-400 absolute left-3 top-3.5" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-neutral-300 focus:ring-2 focus:ring-neutral-900 dark:ring-neutral-100 outline-none"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-neutral-100 space-y-3">
          <p className="text-xs font-semibold text-neutral-500 uppercase">
            Cambiar contraseña (opcional)
          </p>
          <div className="relative">
            <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-3.5" />
            <input
              type={showCurrent ? 'text' : 'password'}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Contraseña actual"
              className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-neutral-300 focus:ring-2 focus:ring-neutral-900 dark:ring-neutral-100 outline-none"
            />
            <button
              type="button"
              onClick={() => setShowCurrent((p) => !p)}
              className="absolute right-3 top-3 text-neutral-400 hover:text-neutral-600"
            >
              {showCurrent ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>

          <div className="relative">
            <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-3.5" />
            <input
              type={showNew ? 'text' : 'password'}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Nueva contraseña (mín. 6 caracteres)"
              className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-neutral-300 focus:ring-2 focus:ring-neutral-900 dark:ring-neutral-100 outline-none"
            />
            <button
              type="button"
              onClick={() => setShowNew((p) => !p)}
              className="absolute right-3 top-3 text-neutral-400 hover:text-neutral-600"
            >
              {showNew ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 rounded-xl bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-neutral-900 font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {loading ? 'Guardando...' : 'Guardar cambios'}
        </button>
      </form>
    </div>
  );
};
