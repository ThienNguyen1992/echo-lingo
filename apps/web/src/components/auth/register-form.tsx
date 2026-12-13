'use client';

import { PASSWORD_MIN_LENGTH, RegisterRequest } from '@echo-lingo/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';

import { FormField } from '@/components/auth/form-field';
import { ServerError, SubmitButton, useAuthSubmit } from '@/components/auth/form-parts';
import { viAuthErrors } from '@/lib/auth/messages';

/** Empty optional field → not sent, so the server uses the email local part (data-model.md). */
const optional = (value: string) => (value.trim() ? value : undefined);

/** T021: email + password sign-up, validated with the contract schema user-svc also uses. */
export function RegisterForm() {
  const { serverError, submit } = useAuthSubmit('/api/auth/register');
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof RegisterRequest>, unknown, RegisterRequest>({
    resolver: zodResolver(RegisterRequest, { error: viAuthErrors }),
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
        autoComplete="new-password"
        hint={`Ít nhất ${PASSWORD_MIN_LENGTH} ký tự.`}
        error={errors.password?.message}
        {...register('password')}
      />
      <FormField
        label="Tên hiển thị (không bắt buộc)"
        autoComplete="nickname"
        error={errors.displayName?.message}
        {...register('displayName', { setValueAs: optional })}
      />
      {serverError ? <ServerError>{serverError}</ServerError> : null}
      <SubmitButton busy={isSubmitting} label="Tạo tài khoản" busyLabel="Đang tạo tài khoản…" />
      <p className="text-center text-sm text-muted-foreground">
        Đã có tài khoản?{' '}
        <Link href="/login" className="font-semibold text-brand-ink underline underline-offset-4">
          Đăng nhập
        </Link>
      </p>
    </form>
  );
}
