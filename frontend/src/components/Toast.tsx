import React, { useEffect } from 'react';

export interface ToastMessage {
  id: number;
  text: string;
  type?: 'success' | 'error';
  durationMs?: number;
}

interface Props {
  toast: ToastMessage | null;
  onClose: () => void;
}

export const Toast: React.FC<Props> = ({ toast, onClose }) => {
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(onClose, toast.durationMs ?? 1400);
    return () => clearTimeout(timer);
  }, [toast, onClose]);

  if (!toast) return null;

  const isError = toast.type === 'error';

  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 w-full max-w-sm pointer-events-none">
      <div
        className={`px-4 py-3 rounded-2xl shadow-xl text-sm font-semibold text-center border ${
          isError
            ? 'bg-red-600 text-white border-red-500'
            : 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 border-neutral-700 dark:border-neutral-300'
        }`}
      >
        {toast.text}
      </div>
    </div>
  );
};
