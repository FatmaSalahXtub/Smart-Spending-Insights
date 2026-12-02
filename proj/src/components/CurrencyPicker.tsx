import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check, Search } from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';
import { ALL_CURRENCY_CODES, POPULAR_CURRENCIES, currencyName, currencySymbol } from '../lib/currencies';
import { useLang } from '../lib/i18n';

interface CurrencyPickerProps {
  /** inline: small code button (inside an amount field). field: big button with the full name. */
  variant?: 'inline' | 'field';
}

interface Pos { top: number; left: number; width: number; maxHeight: number }

export const CurrencyPicker: React.FC<CurrencyPickerProps> = ({ variant = 'inline' }) => {
  const { preferredCurrencyCode, setCurrency, rates } = useCurrency();
  const lang = useLang();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState<Pos | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const hasRate = (code: string) => rates[code] !== undefined;

  const place = () => {
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = Math.min(360, window.innerWidth - 16);
    const rtl = document.documentElement.dir === 'rtl';
    let left = rtl ? r.right - width : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    const below = window.innerHeight - r.bottom - 16;
    const above = r.top - 16;
    if (below >= 280 || below >= above) {
      setPos({ top: r.bottom + 8, left, width, maxHeight: Math.max(220, Math.min(440, below)) });
    } else {
      const h = Math.max(220, Math.min(440, above));
      setPos({ top: Math.max(8, r.top - 8 - h), left, width, maxHeight: h });
    }
  };

  useLayoutEffect(() => {
    if (open) place();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onResize = () => place();
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  const entries = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = ALL_CURRENCY_CODES.map((code) => ({
      code,
      name: currencyName(code, lang),
      en: currencyName(code, 'en'),
      symbol: currencySymbol(code),
    }));
    if (q) {
      return { popular: [] as typeof all, rest: all.filter((c) => c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q) || c.en.toLowerCase().includes(q) || c.symbol.toLowerCase().includes(q)) };
    }
    const popular = POPULAR_CURRENCIES.map((code) => all.find((c) => c.code === code)!).filter(Boolean);
    const rest = all.filter((c) => !POPULAR_CURRENCIES.includes(c.code)).sort((a, b) => a.name.localeCompare(b.name, lang));
    return { popular, rest };
  }, [query, lang]);

  const choose = async (code: string) => {
    if (!hasRate(code)) return;
    setOpen(false);
    setQuery('');
    await setCurrency(code);
  };

  const row = (c: { code: string; name: string; symbol: string }) => {
    const active = c.code === preferredCurrencyCode;
    const ok = hasRate(c.code);
    return (
      <li key={c.code}>
        <button
          type="button"
          role="option"
          aria-selected={active}
          disabled={!ok}
          onClick={() => choose(c.code)}
          title={ok ? undefined : 'Loading exchange rates…'}
          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-start transition-colors ${
            active ? 'bg-[#14b8a6]/15' : ok ? 'hover:bg-white/10 light:hover:bg-slate-100 cursor-pointer' : 'opacity-40 cursor-not-allowed'
          }`}
        >
          <span className="w-10 h-10 rounded-full bg-white/10 light:bg-slate-100 text-[#5eead4] light:text-[#0f766e] flex items-center justify-center text-sm font-bold shrink-0" dir="ltr" data-no-i18n>
            {c.symbol.length <= 3 ? c.symbol : c.code}
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-base font-bold text-white light:text-slate-900" data-no-i18n>{c.code}</span>
            <span className="block text-sm text-[#9db3b2] light:text-slate-500 truncate" data-no-i18n>{c.name}</span>
          </span>
          {active && <Check className="w-5 h-5 text-[#5eead4] light:text-[#0f766e] shrink-0" />}
        </button>
      </li>
    );
  };

  const sectionTitle = 'px-3 pt-3 pb-1 text-sm font-bold text-[#9db3b2] light:text-slate-500';
  const buttonCls =
    variant === 'inline'
      ? 'flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#14b8a6]/15 hover:bg-[#14b8a6]/25 text-[#5eead4] light:text-[#0f766e] font-bold text-base cursor-pointer transition-colors'
      : 'w-full flex items-center gap-3 px-4 py-3.5 rounded-2xl border-2 border-white/10 light:border-slate-200 hover:border-[#2dd4bf] bg-black/10 light:bg-slate-50 text-start cursor-pointer transition-colors';

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title="Change currency"
        aria-label="Change currency"
        className={buttonCls}
      >
        {variant === 'inline' ? (
          <>
            <span data-no-i18n>{preferredCurrencyCode}</span>
            <ChevronDown className="w-4 h-4" />
          </>
        ) : (
          <>
            <span className="w-11 h-11 rounded-full bg-[#14b8a6]/15 text-[#5eead4] light:text-[#0f766e] flex items-center justify-center text-base font-bold shrink-0" dir="ltr" data-no-i18n>
              {currencySymbol(preferredCurrencyCode).length <= 3 ? currencySymbol(preferredCurrencyCode) : preferredCurrencyCode}
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-lg font-bold text-white light:text-slate-900" data-no-i18n>{preferredCurrencyCode}</span>
              <span className="block text-base text-[#9db3b2] light:text-slate-500 truncate" data-no-i18n>{currencyName(preferredCurrencyCode, lang)}</span>
            </span>
            <ChevronDown className="w-5 h-5 text-[#9db3b2]" />
          </>
        )}
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={popRef}
            className="fixed z-[70] glass-panel solid-panel rounded-2xl border border-white/10 shadow-2xl flex flex-col overflow-hidden"
            style={{ top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxHeight }}
          >
            <div className="p-3 border-b border-white/10 light:border-slate-200">
              <div className="relative">
                <Search className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#9db3b2]" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search currency…"
                  aria-label="Search currency…"
                  className="w-full bg-black/20 light:bg-slate-100 border-2 border-transparent focus:border-[#2dd4bf] rounded-xl ps-10 pe-3 py-2.5 text-base text-white light:text-slate-900 focus:outline-none"
                />
              </div>
            </div>
            <ul role="listbox" className="overflow-y-auto p-2 flex-1">
              {entries.popular.length > 0 && (
                <>
                  <li className={sectionTitle}>Popular</li>
                  {entries.popular.map(row)}
                  <li className={sectionTitle}>All currencies</li>
                </>
              )}
              {entries.rest.map(row)}
              {entries.popular.length === 0 && entries.rest.length === 0 && (
                <li className="px-3 py-6 text-center text-base text-[#9db3b2] light:text-slate-500">No currency found</li>
              )}
            </ul>
          </div>,
          document.body
        )}
    </>
  );
};
