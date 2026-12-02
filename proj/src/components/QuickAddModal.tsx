import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import {
  X, PlusCircle, Sparkles, Loader2, Check,
  UtensilsCrossed, Bus, GraduationCap, ShoppingBag, Clapperboard, Home, Smartphone, Receipt,
  Banknote, CreditCard, Landmark,
} from 'lucide-react';
import { User, Expense } from '../types';
import { api, CategorySuggestionResponse } from '../lib/api';
import { useCurrency } from '../context/CurrencyContext';
import { CurrencyPicker } from './CurrencyPicker';

interface QuickAddModalProps {
  user: User;
  onClose: () => void;
  onAddExpense: (expense: Partial<Expense>) => Promise<void>;
}

const CATEGORIES: { name: string; icon: React.ElementType }[] = [
  { name: 'Food', icon: UtensilsCrossed },
  { name: 'Transportation', icon: Bus },
  { name: 'Education', icon: GraduationCap },
  { name: 'Shopping', icon: ShoppingBag },
  { name: 'Entertainment', icon: Clapperboard },
  { name: 'Personal', icon: Home },
  { name: 'Mobile/Internet', icon: Smartphone },
  { name: 'Other', icon: Receipt },
];

const PAYMENT_METHODS: { name: string; icon: React.ElementType }[] = [
  { name: 'Cash', icon: Banknote },
  { name: 'Debit Card', icon: CreditCard },
  { name: 'D17', icon: Smartphone },
  { name: 'Flouci', icon: Smartphone },
  { name: 'Bank Transfer', icon: Landmark },
];

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const chip = (active: boolean) =>
  `flex items-center gap-2 px-4 py-3 rounded-2xl border-2 text-base font-semibold transition-colors cursor-pointer ${
    active
      ? 'border-[#2dd4bf] bg-[#14b8a6]/15 text-[#5eead4] light:text-[#0f766e] light:bg-teal-50'
      : 'border-white/10 light:border-slate-200 text-[#cfe3e1] light:text-slate-700 hover:border-white/30 light:hover:border-slate-300'
  }`;

const labelCls = 'block text-base font-semibold text-white light:text-slate-800 mb-2';

