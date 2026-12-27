'use client';

import { SetPasswordRequest } from '@echo-lingo/contracts';
import { useState } from 'react';
import { z } from 'zod';

import { FormField } from '@/components/auth/form-field';
import { type Notice, SaveRow } from '@/components/settings/save-row';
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
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setNotice(null);
    const checked = SetPasswordRequest.safeParse({ newPassword, confirmPassword });
    if (!checked.success) {
      setErrors(fieldErrors(checked.error.issues.map((i) => ({ path: i.path.join('.') }))));
      setNotice({ ok: false, text: 'Chưa lưu được. Hãy xem lại các ô đang báo lỗi.' });
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await apiAuthed('/api/users/me/password', z.unknown(), {
        method: 'POST',
        body: JSON.stringify(checked.data),
        headers: { 'content-type': 'application/json' },
      });
      setNewPassword('');
      setConfirmPassword('');
      setNotice({ ok: true, text: 'Đã đặt mật khẩu mới.' });
    } catch (error) {
      setNotice({ ok: false, text: authErrorMessage(error) });
    }
    setSaving(false);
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
      <SaveRow
        saving={saving}
        label={hasPassword ? 'Đổi mật khẩu' : 'Tạo mật khẩu'}
        notice={notice}
        setNotice={setNotice}
      />
    </form>
  );
}
