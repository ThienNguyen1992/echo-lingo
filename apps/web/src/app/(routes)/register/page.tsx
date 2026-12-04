import type { Metadata } from 'next';

import { PlaceholderPage } from '@/components/placeholder-page';

export const metadata: Metadata = { title: 'Đăng ký' };

export default function RegisterPage() {
  return (
    <PlaceholderPage
      title="Đăng ký"
      description="Tạo tài khoản để lưu tiến độ luyện nói của bạn."
    />
  );
}
