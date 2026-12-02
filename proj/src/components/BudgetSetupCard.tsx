import React, { useState } from 'react';
import { Wallet, Save } from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';
import { CurrencyPicker } from './CurrencyPicker';

interface BudgetSetupCardProps {
  onSave: (amountInBaseCurrency: number) => Promise<void>;
}

/** Big, obvious "how much can you spend this month?" box. Shown until a budget exists. */
export const BudgetSetupCard: React.FC<BudgetSetupCardProps> = ({ onSave }) => {
  const { convertToBase } = useCurrency();
  const [value, setValue] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(value.replace(',', '.'));
    if (isNaN(amount) || amount <= 0) {
      setError('Please enter an amount greater than zero.');
      return;
    }
    setError('');
    try {
      setSaving(true);
      await onSave(convertToBase(amount));
    } catch (err: any) {
      setError(err?.message || 'Failed to save budget');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="glass-panel rounded-3xl p-6 sm:p-8 border-2 border-[#2dd4bf]/40" aria-label="Monthly budget">
      <div className="flex items-center gap-4 mb-6">
        <div className="w-14 h-14 rounded-2xl bg-[#14b8a6]/20 text-[#5eead4] light:text-[#0f766e] flex items-center justify-center shrink-0">
          <Wallet className="w-7 h-7" />
        </div>
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white light:text-slate-900">Set your monthly budget</h2>
          <p className="text-base text-[#9db3b2] light:text-slate-600">Enter the amount you plan to spend this month. Masroufi will track your expenses against it.</p>
        </div>
      </div>

      <form onSubmit={submit} noValidate className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <input
            type="number"
            inputMode="decimal"
            step="any"
            min="0.001"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="0"
            aria-label="Monthly budget"
            aria-invalid={!!error}
            className="w-full bg-black/20 light:bg-slate-100 border-2 border-white/15 light:border-slate-300 focus:border-[#2dd4bf] rounded-2xl ps-5 pe-32 py-4 text-3xl font-extrabold text-white light:text-slate-900 focus:outline-none"
          />
          <div className="absolute end-3 top-1/2 -translate-y-1/2">
            <CurrencyPicker variant="inline" />
          </div>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-8 py-4 rounded-2xl bg-gradient-to-r from-[#14a394] to-[#0f766e] text-white font-bold text-lg flex items-center justify-center gap-2 hover:brightness-110 active:scale-95 disabled:opacity-60 transition cursor-pointer"
        >
          <Save className="w-5 h-5" />
          <span>{saving ? 'Saving...' : 'Save budget'}</span>
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-3 text-sm text-rose-400 light:text-rose-600">{error}</p>
      )}
    </section>
  );
};
