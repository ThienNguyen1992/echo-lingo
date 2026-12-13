import type { Metadata } from 'next';

import { AuthShell } from '@/components/auth/auth-shell';
import { LoginForm } from '@/components/auth/login-form';
import { GoogleSignInButton, OrDivider } from '@/components/google-sign-in-button';

export const metadata: Metadata = { title: 'Đăng nhập' };

export default function LoginPage() {
  return (
    <AuthShell title="Đăng nhập" description="Tiếp tục luyện nói tiếng Anh cùng EchoLingo.">
      <GoogleSignInButton mode="signin" />
      <OrDivider />
      <LoginForm />
    </AuthShell>
  );
}
