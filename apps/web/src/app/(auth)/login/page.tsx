import type { Metadata } from 'next';

import { LoginForm } from '@/components/auth/login-form';
import { GoogleSignInButton, OrDivider } from '@/components/google-sign-in-button';

export const metadata: Metadata = { title: 'Đăng nhập' };

export default function LoginPage() {
  return (
    <section className="mx-auto flex w-full max-w-sm flex-col gap-6 py-10">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Đăng nhập</h1>
        <p className="text-sm text-muted-foreground">
          Tiếp tục luyện nói tiếng Anh cùng EchoLingo.
        </p>
      </div>
      <GoogleSignInButton mode="signin" />
      <OrDivider />
      <LoginForm />
    </section>
  );
}
