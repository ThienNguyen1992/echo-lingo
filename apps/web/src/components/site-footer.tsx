import { LogIn, UserPlus } from 'lucide-react';
import Link from 'next/link';

import { BrandLogo } from '@/components/brand-logo';

const button =
  'inline-flex h-11 items-center justify-center gap-2 rounded-lg border-2 px-5 text-sm font-semibold shadow-sm transition';

/** Footer of the public pages (landing, sign in, sign up). */
export function SiteFooter() {
  return (
    <footer className="mt-auto border-t-4 border-primary bg-card">
      <div className="mx-auto flex max-w-300 flex-col items-center gap-6 px-4 py-10 text-center sm:px-6 md:flex-row md:justify-between md:text-left">
        <div className="flex flex-col items-center gap-3 md:items-start">
          <BrandLogo />
          <p className="max-w-xs text-sm text-muted-foreground">
            Người bạn luyện nói tiếng Anh bằng AI dành cho người Việt.
          </p>
        </div>
        <nav
          aria-label="Liên kết chân trang"
          className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row"
        >
          <Link
            href="/login"
            className={`${button} border-primary bg-card text-brand-ink hover:bg-brand-soft`}
          >
            <LogIn aria-hidden className="size-4" />
            Đăng nhập
          </Link>
          <Link
            href="/register"
            className={`${button} border-brand-ink bg-primary text-primary-foreground hover:brightness-95`}
          >
            <UserPlus aria-hidden className="size-4" />
            Đăng ký
          </Link>
        </nav>
      </div>
      <p className="bg-brand-soft px-4 py-4 text-center text-xs text-foreground">
        © {new Date().getFullYear()} EchoLingo. Đồ án môn Thiết kế phần mềm nâng cao.
      </p>
    </footer>
  );
}
