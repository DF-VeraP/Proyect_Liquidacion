import React, { useCallback, useEffect, useState } from 'react';
import { LogOut, UserCircle, Sun, Moon } from 'lucide-react';
import { apiRequest, getStoredToken, setStoredToken } from './lib/api';
import { localDb } from './lib/db';
import { User } from './types';
import { LoginView } from './components/LoginView';
import { ForceChangePasswordView } from './components/ForceChangePasswordView';
import { VendorPanel } from './components/VendorPanel';
import { AdminPanel } from './components/AdminPanel';
import { ProfileView } from './components/ProfileView';
import { Toast, ToastMessage } from './components/Toast';

const INACTIVITY_LIMIT_MS = 30 * 60 * 1000; // 30 minutos

export default function App() {
  const [user, setUser] = useState<User | null>(() => {
    const raw = localStorage.getItem('liq_user');
    try {
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  });

  const [view, setView] = useState<'main' | 'profile'>('main');
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Modo claro por defecto
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    return localStorage.getItem('liq_theme') === 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('liq_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('liq_theme', 'light');
    }
  }, [darkMode]);

  const showToast = useCallback(
    (text: string, type: 'success' | 'error' = 'success', durationMs = 1400) => {
      setToast({ id: Date.now(), text, type, durationMs });
    },
    []
  );

  const handleLogout = useCallback(
    async (reason?: string) => {
      setStoredToken(null);
      localStorage.removeItem('liq_user');
      try {
        await localDb.liquidations.clear();
      } catch {
        // ignore
      }
      setUser(null);
      setView('main');
      if (reason) {
        showToast(reason, 'error', 2500);
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (!user) return;
    let timer: ReturnType<typeof setTimeout>;
    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        handleLogout('Sesión cerrada automáticamente por 30 min de inactividad.');
      }, INACTIVITY_LIMIT_MS);
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [user, handleLogout]);

  useEffect(() => {
    if (!getStoredToken() || !navigator.onLine) return;
    apiRequest<{ user: User }>('/auth/me')
      .then((res) => {
        setUser(res.user);
        localStorage.setItem('liq_user', JSON.stringify(res.user));
      })
      .catch((err) => {
        if (err.status === 401) {
          handleLogout();
        }
      });
  }, [handleLogout]);

  if (!user) {
    return (
      <>
        <LoginView
          onLoginSuccess={(u) => {
            setUser(u);
            setView('main');
          }}
        />
        <Toast toast={toast} onClose={() => setToast(null)} />
      </>
    );
  }

  if (user.mustChangePassword) {
    return (
      <>
        <ForceChangePasswordView
          user={user}
          onPasswordChanged={(updated) => setUser(updated)}
          onLogout={() => handleLogout()}
        />
        <Toast toast={toast} onClose={() => setToast(null)} />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-100 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 transition-colors">
      <header className="bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 sticky top-0 z-30 mb-4">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 py-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-bold text-base sm:text-lg leading-tight truncate text-neutral-900 dark:text-neutral-100">
              Liquidación Diaria
            </h1>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
              {user.name} · {user.role === 'ADMIN' ? 'Administrador' : 'Vendedor'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              className="p-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition"
              title={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setView(view === 'profile' ? 'main' : 'profile')}
              className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                view === 'profile'
                  ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                  : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700'
              }`}
              title="Mis datos personales"
            >
              <UserCircle className="w-4 h-4" />
              <span className="hidden sm:inline">Mi Perfil</span>
            </button>

            <button
              type="button"
              onClick={() => handleLogout()}
              className="p-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-red-600 hover:text-white transition"
              title="Cerrar sesión"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="px-2.5 sm:px-4">
        {view === 'profile' ? (
          <ProfileView
            user={user}
            onUserUpdated={(u) => {
              setUser(u);
              showToast('Datos personales actualizados');
            }}
          />
        ) : user.role === 'ADMIN' ? (
          <AdminPanel onToast={showToast} />
        ) : (
          <VendorPanel key={user.id} user={user} onToast={showToast} />
        )}
      </main>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
