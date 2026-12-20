import type { Metadata } from 'next';

import { AuthShell } from '@/components/auth/auth-shell';
import { DeletedNotice } from '@/components/auth/deleted-notice';
import { LoginForm } from '@/components/auth/login-form';
import { GoogleSignInButton, OrDivider } from '@/components/google-sign-in-button';

export const metadata: Metadata = { title: 'Đăng nhập' };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ deleted?: string }>;
}) {
  const { deleted } = await searchParams;
  return (
    <AuthShell title="Đăng nhập" description="Tiếp tục luyện nói tiếng Anh cùng EchoLingo.">
      {deleted === '1' && <DeletedNotice />}
      <GoogleSignInButton mode="signin" />
      <OrDivider />
      <LoginForm />
    </AuthShell>
  );
}
