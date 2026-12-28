import Link from 'next/link';

import { MascotNote } from '@/components/mascot';

export default function NotFound() {
  return (
    <MascotNote mood="thinking" className="mx-auto my-10 max-w-xl">
      <h1 className="text-2xl font-bold">Không tìm thấy trang này</h1>
      <p className="text-sm text-muted-foreground">
        Địa chỉ có thể đã gõ sai, hoặc trang đã được chuyển đi.
      </p>
      <Link
        href="/"
        className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
      >
        Về trang chủ
      </Link>
    </MascotNote>
  );
}
