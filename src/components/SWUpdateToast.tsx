import React, { useEffect, useRef } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

export const SWUpdateToast: React.FC = () => {
  const intervalIdRef = useRef<number | null>(null);
  const visibilityHandlerRef = useRef<(() => void) | null>(null);

  const cleanupListeners = () => {
    if (visibilityHandlerRef.current) {
      document.removeEventListener('visibilitychange', visibilityHandlerRef.current);
      visibilityHandlerRef.current = null;
    }
    if (intervalIdRef.current !== null) {
      window.clearInterval(intervalIdRef.current);
      intervalIdRef.current = null;
    }
  };

  useEffect(() => cleanupListeners, []);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      cleanupListeners();
      const checkUpdate = () => {
        void registration.update().catch(() => undefined);
      };
      const onVisibilityChange = () => {
        if (document.visibilityState === 'visible') {
          checkUpdate();
        }
      };
      visibilityHandlerRef.current = onVisibilityChange;
      document.addEventListener('visibilitychange', onVisibilityChange);
      intervalIdRef.current = window.setInterval(checkUpdate, 60 * 60 * 1000);
    },
  });

  if (!needRefresh) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 left-4 right-4 sm:left-auto sm:right-6 sm:bottom-6 z-50 flex items-center justify-between gap-3 rounded-xl border border-[#0F3D4C]/25 bg-[#0F3D4C] px-4 py-3 text-xs text-white shadow-xl print:hidden"
    >
      <span className="font-semibold">Versi baru tersedia</span>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            void updateServiceWorker(true);
          }}
          className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-[11px] font-bold text-[#0F3D4C] hover:bg-slate-100 transition-colors"
        >
          <RefreshCw className="w-3 h-3" />
          Muat ulang
        </button>
        <button
          type="button"
          onClick={() => setNeedRefresh(false)}
          aria-label="Tutup pemberitahuan versi baru"
          className="rounded-lg p-1 text-slate-200 hover:bg-white/10 hover:text-white transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
