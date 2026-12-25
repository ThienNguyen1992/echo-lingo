import type { Metadata } from 'next';

import { AuthShell } from '@/components/auth/auth-shell';
import { RegisterForm } from '@/components/auth/register-form';
import { GoogleSignInButton, OrDivider } from '@/components/google-sign-in-button';

export const metadata: Metadata = { title: 'Đăng ký' };

export default function RegisterPage() {
  return (
    <AuthShell
      title="Tạo tài khoản"
      description="Lưu tiến độ luyện nói và nhận gợi ý theo trình độ của bạn."
    >
      <GoogleSignInButton mode="signup" />
      <OrDivider />
      <RegisterForm />
    </AuthShell>
  );
}
