import React from 'react';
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
  onSubmit,
}: AuthViewProps) {
  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md jr-card p-6 sm:p-8 relative overflow-hidden">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-400 via-teal-500 to-cyan-500 flex items-center justify-center text-white shadow-lg shadow-emerald-500/35 shrink-0">
            <JobRadarMark className="w-6 h-6 text-white" />
          </div>
          <div>
            <div className="jr-wordmark text-xl">JobRadar</div>
            <div className="text-[11px] jr-mono uppercase tracking-[0.18em] text-stone-500">
              Mission Control
            </div>
          </div>
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-stone-900">
          {authMode === 'signup' ? 'Create your account' : 'Welcome back'}
        </h1>
        <p className="text-sm text-stone-600 mt-1.5">
          {authMode === 'signup'
            ? 'Your applications, referrals and deadlines stay private to your account.'
            : 'Sign in to launch your JobRadar command center.'}
        </p>
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          {authMode === 'signup' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Name
                </label>
                <input
                  type="text"
                  value={authName}
                  onChange={(e) => setAuthName(e.target.value)}
                  placeholder="Your full name"
                  className="jr-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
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
            <label className="block text-xs font-semibold text-stone-600 mb-1">
              Email
            </label>
            <input
              type="email"
              value={authEmail}
              onChange={(e) => setAuthEmail(e.target.value)}
              placeholder="you@example.com"
              className="jr-input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1">
              Password
            </label>
            <input
              type="password"
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="jr-input"
            />
          </div>
          {authError && (
            <p className="text-sm text-rose-500 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
              {authError}
            </p>
          )}
          <button
            type="submit"
            disabled={authBusy}
            className="w-full jr-btn jr-btn-primary disabled:opacity-60"
          >
            {authBusy
              ? 'Please wait…'
              : authMode === 'signup'
                ? 'Sign up'
                : 'Sign in'}
          </button>
        </form>
        {authMode === 'signup' && (
          <p className="text-xs text-stone-500 mt-4">
            The first account created here takes over the existing tracker data;
            every later account starts empty.
          </p>
        )}
        <p className="text-sm text-stone-600 mt-4 text-center">
          {authMode === 'signup' ? (
            <>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signin');
                  setAuthError(null);
                }}
                className="font-semibold text-emerald-500 underline"
              >
                Sign in
              </button>
            </>
          ) : (
            <>
              New here?{' '}
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signup');
                  setAuthError(null);
                }}
                className="font-semibold text-emerald-500 underline"
              >
                Create an account
              </button>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
