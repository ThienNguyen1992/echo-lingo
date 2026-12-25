'use client';

import { DeleteAccountRequest } from '@echo-lingo/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { z } from 'zod';

import { FormField } from '@/components/auth/form-field';
import { ServerError } from '@/components/auth/form-parts';
import type { ConfirmationKind } from '@/lib/account/deletion';
import {
  AFTER_DELETE_PATH,
  canConfirmDeletion,
  confirmationKindOf,
  DELETE_ACCOUNT_COPY as COPY,
  deleteErrorMessage,
  deleteRequestBody,
} from '@/lib/account/deletion';
import { ApiError, apiAuthed } from '@/lib/api-client';

/**
 * Feature 015 (US1, US2): delete the account for good. A password account types its password; a
 * Google-only account types its own e-mail. Nothing is sent until the learner confirms, and a
 * wrong confirmation leaves everything as it was.
 */
export function DeleteAccountSection({ hasPassword }: { hasPassword: boolean }) {
  const router = useRouter();
  const kind = confirmationKindOf(hasPassword);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setOpen(false);
    setValue('');
    setError(null);
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !canConfirmDeletion(kind, value)) return;
    setError(null);
    setBusy(true);
    try {
      const body = DeleteAccountRequest.parse(deleteRequestBody(kind, value));
      await apiAuthed('/api/users/me', z.unknown(), {
        method: 'DELETE',
        body: JSON.stringify(body),
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
      });
      // The local sign-out happens on the login page (DeletedNotice): clearing it here would let
      // RequireSession send the learner to /login?returnTo=/settings before this navigation ends.
      router.replace(AFTER_DELETE_PATH);
    } catch (failure) {
      setError(
        deleteErrorMessage(
          kind,
          failure instanceof ApiError ? { status: failure.status, code: failure.body?.code } : null,
        ),
      );
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="delete-account" className="flex flex-col gap-4 border-t pt-6">
      <h2 id="delete-account" className="text-lg font-semibold text-destructive">
        {COPY.heading}
      </h2>
      <p className="text-sm text-muted-foreground">{COPY.warning}</p>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="w-fit rounded-lg border border-destructive px-4 py-2 text-sm text-destructive hover:bg-destructive/5"
        >
          {COPY.open}
        </button>
      ) : (
        <ConfirmForm
          kind={kind}
          value={value}
          busy={busy}
          error={error}
          onChange={setValue}
          onSubmit={(e) => void onSubmit(e)}
          onCancel={close}
        />
      )}
    </section>
  );
}

interface ConfirmFormProps {
  kind: ConfirmationKind;
  value: string;
  busy: boolean;
  error: string | null;
  onChange: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
  onCancel: () => void;
}

function ConfirmForm({ kind, value, busy, error, onChange, onSubmit, onCancel }: ConfirmFormProps) {
  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-sm flex-col gap-4">
      <FormField
        label={kind === 'password' ? COPY.passwordLabel : COPY.emailLabel}
        name="deleteConfirmation"
        type={kind === 'password' ? 'password' : 'email'}
        autoComplete={kind === 'password' ? 'current-password' : 'off'}
        hint={kind === 'email' ? COPY.emailHint : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {error && <ServerError>{error}</ServerError>}
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={busy || !canConfirmDeletion(kind, value)}
          className="w-fit rounded-lg bg-destructive px-4 py-2 text-sm text-white disabled:opacity-50"
        >
          {busy ? COPY.deleting : COPY.confirm}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="w-fit rounded-lg border bg-card px-4 py-2 text-sm hover:bg-accent disabled:opacity-50"
        >
          {COPY.cancel}
        </button>
      </div>
    </form>
  );
}
