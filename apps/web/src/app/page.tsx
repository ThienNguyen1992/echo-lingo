import Link from 'next/link';

export default function HomePage() {
  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-4 py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Chào mừng đến với EchoLingo</h1>
      <p className="text-muted-foreground">
        Người bạn luyện nói tiếng Anh bằng AI: trò chuyện theo chủ đề, chấm phát âm và theo dõi tiến
        bộ của bạn.
      </p>
      <Link
        href="/dashboard"
        className="w-fit rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
      >
        Bắt đầu
      </Link>
    </section>
  );
}
