import React, { useEffect, useState } from 'react';
import { LogOut, Shield, Store, UserCircle } from 'lucide-react';
import { apiRequest, getStoredToken, setStoredToken } from './lib/api';
import { User } from './types';
import { LoginView } from './components/LoginView';
import { ForceChangePasswordView } from './components/ForceChangePasswordView';
import { VendorPanel } from './components/VendorPanel';
import { AdminPanel } from './components/AdminPanel';
import { ProfileView } from './components/ProfileView';

export default function App() {
  const [user, setUser] = useState<User | null>(() => {
    const raw = localStorage.getItem('liq_user');
    try {
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  });
  const [mode, setMode] = useState<'admin' | 'vendor' | 'profile'>('admin');

  // Refrescar sesión al abrir si hay conexión (para actualizar permisos como canCountCash)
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
  }, []);

  function handleLogout() {
    setStoredToken(null);
    localStorage.removeItem('liq_user');
    setUser(null);
  }

  if (!user) {
    return <LoginView onLoginSuccess={(u) => setUser(u)} />;
  }

  if (user.mustChangePassword) {
    return (
      <ForceChangePasswordView
        user={user}
        onPasswordChanged={(updated) => setUser(updated)}
        onLogout={handleLogout}
      />
    );
  }

  const showProfile = mode === 'profile';
  const showAdmin = user.role === 'ADMIN' && mode === 'admin';

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-teal-700 text-white shadow-sm sticky top-0 z-30 mb-4">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div>
            <h1 className="font-bold text-lg leading-tight">Liquidación Diaria</h1>
            <p className="text-xs text-teal-100">
              {user.name} · {user.role === 'ADMIN' ? 'Administrador' : 'Vendedor'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {user.role === 'ADMIN' && (
              <button
                type="button"
                onClick={() => setMode(mode === 'admin' ? 'vendor' : 'admin')}
                className="px-3 py-1.5 rounded-lg bg-teal-800 hover:bg-teal-900 text-xs font-semibold flex items-center gap-1.5"
              >
                {mode === 'admin' ? (
                  <>
                    <Store className="w-3.5 h-3.5" /> Modo Vendedor
                  </>
                ) : (
                  <>
                    <Shield className="w-3.5 h-3.5" /> Panel Admin
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                setMode(showProfile ? (user.role === 'ADMIN' ? 'admin' : 'vendor') : 'profile')
              }
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                showProfile ? 'bg-white text-teal-800' : 'bg-teal-800/70 hover:bg-teal-900'
              }`}
              title="Mis datos personales"
            >
              <UserCircle className="w-4 h-4" />
              <span className="hidden sm:inline">Mi Perfil</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="p-2 rounded-lg bg-teal-800/70 hover:bg-teal-900"
              title="Cerrar sesión"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="px-3 sm:px-4">
        {showProfile ? (
          <ProfileView user={user} onUserUpdated={(u) => setUser(u)} />
        ) : showAdmin ? (
          <AdminPanel />
        ) : (
          <VendorPanel user={user} />
        )}
      </main>
    </div>
  );
}
