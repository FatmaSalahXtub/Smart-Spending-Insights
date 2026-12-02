import React from 'react';
import { LANGS, setLang, useLang } from '../lib/i18n';

export const LanguageSwitcher: React.FC<{ className?: string }> = ({ className = '' }) => {
  const lang = useLang();
  return (
    <div
      data-no-i18n
      dir="ltr"
      role="group"
      aria-label="Language"
      className={`flex items-center p-0.5 rounded-xl bg-white/5 light:bg-slate-100 border border-white/10 light:border-slate-200 ${className}`}
    >
      {LANGS.map((l) => (
        <button
          key={l.code}
          type="button"
          onClick={() => setLang(l.code)}
          title={l.label}
          aria-pressed={lang === l.code}
          className={`px-2 sm:px-2.5 py-1.5 rounded-[10px] text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
            lang === l.code
              ? 'bg-gradient-to-r from-[#14a394] to-[#0f766e] text-[#ffffff] shadow'
              : 'text-[#9db3b2] light:text-slate-600 hover:text-white light:hover:text-slate-900'
          }`}
        >
          {l.short}
        </button>
      ))}
    </div>
  );
};
