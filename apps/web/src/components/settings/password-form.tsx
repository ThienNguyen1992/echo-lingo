'use client';

import { SetPasswordRequest } from '@echo-lingo/contracts';
import { useState } from 'react';
import { z } from 'zod';

import { FormField } from '@/components/auth/form-field';
import { ServerError } from '@/components/auth/form-parts';
import { SaveRow } from '@/components/settings/save-row';
import { apiAuthed } from '@/lib/api-client';
import { authErrorMessage } from '@/lib/auth/messages';
import { fieldErrors } from '@/lib/settings-copy';

/**
 * T053 (FR-027): set a new password — also for accounts that only used Google so far. This
 * device stays signed in.
 */
export function PasswordForm({ hasPassword }: { hasPassword: boolean }) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [serverError, setServerError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setServerError(null);
    const checked = SetPasswordRequest.safeParse({ newPassword, confirmPassword });
    if (!checked.success) {
      setErrors(fieldErrors(checked.error.issues.map((i) => ({ path: i.path.join('.') }))));
      return;
    }
    setErrors({});
    setState('saving');
    try {
      await apiAuthed('/api/users/me/password', z.unknown(), {
        method: 'POST',
        body: JSON.stringify(checked.data),
        headers: { 'content-type': 'application/json' },
      });
      setNewPassword('');
      setConfirmPassword('');
      setState('saved');
    } catch (error) {
      setServerError(authErrorMessage(error));
      setState('idle');
    }
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} noValidate className="flex max-w-sm flex-col gap-4">
      <FormField
        label="Mật khẩu mới"
        name="newPassword"
        type="password"
        autoComplete="new-password"
        value={newPassword}
        onChange={(e) => setNewPassword(e.target.value)}
        error={errors.newPassword}
      />
      <FormField
        label="Nhập lại mật khẩu mới"
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        value={confirmPassword}
        onChange={(e) => setConfirmPassword(e.target.value)}
        error={errors.confirmPassword}
      />
      {serverError && <ServerError>{serverError}</ServerError>}
      <SaveRow
        state={state}
        label={hasPassword ? 'Đổi mật khẩu' : 'Tạo mật khẩu'}
        savedLabel="Đã đặt mật khẩu mới."
      />
    </form>
  );
}
