import React, { useEffect, useState } from 'react';
import { Lock, Mail, KeyRound, X, AlertCircle, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { apiRequest, setStoredToken } from '../lib/api';
import { User } from '../types';

interface Props {
  onLoginSuccess: (user: User) => void;
}

export const LoginView: React.FC<Props> = ({ onLoginSuccess }) => {
  // Entrada progresiva web antes de mostrar el login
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
    const timer = setTimeout(() => setShowIntro(false), 1800);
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

  if (showIntro) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-teal-700 via-teal-800 to-slate-900 p-6 text-white">
        <div className="max-w-md w-full text-center space-y-5">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-white/15 backdrop-blur-sm border border-white/20 shadow-lg">
            <KeyRound className="w-8 h-8 text-teal-200" />
          </div>
          <div className="space-y-2">
            <h1 className="text-3xl font-extrabold tracking-tight">Liquidación Diaria</h1>
            <p className="text-sm text-teal-100/90">
              Control de entregas, comisiones, cuadre de caja y metas mensuales en Web y Android.
            </p>
          </div>
          <div className="w-56 h-2 bg-white/20 rounded-full overflow-hidden mx-auto">
            <div className="h-full bg-teal-300 rounded-full animate-intro-progress" />
          </div>
          <p className="text-xs text-teal-200/90">Preparando acceso seguro...</p>
          <button
            type="button"
            onClick={() => setShowIntro(false)}
            className="text-xs text-teal-200 hover:text-white underline"
          >
            Continuar ahora →
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-teal-700 via-teal-800 to-slate-900 p-4">
      <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl overflow-hidden grid md:grid-cols-2">
        {/* Panel izquierdo (Web escritorio) */}
        <div className="hidden md:flex flex-col justify-between p-10 bg-teal-700 text-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
              <KeyRound className="w-5 h-5" />
            </div>
            <span className="font-bold text-lg">Liquidación Diaria</span>
          </div>

          <div className="space-y-3">
            <h2 className="text-3xl font-extrabold leading-tight">
              Tus liquidaciones al día, en Web y Android, incluso sin internet.
            </h2>
            <p className="text-sm text-teal-100 leading-relaxed">
              Registra productos sacados, calcula tus comisiones al instante, realiza el cuadre por denominación y sigue tu meta mensual.
            </p>
          </div>

          <div className="text-xs text-teal-200 flex items-center gap-4">
            <span>• PWA Offline / Online</span>
            <span>• Seguridad SMTP</span>
          </div>
        </div>

        {/* Panel derecho: Formulario Login */}
        <div className="p-6 sm:p-10 flex flex-col justify-center">
          <div className="mb-6">
            <div className="md:hidden inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-teal-600 text-white mb-3">
              <KeyRound className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-bold text-slate-900">Iniciar sesión</h1>
            <p className="text-sm text-slate-500 mt-1">
              Ingresa con tu correo y contraseña o código temporal de 4 dígitos
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Correo electrónico</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3.5" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="vendedor@empresa.com"
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Contraseña o código de 4 dígitos
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3.5" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-3 text-slate-400 hover:text-slate-600"
                  title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold transition disabled:opacity-60"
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
              className="text-sm font-medium text-teal-700 hover:text-teal-800 hover:underline"
            >
              ¿Olvidaste tu contraseña?
            </button>
          </div>
        </div>
      </div>

      {/* Ventana emergente: Olvidé mi contraseña */}
      {showForgot && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setShowForgot(false)}
              className="absolute right-4 top-4 text-slate-400 hover:text-slate-600"
            >
              <X className="w-5 h-5" />
            </button>

            <h2 className="text-lg font-bold text-slate-900">Recuperar contraseña</h2>
            <p className="text-sm text-slate-500 mt-1">
              Digita tu correo registrado. Si existe, recibirás un código temporal de 4 dígitos válido por{' '}
              <strong>55 segundos</strong>.
            </p>

            {forgotError && (
              <div className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
                {forgotError}
              </div>
            )}

            {forgotSuccess && (
              <div className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm space-y-1">
                <div className="flex items-center gap-2 font-medium">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{forgotSuccess}</span>
                </div>
                {countdown > 0 ? (
                  <p className="text-xs font-semibold text-emerald-700">
                    Tiempo restante del código: {countdown}s
                  </p>
                ) : (
                  <p className="text-xs font-semibold text-amber-700">
                    El código ha expirado. Puedes solicitar otro.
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
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-teal-500 outline-none"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowForgot(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-medium hover:bg-slate-50"
                >
                  Cerrar
                </button>
                <button
                  type="submit"
                  disabled={forgotLoading}
                  className="flex-1 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold disabled:opacity-60"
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
