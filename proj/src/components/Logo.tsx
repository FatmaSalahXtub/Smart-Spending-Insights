import React from 'react';
import { Wallet } from 'lucide-react';

/** Masroufi brand mark: a wallet on a teal tile with a small gold coin. */
export const Logo: React.FC<{ size?: number; className?: string }> = ({ size = 40, className = '' }) => (
  <div
    aria-hidden
    className={`relative shrink-0 rounded-2xl bg-gradient-to-br from-[#2dd4bf] via-[#14a394] to-[#0f766e] flex items-center justify-center shadow-[0_6px_18px_rgba(20,184,166,0.4)] ${className}`}
    style={{ width: size, height: size }}
  >
    <Wallet className="text-white" strokeWidth={2.2} style={{ width: size * 0.52, height: size * 0.52 }} />
    <span className="absolute -top-1 -end-1 rounded-full bg-[#fbbf24] border-2 border-[#0e1a1d]" style={{ width: size * 0.3, height: size * 0.3 }} />
  </div>
);
