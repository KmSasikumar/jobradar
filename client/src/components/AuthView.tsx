import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff, Moon, ShieldCheck, Sun } from 'lucide-react';
import { JobRadarMark } from './JobRadarMark';

export interface AuthViewProps {
  authMode: 'signin' | 'signup';
  setAuthMode: (mode: 'signin' | 'signup') => void;
  authName: string;
  setAuthName: (value: string) => void;
  authHeadline: string;
  setAuthHeadline: (value: string) => void;
  authEmail: string;
  setAuthEmail: (value: string) => void;
  authPassword: string;
  setAuthPassword: (value: string) => void;
  authError: string | null;
  setAuthError: (value: string | null) => void;
  authBusy: boolean;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function AuthView({
  authMode,
  setAuthMode,
  authName,
  setAuthName,
  authHeadline,
  setAuthHeadline,
  authEmail,
  setAuthEmail,
  authPassword,
  setAuthPassword,
  authError,
  setAuthError,
  authBusy,
  theme,
  onToggleTheme,
  onSubmit,
}: AuthViewProps) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10 relative overflow-hidden">
      {/* Ambient orbital glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[540px] h-[540px] rounded-full bg-gradient-to-br from-emerald-500/20 via-cyan-500/15 to-violet-500/15 blur-3xl"
      />

      <div className="w-full max-w-md jr-card p-6 sm:p-8 relative overflow-hidden border-emerald-400/25">
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-emerald-500 via-cyan-400 to-teal-400"
        />

        <div className="flex items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-3">
            <JobRadarMark className="h-12 w-12 shrink-0" />
            <div>
              <div className="jr-wordmark text-2xl">JobRadar</div>
              <div className="text-[10px] jr-mono uppercase tracking-[0.2em] text-stone-500 mt-0.5">
                Mission Control
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="jr-chip jr-chip-ok">
              <span className="jr-dot bg-emerald-400 animate-pulse" />
              Private
            </span>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to Solar Studio' : 'Switch to Cyber Radar'}
              className="jr-btn jr-btn-ghost jr-btn-sm !px-2"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-emerald-600" />
              )}
            </button>
          </div>
        </div>

        {/* Segmented mode switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-stone-100 border border-stone-200 mb-6">
          <button
            type="button"
            onClick={() => {
              setAuthMode('signin');
              setAuthError(null);
            }}
            className={`py-2 rounded-lg text-xs font-bold transition-all ${
              authMode === 'signin'
                ? 'jr-tab-active'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthMode('signup');
              setAuthError(null);
            }}
            className={`py-2 rounded-lg text-xs font-bold transition-all ${
              authMode === 'signup'
                ? 'jr-tab-active'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Create account
          </button>
        </div>

        <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-stone-900">
          {authMode === 'signup' ? 'Launch your command center' : 'Welcome back'}
        </h1>
        <p className="text-sm text-stone-600 mt-1.5">
          {authMode === 'signup'
            ? 'Your applications, referrals, and deadlines stay private to your account.'
            : 'Sign in to access your applications, live walk-ins, and ATS radar.'}
        </p>

        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          {authMode === 'signup' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                  Name
                </label>
                <input
                  type="text"
                  autoComplete="name"
                  value={authName}
                  onChange={(e) => setAuthName(e.target.value)}
                  placeholder="Your full name"
                  className="jr-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1.5">
                  Headline (optional)
                </label>
                <input
                  type="text"
                  value={authHeadline}
                  onChange={(e) => setAuthHeadline(e.target.value)}
                  placeholder="e.g. Full-Stack Developer, B.Tech CSE — Class of 2026"
                  className="jr-input"
                />
              </div>
            </>
          )}
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1.5">
              Email
            </label>
            <input
              type="email"
              autoComplete="email"
              value={authEmail}
              onChange={(e) => setAuthEmail(e.target.value)}
              placeholder="you@example.com"
              className="jr-input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1.5">
              Password
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="jr-input pr-11"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-stone-500 hover:text-stone-900 hover:bg-stone-200/60 transition-colors"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          {authError && (
            <p
              role="alert"
              className="text-sm text-rose-500 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3.5 py-2.5"
            >
              {authError}
            </p>
          )}
          <button
            type="submit"
            disabled={authBusy}
            className="w-full jr-btn jr-btn-primary h-11 disabled:opacity-60"
          >
            <span>
              {authBusy
                ? 'Please wait…'
                : authMode === 'signup'
                  ? 'Create Account'
                  : 'Launch Command Center'}
            </span>
            {!authBusy && <ArrowRight className="w-4 h-4" />}
          </button>
        </form>

        {authMode === 'signup' && (
          <details className="mt-4 text-xs text-stone-500">
            <summary className="cursor-pointer font-semibold text-stone-600 hover:text-stone-900">
              How first-time account data works
            </summary>
            <p className="mt-1.5 leading-relaxed">
              The first account created on a fresh instance inherits any existing local tracker data; every subsequent account starts clean.
            </p>
          </details>
        )}

        <div className="mt-5 pt-4 border-t border-stone-200 flex items-center justify-center gap-2 text-[11px] jr-mono text-stone-500">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          <span>Encrypted session · Postgres-backed auth</span>
        </div>
      </div>
    </div>
  );
}
