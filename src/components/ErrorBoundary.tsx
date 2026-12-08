import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Terjadi kesalahan pada aplikasi.',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      if (
        this.state.message.includes('Missing or insufficient permissions') ||
        this.state.message.includes('permission-denied')
      ) {
        friendly =
          'Akses data ditolak oleh aturan keamanan. Pastikan akun Anda terdaftar dan aktif oleh Control Tower Lead.';
      } else if (this.state.message.trim().startsWith('{')) {
        friendly = 'Terjadi kesalahan saat memuat data aplikasi. Silakan muat ulang halaman.';
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
          <div className="max-w-md w-full rounded-2xl bg-white border border-slate-200 p-6">
            <div className="flex items-center gap-3 text-[#C83232]">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-lg font-bold text-slate-900">Kendala Sistem</h2>
            </div>
            <p className="mt-3 text-sm text-slate-600 leading-relaxed break-words">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#0F3D4C] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0A2C37] transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
