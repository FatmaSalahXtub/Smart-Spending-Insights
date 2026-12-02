import React, { useState } from 'react';
import {
  ReceiptText,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  ChevronUp,
  PlusCircle,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Wallet,
} from 'lucide-react';
import { User, Expense, Budget, SavingsGoal, ActiveTab } from '../../types';
import { formatCurrency } from '../../lib/api';
import { useCurrency } from '../../context/CurrencyContext';
import { BudgetSetupCard } from '../BudgetSetupCard';
import { DashboardDetails } from './DashboardDetails';

interface DashboardViewProps {
  user: User;
  expenses: Expense[];
  budgets: Budget[];
  savingsGoals: SavingsGoal[];
  setActiveTab: (tab: ActiveTab) => void;
  onOpenQuickAdd: () => void;
  onAddExpense?: (expense: Partial<Expense>) => Promise<void> | void;
  onSaveBudget?: (month: string, amount: number) => Promise<void>;
  theme?: 'dark' | 'light';
}

const CAT_COLORS: Record<string, string> = {
  Food: '#14b8a6',
  Transportation: '#3b82f6',
  Education: '#8b5cf6',
  Shopping: '#ec4899',
  Entertainment: '#f59e0b',
  Personal: '#0ea5e9',
  'Mobile/Internet': '#22c55e',
  Other: '#64748b',
};

const pad = (n: number) => String(n).padStart(2, '0');
const sum = (list: Expense[]) => list.reduce((s, e) => s + (Number(e.amount) || 0), 0);

