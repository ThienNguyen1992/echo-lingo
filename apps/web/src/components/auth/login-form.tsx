'use client';

import { LoginRequest } from '@echo-lingo/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';

import { FormField } from '@/components/auth/form-field';
import { ServerError, SubmitButton, useAuthSubmit } from '@/components/auth/form-parts';
import { viAuthErrors } from '@/lib/auth/messages';

/** T022: email + password sign-in. One message for every failure (FR-004). */
export function LoginForm() {
  const { serverError, submit } = useAuthSubmit('/api/auth/login');
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof LoginRequest>, unknown, LoginRequest>({
    resolver: zodResolver(LoginRequest, { error: viAuthErrors }),
    mode: 'onTouched',
  });

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="flex flex-col gap-4">
      <FormField
        label="Email"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...register('email')}
      />
      <FormField
        label="Mật khẩu"
        type="password"
        autoComplete="current-password"
        error={errors.password?.message}
        {...register('password')}
      />
      {serverError ? <ServerError>{serverError}</ServerError> : null}
      <SubmitButton busy={isSubmitting} label="Đăng nhập" busyLabel="Đang đăng nhập…" />
      <p className="text-center text-sm text-muted-foreground">
        Chưa có tài khoản?{' '}
        <Link
          href="/register"
          className="font-semibold text-brand-ink underline underline-offset-4"
        >
          Đăng ký
        </Link>
      </p>
    </form>
  );
}
