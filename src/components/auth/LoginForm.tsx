'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Eye, EyeOff, LogIn } from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/client-api';
import { Alert } from '@/components/ui/Alert';
import { Spinner } from '@/components/ui/Spinner';
import { buttonClass, inputClass, labelClass } from '@/components/ui/styles';
import { DEMO_ACCOUNTS } from '@/lib/demo';

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Vui lòng nhập đầy đủ email và mật khẩu.');
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/api/auth/login', { method: 'POST', body: { email: email.trim(), password } });
      router.push(next);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  function fillDemo(demoEmail: string, demoPassword: string) {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError(null);
  }

  const registerHref = next !== '/' ? `/register?next=${encodeURIComponent(next)}` : '/register';
  // Khối "Tài khoản demo" chỉ hiển thị ở môi trường dev (hoặc khi bật cờ tường minh);
  // bản production (Vercel) không có tài khoản demo nên không hiển thị gợi ý này.
  const showDemoAccounts = process.env.NODE_ENV === 'development' || process.env.NEXT_PUBLIC_SHOW_DEMO_ACCOUNTS === 'true';

  return (
    <div>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div>
          <label htmlFor="login-email" className={labelClass}>
            Email
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="ban@vohoc.vn"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="login-password" className={labelClass}>
            Mật khẩu
          </label>
          <div className="relative">
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
              className={`${inputClass} pr-11`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <button type="submit" disabled={busy} className={buttonClass('primary', 'lg', 'w-full')}>
          {busy ? <Spinner label="Đang đăng nhập…" /> : (
            <>
              <LogIn className="h-4 w-4" /> Đăng nhập
            </>
          )}
        </button>
        <p className="text-center text-sm text-ink-soft">
          Chưa có tài khoản?{' '}
          <Link href={registerHref} className="font-semibold text-cobalt hover:underline">
            Đăng ký ngay
          </Link>
        </p>
      </form>

      {showDemoAccounts ? (
      <div className="mt-7 rounded-2xl border border-dashed border-line-strong bg-paper/60 p-4">
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-ink-muted">Tài khoản demo (chỉ môi trường local)</p>
        <p className="mt-1 text-xs text-ink-muted">Bấm để điền nhanh thông tin đăng nhập:</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {DEMO_ACCOUNTS.map((account) => (
            <button
              key={account.email}
              type="button"
              onClick={() => fillDemo(account.email, account.password)}
              className="rounded-xl border border-line bg-card px-3 py-2 text-left transition-colors hover:border-cobalt/40 hover:bg-cobalt-soft/40"
            >
              <span className="block text-xs font-bold text-ink">
                {account.label} · {account.name}
              </span>
              <span className="mt-0.5 block truncate text-[11px] text-ink-muted">
                {account.email} / {account.password}
              </span>
            </button>
          ))}
        </div>
      </div>
      ) : null}
    </div>
  );
}
