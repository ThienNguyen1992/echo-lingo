import Link from 'next/link';

import { BrandLogo } from '@/components/brand-logo';

/** Footer of the public pages (landing, sign in, sign up). */
export function SiteFooter() {
  return (
    <footer className="mt-auto border-t bg-card">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-2">
          <BrandLogo />
          <p className="max-w-xs text-sm text-muted-foreground">
            Người bạn luyện nói tiếng Anh bằng AI dành cho người Việt.
          </p>
        </div>
        <nav aria-label="Liên kết chân trang" className="flex gap-6 text-sm font-medium">
          <Link href="/login" className="hover:text-brand-ink hover:underline">
            Đăng nhập
          </Link>
          <Link href="/register" className="hover:text-brand-ink hover:underline">
            Đăng ký
          </Link>
        </nav>
      </div>
      <p className="border-t px-4 py-4 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} EchoLingo. Đồ án môn Thiết kế phần mềm nâng cao.
      </p>
    </footer>
  );
}
