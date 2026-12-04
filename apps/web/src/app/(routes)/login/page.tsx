import type { Metadata } from 'next';

import { PlaceholderPage } from '@/components/placeholder-page';

export const metadata: Metadata = { title: 'Đăng nhập' };

export default function LoginPage() {
  return (
    <PlaceholderPage title="Đăng nhập" description="Đăng nhập bằng email hoặc tài khoản Google." />
  );
}