export const QuickAddModal: React.FC<QuickAddModalProps> = ({ user, onClose, onAddExpense }) => {
  const { convertToBase } = useCurrency();

  const [amount, setAmount] = useState<string>('');
  const [category, setCategory] = useState<string>(user.default_category || 'Food');
  const [date, setDate] = useState<string>(localToday());
  const [description, setDescription] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<string>(() => {
    try { return localStorage.getItem('masroufi_default_payment') || 'Cash'; } catch { return 'Cash'; }
  });
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  const [isSuggesting, setIsSuggesting] = useState<boolean>(false);
  const [aiSuggestion, setAiSuggestion] = useState<CategorySuggestionResponse | null>(null);
  const [userManuallySelectedCategory, setUserManuallySelectedCategory] = useState<boolean>(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchCategorySuggestion = async (textToAnalyze: string, isManual = false) => {
    const trimmed = textToAnalyze.trim();
    if (trimmed.length < 3) {
      setAiSuggestion(null);
      return;
    }
    try {
      setIsSuggesting(true);
      const res = await api.suggestCategory(trimmed);
      setAiSuggestion(res);
      if (!userManuallySelectedCategory || isManual) {
        setCategory(res.category);
        setUserManuallySelectedCategory(false);
      }
    } catch (err) {
      console.warn('AI suggestion error in quick add:', err);
    } finally {
      setIsSuggesting(false);
    }
  };

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const trimmed = description.trim();
    if (trimmed.length >= 3) {
      debounceRef.current = setTimeout(() => fetchCategorySuggestion(trimmed, false), 500);
    } else {
      setAiSuggestion(null);
    }
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [description]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmt = parseFloat(amount.replace(',', '.'));
    if (isNaN(numAmt) || numAmt <= 0) {
      setError('Please enter an amount greater than zero.');
      return;
    }
    setError('');
    try {
      setLoading(true);
      await onAddExpense({
        user_id: user.user_id,
        amount: convertToBase(numAmt),
        category,
        date,
        description: description.trim() || category,
        payment_method: paymentMethod,
      });
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to add expense');
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/70 backdrop-blur-md overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Add an expense"
        initial={{ opacity: 0, scale: 0.96, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 14 }}
        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
        className="glass-panel solid-panel rounded-[2rem] p-6 sm:p-8 max-w-xl w-full my-auto border border-white/10 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-5 mb-6 border-b border-white/10 light:border-slate-200">
          <div className="flex items-center gap-3">
            <span className="w-11 h-11 rounded-2xl bg-[#14b8a6]/20 text-[#5eead4] light:text-[#0f766e] flex items-center justify-center">
              <PlusCircle className="w-6 h-6" />
            </span>
            <h3 className="text-2xl font-extrabold text-white light:text-slate-900">Add an expense</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 rounded-xl text-[#9db3b2] light:text-slate-500 hover:text-white light:hover:text-slate-900 hover:bg-white/10 light:hover:bg-slate-100 transition-colors cursor-pointer">
            <X className="w-6 h-6" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          {/* 1. Amount */}
          <div>
            <label htmlFor="qa-amount" className={labelCls}>How much did you spend?</label>
            <div className="relative">
              <input
                id="qa-amount"
                type="number"
                inputMode="decimal"
                step="any"
                min="0.001"
                autoFocus
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="w-full bg-black/20 light:bg-slate-100 border-2 border-white/15 light:border-slate-300 focus:border-[#2dd4bf] rounded-2xl ps-5 pe-32 py-4 text-4xl font-extrabold text-white light:text-slate-900 focus:outline-none"
              />
              <div className="absolute end-3 top-1/2 -translate-y-1/2"><CurrencyPicker variant="inline" /></div>
            </div>
            {error && <p role="alert" className="mt-2 text-sm text-rose-400 light:text-rose-600">{error}</p>}
          </div>

          {/* 2. Description + AI */}
          <div>
            <label htmlFor="qa-desc" className={labelCls}>
              <span>What did you spend on?</span> <span className="font-normal text-[#9db3b2] light:text-slate-500">(optional)</span>
            </label>
            <div className="relative">
              <input
                id="qa-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Café, Louage ride, Textbook"
                className="w-full bg-black/20 light:bg-slate-100 border-2 border-white/10 light:border-slate-200 focus:border-[#2dd4bf] rounded-2xl ps-5 pe-28 py-3.5 text-lg text-white light:text-slate-900 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => fetchCategorySuggestion(description, true)}
                disabled={isSuggesting || description.trim().length < 2}
                className="absolute end-2 top-1/2 -translate-y-1/2 px-3 py-2 rounded-xl bg-[#14b8a6]/20 text-[#5eead4] light:text-[#0f766e] light:bg-teal-100 hover:bg-[#14b8a6]/30 text-sm font-bold flex items-center gap-1.5 transition-all disabled:opacity-40 cursor-pointer"
              >
                {isSuggesting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>Suggest</span>
              </button>
            </div>
            <p className="mt-2 text-sm text-[#9db3b2] light:text-slate-500 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>AI picks the category for you</span>
            </p>

            {aiSuggestion && (
              <div className="mt-3 p-3 rounded-2xl bg-[#14b8a6]/10 light:bg-teal-50 border border-[#2dd4bf]/30 flex items-center justify-between gap-3 text-base">
                <span className="text-white light:text-slate-800">
                  <span>AI Suggestion:</span> <strong className="text-[#5eead4] light:text-[#0f766e]">{aiSuggestion.category}</strong>
                </span>
                {category === aiSuggestion.category ? (
                  <span className="text-sm font-bold text-emerald-400 light:text-emerald-600 flex items-center gap-1 shrink-0">
                    <Check className="w-4 h-4" /> <span>Applied</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setCategory(aiSuggestion.category);
                      setUserManuallySelectedCategory(false);
                    }}
                    className="text-sm font-bold px-3 py-1.5 rounded-xl bg-[#0f766e] text-white shrink-0 cursor-pointer"
                  >
                    Apply
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 3. Category */}
          <div>
            <span className={labelCls}>Category</span>
            <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="Category">
              {CATEGORIES.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  role="radio"
                  aria-checked={category === c.name}
                  onClick={() => {
                    setCategory(c.name);
                    setUserManuallySelectedCategory(true);
                  }}
                  className={chip(category === c.name)}
                >
                  <c.icon className="w-5 h-5" />
                  <span>{c.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 4. Payment */}
          <div>
            <span className={labelCls}>Payment Method</span>
            <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="Payment Method">
              {PAYMENT_METHODS.map((p) => (
                <button key={p.name} type="button" role="radio" aria-checked={paymentMethod === p.name} onClick={() => setPaymentMethod(p.name)} className={chip(paymentMethod === p.name)}>
                  <p.icon className="w-5 h-5" />
                  <span>{p.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 5. Date */}
          <div>
            <label htmlFor="qa-date" className={labelCls}>Date</label>
            <input
              id="qa-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full bg-black/20 light:bg-slate-100 border-2 border-white/10 light:border-slate-200 focus:border-[#2dd4bf] rounded-2xl px-5 py-3.5 text-lg text-white light:text-slate-900 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 py-4 rounded-2xl bg-gradient-to-r from-[#14a394] to-[#0f766e] text-white font-bold text-lg shadow-lg hover:brightness-110 active:scale-95 disabled:opacity-60 transition cursor-pointer"
            >
              {loading ? 'Saving...' : 'Add Expense'}
            </button>
            <button type="button" onClick={onClose} className="px-6 py-4 rounded-2xl text-base font-semibold text-[#cfe3e1] light:text-slate-700 hover:bg-white/10 light:hover:bg-slate-100 transition-colors cursor-pointer">
              Cancel
            </button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
};
