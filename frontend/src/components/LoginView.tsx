import React, { useEffect, useState } from 'react';
import { X, Eye, EyeOff } from 'lucide-react';
import { apiRequest, setStoredToken } from '../lib/api';
import { User } from '../types';

interface Props {
  onLoginSuccess: (user: User) => void;
}

export const LoginView: React.FC<Props> = ({ onLoginSuccess }) => {
  const [showIntro, setShowIntro] = useState(true);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Modal Olvidé mi contraseña
  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number>(0);

  useEffect(() => {
    const timer = setTimeout(() => setShowIntro(false), 1650);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => {
      setCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await apiRequest<{ token: string; user: User }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setStoredToken(data.token);
      localStorage.setItem('liq_user', JSON.stringify(data.user));
      onLoginSuccess(data.user);
    } catch (err: any) {
      setError(err.message || 'No se pudo iniciar sesión');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);
    setForgotLoading(true);
    try {
      const data = await apiRequest<{ message: string; expiresInSeconds: number }>(
        '/auth/forgot-password',
        {
          method: 'POST',
          body: JSON.stringify({ email: forgotEmail }),
        }
      );
      setForgotSuccess(data.message);
      setCountdown(data.expiresInSeconds || 55);
      setEmail(forgotEmail);
    } catch (err: any) {
      setForgotError(err.message || 'No se pudo procesar la solicitud');
    } finally {
      setForgotLoading(false);
    }
  }

  // Entrada progresiva minimalista y elegante
  if (showIntro) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-100 dark:bg-neutral-950 p-6 text-neutral-900 dark:text-neutral-100">
        <div className="max-w-xs w-full text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 mx-auto flex items-center justify-center font-bold text-lg tracking-tight">
            LD
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-bold tracking-tight">Liquidación Diaria</h1>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Iniciando espacio de trabajo...
            </p>
          </div>
          <div className="w-full h-1 bg-neutral-200 dark:bg-neutral-800 rounded-full overflow-hidden">
            <div className="h-full bg-neutral-900 dark:bg-neutral-100 rounded-full animate-intro-progress" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-neutral-100 dark:bg-neutral-950 p-4 text-neutral-900 dark:text-neutral-100">
      <div className="w-full max-w-4xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl shadow-sm overflow-hidden grid md:grid-cols-2">
        {/* Panel izquierdo (Web escritorio) */}
        <div className="hidden md:flex flex-col justify-between p-10 bg-neutral-900 dark:bg-neutral-950 text-white">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white text-neutral-900 flex items-center justify-center font-bold text-sm">
              LD
            </div>
            <span className="font-semibold text-base">Liquidación Diaria</span>
          </div>

          <div className="space-y-3">
            <h2 className="text-3xl font-bold leading-tight">
              Tus liquidaciones al día, en Web y Android.
            </h2>
            <p className="text-sm text-neutral-400 leading-relaxed">
              Registra entregas, calcula comisiones al instante, cuadra efectivo por denominación y controla tu meta mensual incluso sin internet.
            </p>
          </div>

          <div className="text-xs text-neutral-500 flex items-center gap-4">
            <span>PWA Offline / Online</span>
            <span>·</span>
            <span>Acceso seguro</span>
          </div>
        </div>

        {/* Panel derecho: Formulario Login */}
        <div className="p-6 sm:p-10 flex flex-col justify-center">
          <div className="mb-6">
            <div className="md:hidden w-11 h-11 rounded-2xl bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 flex items-center justify-center font-bold text-sm mb-3">
              LD
            </div>
            <h1 className="text-2xl font-bold">Iniciar sesión</h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
              Ingresa con tu correo y contraseña o código temporal de 4 dígitos
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                Correo electrónico
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="vendedor@empresa.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100 outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                Contraseña o código de 4 dígitos
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-3 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                  title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-neutral-900 font-semibold transition disabled:opacity-60"
            >
              {loading ? 'Ingresando...' : 'Iniciar sesión'}
            </button>
          </form>

          <div className="mt-5 text-center">
            <button
              type="button"
              onClick={() => {
                setForgotEmail(email);
                setForgotError(null);
                setForgotSuccess(null);
                setShowForgot(true);
              }}
              className="text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 underline"
            >
              ¿Olvidaste tu contraseña?
            </button>
          </div>
        </div>
      </div>

      {/* Ventana emergente: Olvidé mi contraseña */}
      {showForgot && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl max-w-md w-full p-6 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setShowForgot(false)}
              className="absolute right-4 top-4 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
            >
              <X className="w-5 h-5" />
            </button>

            <h2 className="text-lg font-bold">Recuperar contraseña</h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
              Digita tu correo registrado. Si existe, recibirás un código temporal de 4 dígitos válido por{' '}
              <strong>55 segundos</strong>.
            </p>

            {forgotError && (
              <div className="mt-3 p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-sm">
                {forgotError}
              </div>
            )}

            {forgotSuccess && (
              <div className="mt-3 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300 text-sm space-y-1">
                <div className="font-medium">{forgotSuccess}</div>
                {countdown > 0 ? (
                  <p className="text-xs font-semibold">Tiempo restante: {countdown}s</p>
                ) : (
                  <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                    El código expiró. Puedes solicitar otro.
                  </p>
                )}
              </div>
            )}

            <form onSubmit={handleForgotSubmit} className="mt-4 space-y-4">
              <input
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder="tucorreo@empresa.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 outline-none"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowForgot(false)}
                  className="flex-1 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 font-medium"
                >
                  Cerrar
                </button>
                <button
                  type="submit"
                  disabled={forgotLoading}
                  className="flex-1 py-2.5 rounded-xl bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 font-semibold disabled:opacity-60"
                >
                  {forgotLoading ? 'Enviando...' : 'Enviar código'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
