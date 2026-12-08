import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-2 rounded-lg bg-[#E31E24] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#C8191E] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{compact ? 'Install App' : 'Install Aplikasi Android'}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
      >
        <Smartphone className="w-4 h-4 shrink-0 text-[#0B2265]" />
        <span>{compact ? 'Panduan HP' : 'Pasang di HP'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 border border-slate-200 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Pasang Aplikasi Kurir di Layar Utama
            </h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              {isIOS ? (
                <>
                  1. Ketuk tombol <strong>Bagikan (Share)</strong> di Safari.
                  <br />
                  2. Pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.
                </>
              ) : (
                <>
                  1. Buka halaman ini lewat <strong>Google Chrome</strong> di HP Android.
                  <br />
                  2. Ketuk menu titik tiga di kanan atas, lalu pilih{' '}
                  <strong>Tambahkan ke Layar Utama / Install App</strong>.
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-xl bg-[#0B2265] py-2.5 text-sm font-semibold text-white hover:bg-[#071747] transition-colors"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
};
