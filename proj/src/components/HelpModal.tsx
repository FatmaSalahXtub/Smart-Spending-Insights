import React from 'react';
import { motion } from 'motion/react';
import { X, Wallet, PlusCircle, LayoutDashboard, Target, BarChart3, ShieldCheck } from 'lucide-react';

interface HelpModalProps {
  onClose: () => void;
}

const STEPS = [
  { icon: Wallet, title: 'Set your monthly budget', text: 'Open Budgets and enter the total amount you plan to spend this month.' },
  { icon: PlusCircle, title: 'Record each expense', text: 'Press the red Quick Add Expense button right after you spend. Type a short description and the category is suggested for you.' },
  { icon: LayoutDashboard, title: 'Follow your progress', text: 'The Dashboard shows how much is left. Green means comfortable, orange means careful, red means over budget.' },
  { icon: Target, title: 'Reach your goals', text: 'In Savings Goals, set a target (a laptop, a trip…) and add money as you save.' },
  { icon: BarChart3, title: 'Understand your habits', text: 'Analytics and Comparison show where your money goes. Reports lets you download your data.' },
];

export const HelpModal: React.FC<HelpModalProps> = ({ onClose }) => (
  <motion.div
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.18 }}
    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md overflow-y-auto"
    onClick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="How to use Masroufi"
      initial={{ opacity: 0, scale: 0.95, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95, y: 12 }}
      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      className="glass-panel solid-panel rounded-3xl p-6 sm:p-8 max-w-lg w-full border border-white/10 shadow-2xl space-y-5 my-auto"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-extrabold text-white light:text-slate-900">How to use Masroufi</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="p-1.5 rounded-lg text-[#9db3b2] light:text-slate-500 hover:text-white light:hover:text-slate-900 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <ol className="space-y-4">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#0f766e]/15 text-[#5eead4] flex items-center justify-center shrink-0">
              <s.icon className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white light:text-slate-900">
                <span>{i + 1}.</span> <span>{s.title}</span>
              </h3>
              <p className="text-xs text-[#9db3b2] light:text-slate-600 mt-0.5 leading-relaxed">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="flex items-start gap-2 p-3 rounded-xl bg-white/5 light:bg-slate-100 text-xs text-[#9db3b2] light:text-slate-600">
        <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
        <span>Your data is private: only you can see it. Change the language or the theme from the top bar.</span>
      </div>

      <p className="text-center text-sm text-[#9db3b2] light:text-slate-500">Designed &amp; built by Fatma Salah</p>

      <button
        type="button"
        onClick={onClose}
        className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#14a394] to-[#0f766e] text-white font-bold text-sm cursor-pointer"
      >
        Got it
      </button>
    </motion.div>
  </motion.div>
);
