'use client';

import { LogOut } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { ModePicker } from '@/components/corrections/mode-picker';
import { AvatarSection } from '@/components/settings/avatar-section';
import { DeleteAccountSection } from '@/components/settings/delete-account-section';
import { PasswordForm } from '@/components/settings/password-form';
import { PreferencesForm } from '@/components/settings/preferences-form';
import { useAuth } from '@/lib/auth/auth-provider';
import { MEMORY_COPY } from '@/lib/memory/copy';

/** T053: the learner's settings — preferences, password and sign-out. */
export function SettingsView() {
  const { user, signOut } = useAuth();
  const router = useRouter();
  // RequireSession renders this only once signed in.
  if (!user) return null;

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="preferences" className="flex flex-col gap-4">
        <h2 id="preferences" className="text-lg font-semibold">
          Hồ sơ và tuỳ chọn
        </h2>
        {/* key: a profile saved elsewhere (another tab) resets the draft. */}
        <PreferencesForm key={user.id} me={user} />
      </section>
      <section aria-labelledby="corrections" className="flex flex-col gap-4 border-t pt-6">
        <h2 id="corrections" className="text-lg font-semibold">
          Cách sửa lỗi
        </h2>
        <p className="text-sm text-muted-foreground">
          Chọn lúc nào bạn AI sửa lỗi khi bạn nói. Lựa chọn được nhớ cho các buổi sau và có thể đổi
          ngay trong lúc trò chuyện.
        </p>
        <ModePicker />
      </section>
      <section aria-labelledby="memories" className="flex flex-col gap-4 border-t pt-6">
        <h2 id="memories" className="text-lg font-semibold">
          {MEMORY_COPY.pageTitle}
        </h2>
        <p className="text-sm text-muted-foreground">{MEMORY_COPY.settingsHint}</p>
        <Link
          href="/settings/memories"
          className="w-fit rounded-lg border bg-card px-4 py-2 text-sm hover:bg-accent"
        >
          {MEMORY_COPY.settingsLink}
        </Link>
      </section>
      <section aria-labelledby="avatar-setting" className="flex flex-col gap-4 border-t pt-6">
        <h2 id="avatar-setting" className="text-lg font-semibold">
          Nhân vật
        </h2>
        <p className="text-sm text-muted-foreground">
          Chọn cách hiển thị bạn AI khi luyện nói. Nếu thiết bị không hỗ trợ 3D, ứng dụng tự dùng
          nhân vật 2D.
        </p>
        <AvatarSection />
      </section>
      <section aria-labelledby="password" className="flex flex-col gap-4 border-t pt-6">
        <h2 id="password" className="text-lg font-semibold">
          Mật khẩu
        </h2>
        <p className="text-sm text-muted-foreground">
          {user.hasPassword
            ? 'Đổi mật khẩu đăng nhập bằng email. Thiết bị này vẫn đăng nhập.'
            : 'Tài khoản của bạn chưa có mật khẩu. Tạo một mật khẩu để đăng nhập bằng email.'}
        </p>
        <PasswordForm hasPassword={user.hasPassword} />
      </section>
      <section className="border-t pt-6">
        <button
          type="button"
          onClick={() => void signOut().then(() => router.push('/login'))}
          className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm hover:bg-accent"
        >
          <LogOut aria-hidden className="size-4" />
          Đăng xuất
        </button>
      </section>
      <DeleteAccountSection hasPassword={user.hasPassword} />
    </div>
  );
}
