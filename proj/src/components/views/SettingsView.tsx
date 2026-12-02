import React, { useState } from 'react';
import { Languages, Palette, SlidersHorizontal, ShieldAlert, Moon, Sun, Trash2, CheckCircle2, Download, RefreshCw, Coins, Database } from 'lucide-react';
import { User, ActiveTab } from '../../types';
import { ConfirmModal } from '../ConfirmModal';
import { CurrencyPicker } from '../CurrencyPicker';
import { useCurrency } from '../../context/CurrencyContext';
import { LANGS, setLang, useLang } from '../../lib/i18n';

interface SettingsViewProps {
  user: User;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  onSeedDemoData?: () => Promise<void>;
  onClearData: () => Promise<void>;
  onDeleteAccount?: () => Promise<void>;
  onUpdateUserSettings?: (settings: Partial<User>) => Promise<void>;
  setActiveTab?: (tab: ActiveTab) => void;
}

const CATEGORIES = ['Food', 'Transportation', 'Education', 'Shopping', 'Entertainment', 'Personal', 'Mobile/Internet', 'Other'];
const PAYMENTS = ['Cash', 'Debit Card', 'D17', 'Flouci', 'Bank Transfer'];

const readFlag = (key: string, fallback: boolean) => {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
};

const Card: React.FC<{ icon: React.ElementType; title: string; children: React.ReactNode; danger?: boolean }> = ({ icon: Icon, title, children, danger }) => (
  <section className={`glass-panel rounded-3xl p-6 space-y-5 ${danger ? 'border-rose-500/30' : ''}`}>
    <h3 className="flex items-center gap-3 text-xl font-bold text-white light:text-slate-900">
      <span className={`w-11 h-11 rounded-2xl flex items-center justify-center ${danger ? 'bg-rose-500/15 text-rose-400' : 'bg-[#14b8a6]/15 text-[#5eead4] light:text-[#0f766e]'}`}>
        <Icon className="w-6 h-6" />
      </span>
      <span>{title}</span>
    </h3>
    {children}
  </section>
);

const Switch: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string }> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={`relative w-14 h-8 rounded-full shrink-0 transition-colors cursor-pointer ${checked ? 'bg-[#14a394]' : 'bg-white/20 light:bg-slate-300'}`}
  >
    <span className={`absolute top-1 start-1 w-6 h-6 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-6 rtl:-translate-x-6' : ''}`} />
  </button>
);

const Row: React.FC<{ title: string; hint?: string; children: React.ReactNode }> = ({ title, hint, children }) => (
  <div className="flex items-center justify-between gap-4">
    <div className="min-w-0">
      <p className="text-base font-semibold text-white light:text-slate-900">{title}</p>
      {hint && <p className="text-sm text-[#9db3b2] light:text-slate-500">{hint}</p>}
    </div>
    {children}
  </div>
);

const selectCls =
  'bg-[#15262b] light:bg-slate-100 border-2 border-white/10 light:border-slate-200 focus:border-[#2dd4bf] rounded-xl px-4 py-2.5 text-base font-semibold text-white light:text-slate-900 focus:outline-none cursor-pointer';

