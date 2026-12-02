import React, { useState } from 'react';
import { motion } from 'motion/react';
import { User, Mail, Lock, ArrowRight, Eye, EyeOff, ShieldCheck, Receipt, Wallet, Target } from 'lucide-react';
import { api } from '../lib/api';
import { LanguageSwitcher } from './LanguageSwitcher';
import { Logo } from './Logo';
import { User as UserType } from '../types';

interface AuthModalProps {
  onSuccess: (user: UserType) => void;
}

type Errors = { name?: string; email?: string; password?: string; confirm?: string; form?: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validate(isLogin: boolean, v: { name: string; email: string; password: string; confirm: string }): Errors {
  const e: Errors = {};
  if (!isLogin && v.name.trim().length < 2) e.name = 'Please enter your full name (at least 2 characters)';
  if (!EMAIL_RE.test(v.email.trim())) e.email = 'Please enter a valid email address';
  if (isLogin) {
    if (!v.password) e.password = 'Please enter your password';
  } else {
    if (v.password.length < 8) e.password = 'Password must be at least 8 characters';
    else if (!/[A-Za-z\u0600-\u06FF]/.test(v.password) || !/\d/.test(v.password)) e.password = 'Password must contain letters and numbers';
    if (v.confirm !== v.password) e.confirm = 'Passwords do not match';
  }
  return e;
}

const inputCls =
  'w-full bg-black/20 light:bg-slate-100 border-2 rounded-2xl ps-12 pe-12 py-3 text-base text-white light:text-slate-900 placeholder:text-[#9db3b2]/70 focus:outline-none transition-colors';
const labelCls = 'block text-sm font-semibold text-[#cfe3e1] light:text-slate-700 mb-1.5';
const iconCls = 'pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[#9db3b2] light:text-slate-400';

const FieldError: React.FC<{ msg?: string }> = ({ msg }) =>
  msg ? <p role="alert" className="mt-1.5 text-sm text-rose-400 light:text-rose-600">{msg}</p> : null;

const BENEFITS = [
  { icon: Receipt, text: 'Track every expense' },
  { icon: Wallet, text: 'Stay within your budget' },
  { icon: Target, text: 'Reach your savings goals' },
];

export const AuthModal: React.FC<AuthModalProps> = ({ onSuccess }) => {
  const [isLogin, setIsLogin] = useState<boolean>(true);
  const [name, setName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [confirm, setConfirm] = useState<string>('');
  const [showPw, setShowPw] = useState<boolean>(false);
  const [errors, setErrors] = useState<Errors>({});
  const [loading, setLoading] = useState<boolean>(false);
  // Fields stay read-only until the first click: stops the browser from pre-filling old values on page load,
  // while suggestions (saved email, Google account) still appear as soon as the person starts typing.
  const [armed, setArmed] = useState<boolean>(false);
  const arm = () => setArmed(true);

  const borderOf = (k: keyof Errors) =>
    errors[k] ? 'border-rose-500/70' : 'border-white/10 light:border-slate-200 focus:border-[#2dd4bf]';

  const switchMode = () => {
    setIsLogin(!isLogin);
    setErrors({});
    setConfirm('');
    setShowPw(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    const found = validate(isLogin, { name, email, password, confirm });
    if (Object.keys(found).length > 0) {
      setErrors(found);
      return;
    }
    setErrors({});
    try {
      setLoading(true);
      const cleanEmail = email.trim().toLowerCase();
      const res = isLogin ? await api.login(cleanEmail, password) : await api.register(name.trim(), cleanEmail, password);
      if (res.user) onSuccess(res.user);
    } catch (err: any) {
      setErrors({ form: err.message || 'Authentication failed' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-xl overflow-y-auto"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 15 }}
        transition={{ type: 'spring', stiffness: 400, damping: 30 }}
        className="glass-panel solid-panel rounded-[2rem] w-full max-w-4xl my-auto overflow-hidden border border-white/10 shadow-2xl grid grid-cols-1 md:grid-cols-5"
      >
        {/* Brand panel */}
        <div className="md:col-span-2 relative p-5 sm:p-7 md:p-8 bg-gradient-to-br from-[#0f766e] via-[#0d5f59] to-[#0b3f46] text-white flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <Logo size={52} />
            <span className="text-3xl font-extrabold tracking-tight">Masroufi</span>
          </div>
          <ul className="hidden md:flex flex-col gap-4 mt-2">
            {BENEFITS.map((b) => (
              <li key={b.text} className="flex items-center gap-3 text-base font-medium text-white/90">
                <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <b.icon className="w-5 h-5" />
                </span>
                <span>{b.text}</span>
              </li>
            ))}
          </ul>
          <p className="hidden md:block mt-auto text-sm text-white/70">Designed &amp; built by Fatma Salah</p>
        </div>

        {/* Form panel */}
        <div className="md:col-span-3 p-5 sm:p-7 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white light:text-slate-900">
                {isLogin ? 'Sign in' : 'Create your free account'}
              </h2>
              <p className="text-base text-[#9db3b2] light:text-slate-600">
                {isLogin ? 'Pick up where you left off.' : 'Start tracking your money in under a minute.'}
              </p>
            </div>
            <LanguageSwitcher />
          </div>

          {errors.form && (
            <div role="alert" className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 light:text-rose-700 text-sm text-center">
              {errors.form}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate autoComplete="on" className="space-y-4">
            {!isLogin && (
              <div>
                <label htmlFor="auth-name" className={labelCls}>Full Name</label>
                <div className="relative">
                  <User className={iconCls} />
                  <input
                    id="auth-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    maxLength={80}
                    readOnly={!armed}
                    onFocus={arm}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Prénom Nom"
                    aria-invalid={!!errors.name}
                    className={`${inputCls} ${borderOf('name')}`}
                  />
                </div>
                <FieldError msg={errors.name} />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className={labelCls}>Email Address</label>
              <div className="relative">
                <Mail className={iconCls} />
                <input
                  id="auth-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  maxLength={120}
                  readOnly={!armed}
                  onFocus={arm}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="prenom.nom@exemple.com"
                  aria-invalid={!!errors.email}
                  className={`${inputCls} ${borderOf('email')}`}
                />
              </div>
              <FieldError msg={errors.email} />
            </div>

            <div className={isLogin ? '' : 'grid grid-cols-1 sm:grid-cols-2 gap-4 items-start'}>
            <div>
              <label htmlFor="auth-password" className={labelCls}>Password</label>
              <div className="relative">
                <Lock className={iconCls} />
                <input
                  id="auth-password"
                  name="password"
                  type={showPw ? 'text' : 'password'}
                  autoComplete={isLogin ? 'current-password' : 'new-password'}
                  maxLength={100}
                  readOnly={!armed}
                  onFocus={arm}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  aria-invalid={!!errors.password}
                  className={`${inputCls} ${borderOf('password')}`}
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  title={showPw ? 'Hide password' : 'Show password'}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  className="absolute end-3 top-1/2 -translate-y-1/2 p-1.5 text-[#9db3b2] light:text-slate-500 hover:text-white light:hover:text-slate-900 cursor-pointer"
                >
                  {showPw ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              <FieldError msg={errors.password} />
              {!isLogin && !errors.password && (
                <p className="mt-1.5 text-sm text-[#9db3b2] light:text-slate-500 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>At least 8 characters, with letters and numbers</span>
                </p>
              )}
            </div>

            {!isLogin && (
              <div>
                <label htmlFor="auth-confirm" className={labelCls}>Confirm Password</label>
                <div className="relative">
                  <Lock className={iconCls} />
                  <input
                    id="auth-confirm"
                    name="confirm-password"
                    type={showPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    maxLength={100}
                    readOnly={!armed}
                    onFocus={arm}
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="••••••••"
                    aria-invalid={!!errors.confirm}
                    className={`${inputCls} ${borderOf('confirm')}`}
                  />
                </div>
                <FieldError msg={errors.confirm} />
              </div>
            )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-[#14a394] to-[#0f766e] text-white font-bold text-lg shadow-lg hover:brightness-110 transition flex items-center justify-center gap-2 active:scale-95 disabled:opacity-60 cursor-pointer"
            >
              <span>{loading ? 'Authenticating...' : isLogin ? 'Sign in' : 'Create account'}</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </form>

          <div className="text-center pt-3 border-t border-white/10 light:border-slate-200">
            <button
              type="button"
              onClick={switchMode}
              className="text-base text-[#5eead4] light:text-[#0f766e] hover:underline font-semibold transition-colors cursor-pointer"
            >
              {isLogin ? "Don't have an account? Sign Up" : 'Already registered? Log In'}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
