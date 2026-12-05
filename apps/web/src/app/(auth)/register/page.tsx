import type { Metadata } from 'next';

import { RegisterForm } from '@/components/auth/register-form';
import { GoogleSignInButton, OrDivider } from '@/components/google-sign-in-button';

export const metadata: Metadata = { title: 'Đăng ký' };

export default function RegisterPage() {
  return (
    <section className="mx-auto flex w-full max-w-sm flex-col gap-6 py-10">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Tạo tài khoản</h1>
        <p className="text-sm text-muted-foreground">
          Lưu tiến độ luyện nói và nhận gợi ý theo trình độ của bạn.
        </p>
      </div>
      <GoogleSignInButton mode="signup" />
      <OrDivider />
      <RegisterForm />
    </section>
  );
}
