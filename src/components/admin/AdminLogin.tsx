import React, { useEffect, useState } from 'react';
import { ArrowLeft, Lock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { GlassButton, GlassSurface } from '../common/GlassComponents';

export function AdminLogin() {
  const { signInWithPortalEmail, authError, navigateTo, isAdmin } = useApp();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isAdmin) {
      navigateTo('admin-dashboard');
    }
  }, [isAdmin, navigateTo]);

  if (isAdmin) {
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || busy) return;
    setBusy(true);
    const ok = await signInWithPortalEmail(email);
    setBusy(false);
    if (ok) {
      setEmail('');
      navigateTo('admin-dashboard');
    }
  };

  return (
    <main className="max-w-md mx-auto px-4 pt-12 pb-16">
      <button
        type="button"
        onClick={() => navigateTo('home')}
        className="inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--lg-ink-muted)] hover:text-[var(--lg-ink)] mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" strokeWidth={1.9} />
        Back to catalog
      </button>

      <GlassSurface variant="dialog" radius="sheet" className="p-7 sm:p-8">
        <div className="w-14 h-14 rounded-[18px] glass-accent-bg flex items-center justify-center">
          <Lock className="w-6 h-6" strokeWidth={1.9} />
        </div>
        <h1 className="mt-5 text-[24px] font-extrabold text-[var(--lg-ink)]">Portal</h1>
        <p className="mt-1.5 text-[14px] leading-[21px] text-[var(--lg-ink-muted)]">
          Enter your authorized email address to continue.
        </p>

        {authError && (
          <div className="mt-4 p-3.5 rounded-[14px] bg-[var(--lg-error-bg)] text-[var(--lg-error)] text-[13px] font-medium">
            {authError}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="portal-email-input"
              className="block text-[13px] font-semibold text-[var(--lg-ink)] mb-1.5"
            >
              Email address
            </label>
            <input
              id="portal-email-input"
              type="email"
              required
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter email address"
              className="glass-input w-full h-[54px] px-4 rounded-[20px] text-[15px]"
            />
          </div>

          <GlassButton
            type="submit"
            size="lg"
            variant="primary"
            className="w-full"
            disabled={busy || !email.trim()}
          >
            {busy ? 'Checking…' : 'Continue'}
          </GlassButton>
        </form>
      </GlassSurface>
    </main>
  );
}
