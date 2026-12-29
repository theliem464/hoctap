'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Eye, EyeOff, UserPlus } from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/client-api';
import { Alert } from '@/components/ui/Alert';
import { Spinner } from '@/components/ui/Spinner';
import { buttonClass, hintClass, inputClass, labelClass } from '@/components/ui/styles';

export function RegisterForm({ next }: { next: string }) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (displayName.trim().length < 2) {
      setError('Tên hiển thị phải có ít nhất 2 ký tự.');
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setError('Mật khẩu phải có ít nhất 8 ký tự, gồm cả chữ cái và chữ số.');
      return;
    }
    if (password !== confirm) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/api/auth/register', {
        method: 'POST',
        body: { displayName: displayName.trim(), email: email.trim(), password },
      });
      router.push(next);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  const loginHref = next !== '/' ? `/login?next=${encodeURIComponent(next)}` : '/login';

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {error ? <Alert tone="error">{error}</Alert> : null}
      <div>
        <label htmlFor="register-name" className={labelClass}>
          Tên hiển thị
        </label>
        <input
          id="register-name"
          name="displayName"
          autoComplete="name"
          required
          minLength={2}
          maxLength={60}
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
          placeholder="VD: Nguyễn Thu Hà"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="register-email" className={labelClass}>
          Email
        </label>
        <input
          id="register-email"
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
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="register-password" className={labelClass}>
            Mật khẩu
          </label>
          <div className="relative">
            <input
              id="register-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Ít nhất 8 ký tự"
              className={`${inputClass} pr-10`}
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
        <div>
          <label htmlFor="register-confirm" className={labelClass}>
            Xác nhận mật khẩu
          </label>
          <input
            id="register-confirm"
            name="confirm"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            placeholder="Nhập lại mật khẩu"
            className={inputClass}
          />
        </div>
      </div>
      <p className={hintClass}>Mật khẩu cần tối thiểu 8 ký tự, có ít nhất một chữ cái và một chữ số.</p>
      <button type="submit" disabled={busy} className={buttonClass('primary', 'lg', 'w-full')}>
        {busy ? <Spinner label="Đang tạo tài khoản…" /> : (
          <>
            <UserPlus className="h-4 w-4" /> Tạo tài khoản
          </>
        )}
      </button>
      <p className="text-center text-sm text-ink-soft">
        Đã có tài khoản?{' '}
        <Link href={loginHref} className="font-semibold text-cobalt hover:underline">
          Đăng nhập
        </Link>
      </p>
    </form>
  );
}
