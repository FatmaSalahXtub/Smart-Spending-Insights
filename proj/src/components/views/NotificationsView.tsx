import React from 'react';
import { Bell, CheckCheck, Trash2, CheckCircle2 } from 'lucide-react';
import { Notification } from '../../types';
import { getLocale } from '../../lib/i18n';

interface NotificationsViewProps {
  notifications: Notification[];
  onMarkAllRead: () => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  notifications,
  onMarkAllRead,
}) => {
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div className="space-y-6 animate-in fade-in duration-300 max-w-3xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-white light:text-slate-900">Notifications & Alerts</h2>
          <p className="text-sm text-[#9db3b2] light:text-slate-500">
            System activity alerts, budget threshold warnings, and savings updates.
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            onClick={onMarkAllRead}
            className="px-4 py-2 rounded-xl bg-white/10 light:bg-teal-100 hover:bg-white/20 light:hover:bg-teal-200 text-[#5eead4] light:text-teal-700 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" />
            <span>Mark All Read</span>
          </button>
        )}
      </div>

      <div className="space-y-3">
        {notifications.length === 0 ? (
          <div className="glass-panel rounded-3xl p-12 text-center text-[#9db3b2] space-y-2">
            <Bell className="w-10 h-10 text-[#9db3b2]/40 mx-auto" />
            <p className="text-sm font-medium">No alerts available at this time.</p>
          </div>
        ) : (
          notifications.map((n) => (
            <div
              key={n.notification_id}
              className={`p-4 rounded-2xl border transition-colors flex items-start gap-3.5 ${
                !n.is_read
                  ? 'bg-white/10 light:bg-teal-50/80 border-[#2dd4bf]/40 light:border-teal-300 shadow-[0_0_15px_rgba(20,184,166,0.15)]'
                  : 'bg-white/5 light:bg-slate-50 border-white/5 light:border-slate-200'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  !n.is_read ? 'bg-[#0f766e] text-[#ffffff]' : 'bg-white/10 light:bg-slate-200 text-[#9db3b2] light:text-slate-600'
                }`}
              >
                <Bell className="w-4 h-4" />
              </div>

              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-white light:text-slate-900 leading-relaxed">
                  {n.message}
                </p>
                <span className="text-[10px] text-[#9db3b2] light:text-slate-500 mt-1 block">
                  {new Date(n.created_at).toLocaleString(getLocale())}
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