export const SettingsView: React.FC<SettingsViewProps> = ({ user, theme, toggleTheme, onClearData, onDeleteAccount, onUpdateUserSettings, setActiveTab }) => {
  const lang = useLang();
  const { refreshRates, isLoading: ratesLoading, rateSource, lastUpdated } = useCurrency();

  const [msg, setMsg] = useState<string | null>(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [showDeleteAccConfirm, setShowDeleteAccConfirm] = useState(false);
  const [busy, setBusy] = useState<'clear' | 'delete' | null>(null);

  const [defaultCategory, setDefaultCategory] = useState<string>(user.default_category || 'Food');
  const [defaultPayment, setDefaultPayment] = useState<string>(() => {
    try { return localStorage.getItem('masroufi_default_payment') || 'Cash'; } catch { return 'Cash'; }
  });
  const [rollover, setRollover] = useState<boolean>(!!user.budget_rollover_enabled);
  const [showCharts, setShowCharts] = useState<boolean>(() => readFlag('masroufi_dashboard_detail', true));

  const flash = (text: string) => {
    setMsg(text);
    setTimeout(() => setMsg(null), 2500);
  };

  const saveSetting = async (settings: Partial<User>) => {
    try {
      if (onUpdateUserSettings) await onUpdateUserSettings(settings);
      flash('Saved');
    } catch (err: any) {
      alert(err.message || 'Failed to update profile');
    }
  };

  const confirmClear = async () => {
    setShowClearConfirm(false);
    try {
      setBusy('clear');
      await onClearData();
      flash('All expense records cleared.');
    } catch (err: any) {
      alert(err.message || 'Failed to clear data');
    } finally {
      setBusy(null);
    }
  };

  const confirmDelete = async () => {
    setShowDeleteAccConfirm(false);
    if (!onDeleteAccount) return;
    try {
      setBusy('delete');
      await onDeleteAccount();
    } catch (err: any) {
      alert(err.message || 'Failed to delete account');
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300 max-w-2xl mx-auto">
      <h2 className="text-2xl font-bold text-white light:text-slate-900">Application Settings</h2>

      {msg && (
        <div role="status" className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 light:text-emerald-700 light:bg-emerald-50 text-base flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{msg}</span>
        </div>
      )}

      {/* Language */}
      <Card icon={Languages} title="Language">
        <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label="Language">
          {LANGS.map((l) => (
            <button
              key={l.code}
              type="button"
              role="radio"
              aria-checked={lang === l.code}
              onClick={() => setLang(l.code)}
              data-no-i18n
              className={`py-3.5 rounded-2xl border-2 text-lg font-bold transition-colors cursor-pointer ${
                lang === l.code
                  ? 'border-[#2dd4bf] bg-[#14b8a6]/15 text-[#5eead4] light:text-[#0f766e] light:bg-teal-50'
                  : 'border-white/10 light:border-slate-200 text-[#cfe3e1] light:text-slate-700 hover:border-white/30'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </Card>

      {/* Currency */}
      <Card icon={Coins} title="Currency">
        <CurrencyPicker variant="field" />
        <p className="text-sm text-[#9db3b2] light:text-slate-500">All financial summaries, graphs, budgets, and savings goals convert automatically.</p>
        <div className="flex items-center justify-between gap-3 flex-wrap text-sm">
          <span className="flex items-center gap-2 text-[#9db3b2] light:text-slate-600">
            <i className={`w-2.5 h-2.5 rounded-full inline-block ${rateSource === 'live' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            <span>{rateSource === 'live' ? 'Live Rates Active' : 'Cached Bank Rates'}</span>
            {lastUpdated && <span>· {lastUpdated}</span>}
          </span>
          <button
            type="button"
            onClick={() => refreshRates()}
            disabled={ratesLoading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-white/15 light:border-slate-300 text-[#cfe3e1] light:text-slate-700 hover:border-[#2dd4bf] font-semibold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${ratesLoading ? 'animate-spin' : ''}`} />
            <span>Sync Rates</span>
          </button>
        </div>
      </Card>

      {/* Appearance */}
      <Card icon={Palette} title="Appearance">
        <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Appearance">
          {([['dark', Moon, 'Dark'], ['light', Sun, 'Light']] as const).map(([value, Icon, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={theme === value}
              onClick={() => theme !== value && toggleTheme()}
              className={`flex items-center justify-center gap-3 py-3.5 rounded-2xl border-2 text-lg font-bold transition-colors cursor-pointer ${
                theme === value
                  ? 'border-[#2dd4bf] bg-[#14b8a6]/15 text-[#5eead4] light:text-[#0f766e] light:bg-teal-50'
                  : 'border-white/10 light:border-slate-200 text-[#cfe3e1] light:text-slate-700 hover:border-white/30'
              }`}
            >
              <Icon className="w-6 h-6" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </Card>

      {/* Preferences */}
      <Card icon={SlidersHorizontal} title="Preferences">
        <Row title="Default Expense Category">
          <select
            value={defaultCategory}
            onChange={(e) => {
              setDefaultCategory(e.target.value);
              saveSetting({ default_category: e.target.value });
            }}
            className={selectCls}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </Row>
        <Row title="Default payment method">
          <select
            value={defaultPayment}
            onChange={(e) => {
              setDefaultPayment(e.target.value);
              try { localStorage.setItem('masroufi_default_payment', e.target.value); } catch {}
              flash('Saved');
            }}
            className={selectCls}
          >
            {PAYMENTS.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </Row>
        <Row title="Carry over unspent budget" hint="Money left from last month is added to this month.">
          <Switch
            checked={rollover}
            label="Carry over unspent budget"
            onChange={(v) => {
              setRollover(v);
              saveSetting({ budget_rollover_enabled: v });
            }}
          />
        </Row>
        <Row title="Show charts and insights on the dashboard">
          <Switch
            checked={showCharts}
            label="Show charts and insights on the dashboard"
            onChange={(v) => {
              setShowCharts(v);
              try { localStorage.setItem('masroufi_dashboard_detail', v ? '1' : '0'); } catch {}
              flash('Saved');
            }}
          />
        </Row>
      </Card>

      {/* Data */}
      <Card icon={Database} title="My data">
        <div className="flex flex-wrap gap-3">
          {setActiveTab && (
            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl border-2 border-white/15 light:border-slate-300 text-base font-semibold text-[#cfe3e1] light:text-slate-700 hover:border-[#2dd4bf] cursor-pointer"
            >
              <Download className="w-5 h-5" />
              <span>Download my data</span>
            </button>
          )}
        </div>
      </Card>

      {/* Danger zone */}
      <Card icon={ShieldAlert} title="Danger Zone" danger>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setShowClearConfirm(true)}
            disabled={busy !== null}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl border-2 border-rose-500/40 text-rose-400 light:text-rose-600 text-base font-semibold hover:bg-rose-500/10 cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-5 h-5" />
            <span>Clear Expense Records</span>
          </button>
          <button
            type="button"
            onClick={() => setShowDeleteAccConfirm(true)}
            disabled={busy !== null}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white text-base font-semibold cursor-pointer disabled:opacity-50"
          >
            <ShieldAlert className="w-5 h-5" />
            <span>{busy === 'delete' ? 'Deleting Account...' : 'Delete Account'}</span>
          </button>
        </div>
      </Card>

      <ConfirmModal
        isOpen={showClearConfirm}
        title="Clear All Expenses"
        message="Are you sure you want to delete all recorded expenses associated with your account? This action cannot be undone."
        confirmLabel="Clear Data"
        onConfirm={confirmClear}
        onCancel={() => setShowClearConfirm(false)}
      />
      <ConfirmModal
        isOpen={showDeleteAccConfirm}
        title="Delete Account Permanently"
        message="Are you sure you want to delete your entire account along with all budgets, goals, limits, and expense history? This action is IRREVERSIBLE."
        confirmLabel="Permanently Delete Account"
        onConfirm={confirmDelete}
        onCancel={() => setShowDeleteAccConfirm(false)}
      />
    </div>
  );
};
