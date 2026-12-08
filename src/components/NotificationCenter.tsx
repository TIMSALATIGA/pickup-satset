import React, { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, Volume2, VolumeX, X } from 'lucide-react';
import { markNotificationRead } from '../services/firestoreService';
import { NotificationItem } from '../types';

interface NotificationCenterProps {
  notifications: NotificationItem[];
  onSelectPickup?: (pickupId: string) => void;
}

function playNotificationBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1174, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // Ignore autoplay audio blocks until user interaction
  }
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  notifications,
  onSelectPickup,
}) => {
  const [open, setOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const prevUnreadIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  useEffect(() => {
    const currentUnread = notifications.filter((n) => !n.isRead);
    if (!initializedRef.current) {
      prevUnreadIdsRef.current = new Set(currentUnread.map((n) => n.id));
      initializedRef.current = true;
      return;
    }

    const newlyArrived = currentUnread.filter((n) => !prevUnreadIdsRef.current.has(n.id));
    if (newlyArrived.length > 0) {
      if (soundEnabled) {
        playNotificationBeep();
      }
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const latest = newlyArrived[0];
        try {
          new Notification(latest.title, {
            body: latest.message,
            icon: '/pwa-192x192.png',
          });
        } catch {
          // Ignore environments disallowing direct Notification constructor
        }
      }
    }
    prevUnreadIdsRef.current = new Set(currentUnread.map((n) => n.id));
  }, [notifications, soundEnabled]);

  const handleRequestBrowserPush = async () => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      await Notification.requestPermission().catch(() => undefined);
    }
  };

  const handleMarkAllRead = async () => {
    const unread = notifications.filter((n) => !n.isRead).slice(0, 20);
    await Promise.all(unread.map((n) => markNotificationRead(n.id)));
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          void handleRequestBrowserPush();
        }}
        aria-label="Notifikasi Real-Time"
        className="relative inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#C83232] text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-16 md:absolute md:inset-x-auto md:right-0 md:top-12 md:w-96 z-50 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Notifikasi Langsung</h3>
              <p className="text-xs text-slate-500 tabular-nums">{unreadCount} belum dibaca</p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSoundEnabled((s) => !s)}
                title={soundEnabled ? 'Matikan suara alert' : 'Aktifkan suara alert'}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 transition-colors"
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  title="Tandai semua sudah dibaca"
                  className="p-1.5 rounded-lg text-[#0F3D4C] hover:bg-slate-200/70 transition-colors"
                >
                  <CheckCheck className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {notifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Belum ada notifikasi masuk hari ini.
              </div>
            ) : (
              notifications.slice(0, 20).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (!item.isRead) void markNotificationRead(item.id);
                    if (onSelectPickup && item.pickupId) {
                      onSelectPickup(item.pickupId);
                    }
                    setOpen(false);
                  }}
                  className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors ${
                    item.isRead ? 'bg-white' : 'bg-blue-50/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 truncate">
                      {item.title}
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                      {item.createdAt
                        ? item.createdAt.toLocaleTimeString('id-ID', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : ''}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">{item.message}</p>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