export const DashboardView: React.FC<DashboardViewProps> = (props) => {
  const { user, expenses, budgets, setActiveTab, onOpenQuickAdd, onSaveBudget } = props;
  const { convert, preferredCurrencySymbol } = useCurrency();
  const currency = preferredCurrencySymbol;
  const money = (baseAmount: number) => formatCurrency(convert(baseAmount), currency);

  const [showDetails, setShowDetails] = useState<boolean>(() => {
    try { return localStorage.getItem('masroufi_dashboard_detail') !== '0'; } catch { return true; }
  });
  const toggleDetails = () => {
    setShowDetails((v) => {
      try { localStorage.setItem('masroufi_dashboard_detail', v ? '0' : '1'); } catch {}
      return !v;
    });
  };

  const isFirstVisit = React.useMemo(() => {
    try { return !localStorage.getItem('masroufi_seen_' + user.user_id); } catch { return false; }
  }, [user.user_id]);
  React.useEffect(() => {
    try { localStorage.setItem('masroufi_seen_' + user.user_id, '1'); } catch {}
  }, [user.user_id]);

  // ----- dates (local time) -----
  const now = new Date();
  const monthKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const todayKey = `${monthKey}-${pad(now.getDate())}`;
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthKey = `${prev.getFullYear()}-${pad(prev.getMonth() + 1)}`;
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const weekKey = `${weekStart.getFullYear()}-${pad(weekStart.getMonth() + 1)}-${pad(weekStart.getDate())}`;

  // ----- numbers (base currency, converted only when displayed) -----
  const monthExpenses = expenses.filter((e) => e.date.startsWith(monthKey));
  const spent = sum(monthExpenses);
  const todaySpent = sum(expenses.filter((e) => e.date.slice(0, 10) === todayKey));
  const weekSpent = sum(expenses.filter((e) => e.date.slice(0, 10) >= weekKey && e.date.slice(0, 10) <= todayKey));

  const currentBudget = budgets.find((b) => b.month === monthKey);
  const hasBudget = !!currentBudget;
  let rollover = 0;
  if (user.budget_rollover_enabled) {
    const prevBudget = budgets.find((b) => b.month === prevMonthKey);
    if (prevBudget) {
      rollover = Math.max(0, prevBudget.amount - sum(expenses.filter((e) => e.date.startsWith(prevMonthKey))));
    }
  }
  const effectiveBudget = (currentBudget ? currentBudget.amount : 0) + rollover;
  const remaining = effectiveBudget - spent;
  const pct = effectiveBudget > 0 ? (spent / effectiveBudget) * 100 : 0;

  const tone =
    pct >= 100
      ? { bar: 'bg-rose-500', text: 'text-rose-400 light:text-rose-600', chip: 'bg-rose-500/15 text-rose-300 light:text-rose-700', label: 'Over budget', icon: AlertTriangle }
      : pct >= 80
      ? { bar: 'bg-amber-400', text: 'text-amber-300 light:text-amber-600', chip: 'bg-amber-400/15 text-amber-200 light:text-amber-700', label: 'Getting close to your limit', icon: AlertTriangle }
      : { bar: 'bg-emerald-400', text: 'text-emerald-300 light:text-emerald-600', chip: 'bg-emerald-400/15 text-emerald-200 light:text-emerald-700', label: 'On track', icon: CheckCircle2 };
  const ToneIcon = tone.icon;

  // ----- categories & recent -----
  const byCat: Record<string, number> = {};
  monthExpenses.forEach((e) => { byCat[e.category] = (byCat[e.category] || 0) + (Number(e.amount) || 0); });
  const topCats = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const topMax = topCats.length ? topCats[0][1] : 1;
  const recent = [...expenses]
    .sort((a, b) => (b.date + (b.created_at || '')).localeCompare(a.date + (a.created_at || '')))
    .slice(0, 5);

  const saveBudget = async (baseAmount: number) => {
    if (!onSaveBudget) return;
    await onSaveBudget(monthKey, baseAmount);
  };

  const tiles = [
    { icon: ReceiptText, label: 'Spent this month', value: money(spent), sub: <><span>{monthExpenses.length}</span> <span>transactions</span></> },
    { icon: CalendarDays, label: 'Today', value: money(todaySpent), sub: null },
    { icon: CalendarRange, label: 'This week', value: money(weekSpent), sub: null },
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <h2 className="text-2xl font-bold text-white light:text-slate-900">
        {isFirstVisit ? 'Welcome,' : 'Welcome back,'} <bdi>{user.name}!</bdi> 👋
      </h2>

      {/* 1. Budget: set it first, then follow it */}
      {!hasBudget ? (
        <BudgetSetupCard onSave={saveBudget} />
      ) : (
        <section className="glass-panel rounded-3xl p-6 sm:p-8" aria-label="Budget left">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3 text-[#9db3b2] light:text-slate-600">
              <Wallet className="w-6 h-6" />
              <span className="text-lg font-semibold">Left this month</span>
            </div>
            <span className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-sm font-bold ${tone.chip}`}>
              <ToneIcon className="w-4 h-4" />
              <span>{tone.label}</span>
            </span>
          </div>

          <p className={`mt-3 text-5xl sm:text-6xl font-extrabold tracking-tight ${remaining < 0 ? 'text-rose-400 light:text-rose-600' : 'text-white light:text-slate-900'}`}>
            {money(remaining)}
          </p>

          <div className="mt-5 h-4 rounded-full bg-white/10 light:bg-slate-200 overflow-hidden" role="progressbar" aria-valuenow={Math.round(Math.min(100, pct))} aria-valuemin={0} aria-valuemax={100}>
            <div className={`h-full rounded-full transition-all duration-500 ${tone.bar}`} style={{ width: `${Math.min(100, pct)}%` }} />
          </div>
          <div className="mt-3 flex items-center justify-between gap-3 flex-wrap text-base text-[#9db3b2] light:text-slate-600">
            <span><span>{money(spent)}</span> <span>spent of</span> <span>{money(effectiveBudget)}</span></span>
            <button
              type="button"
              onClick={() => setActiveTab('budget')}
              className="text-[#5eead4] light:text-[#0f766e] font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Change budget</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}

      {/* 2. Three simple numbers */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {tiles.map((t) => (
          <div key={t.label} className="glass-panel rounded-3xl p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#14b8a6]/15 text-[#5eead4] light:text-[#0f766e] flex items-center justify-center shrink-0">
              <t.icon className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-base text-[#9db3b2] light:text-slate-600">{t.label}</p>
              <p className="text-2xl font-extrabold text-white light:text-slate-900 truncate">{t.value}</p>
              {t.sub && <p className="text-sm text-[#9db3b2] light:text-slate-500">{t.sub}</p>}
            </div>
          </div>
        ))}
      </div>

      {/* 3. First expense nudge */}
      {hasBudget && expenses.length === 0 && (
        <section className="glass-panel rounded-3xl p-8 text-center space-y-4">
          <div className="w-16 h-16 rounded-3xl bg-[#14b8a6]/15 text-[#5eead4] light:text-[#0f766e] flex items-center justify-center mx-auto">
            <PlusCircle className="w-8 h-8" />
          </div>
          <h3 className="text-xl font-bold text-white light:text-slate-900">No expenses yet</h3>
          <p className="text-base text-[#9db3b2] light:text-slate-600">Record what you spend and Masroufi will show where your money goes.</p>
          <button
            type="button"
            onClick={onOpenQuickAdd}
            className="px-8 py-4 rounded-full bg-gradient-to-r from-[#14a394] to-[#0f766e] text-white font-bold text-lg inline-flex items-center gap-2 hover:brightness-110 active:scale-95 transition cursor-pointer"
          >
            <PlusCircle className="w-6 h-6" />
            <span>Add expense</span>
          </button>
        </section>
      )}

      {/* 4. Where the money goes + latest expenses */}
      {expenses.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="glass-panel rounded-3xl p-6">
            <h3 className="text-xl font-bold text-white light:text-slate-900 mb-4">Top Spending Categories</h3>
            {topCats.length === 0 ? (
              <p className="text-base text-[#9db3b2] light:text-slate-500">No expenses recorded yet.</p>
            ) : (
              <ul className="space-y-4">
                {topCats.map(([cat, amount]) => (
                  <li key={cat}>
                    <div className="flex items-center justify-between gap-3 text-base">
                      <span className="flex items-center gap-2 font-semibold text-white light:text-slate-900">
                        <i className="w-3 h-3 rounded-full inline-block" style={{ background: CAT_COLORS[cat] || '#64748b' }} />
                        <span>{cat}</span>
                      </span>
                      <span className="font-bold text-white light:text-slate-900">{money(amount)}</span>
                    </div>
                    <div className="mt-2 h-2.5 rounded-full bg-white/10 light:bg-slate-200 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${(amount / topMax) * 100}%`, background: CAT_COLORS[cat] || '#64748b' }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="glass-panel rounded-3xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-bold text-white light:text-slate-900">Recent Transactions</h3>
              <button
                type="button"
                onClick={() => setActiveTab('expense_history')}
                className="text-[#5eead4] light:text-[#0f766e] font-semibold text-base hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>See all</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
            <ul className="divide-y divide-white/10 light:divide-slate-200">
              {recent.map((e) => (
                <li key={e.expense_id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <i className="w-3 h-3 rounded-full shrink-0" style={{ background: CAT_COLORS[e.category] || '#64748b' }} />
                    <div className="min-w-0">
                      <p className="text-base font-semibold text-white light:text-slate-900 truncate">{e.description || e.category}</p>
                      <p className="text-sm text-[#9db3b2] light:text-slate-500"><span>{e.category}</span> · {e.date.slice(0, 10)}</p>
                    </div>
                  </div>
                  <span className="text-base font-bold text-white light:text-slate-900 whitespace-nowrap">-{money(Number(e.amount))}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {/* 5. Charts and insights (on by default once there is data) */}
      {expenses.length > 0 && (
      <div className="flex justify-center">
        <button
          type="button"
          onClick={toggleDetails}
          className="px-6 py-3 rounded-full border border-white/20 light:border-slate-300 text-base font-semibold text-[#9db3b2] light:text-slate-700 hover:border-[#2dd4bf] hover:text-white light:hover:text-slate-900 transition-colors inline-flex items-center gap-2 cursor-pointer"
        >
          {showDetails ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
          <span>{showDetails ? 'Hide charts and insights' : 'Show charts and insights'}</span>
        </button>
      </div>

      )}

      {showDetails && expenses.length > 0 && <DashboardDetails {...props} hideTop />}
    </div>
  );
};
