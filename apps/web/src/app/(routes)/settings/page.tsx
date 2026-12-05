import type { Metadata } from 'next';

import { SettingsView } from '@/components/settings/settings-view';

export const metadata: Metadata = { title: 'Cài đặt' };

/** T053 (User Story 4). In the `(routes)` group so RequireSession guards it; URL /settings. */
export default function SettingsPage() {
  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-6 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Cài đặt</h1>
        <p className="text-muted-foreground">
          Thay đổi hồ sơ, giọng và tốc độ của AI, cách lưu bản ghi và mật khẩu.
        </p>
      </header>
      <SettingsView />
    </section>
  );
}
