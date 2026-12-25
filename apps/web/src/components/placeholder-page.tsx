interface PlaceholderPageProps {
  title: string;
  description: string;
}

/** Temporary content for screens whose feature has not been built yet (FR-014). */
export function PlaceholderPage({ title, description }: PlaceholderPageProps) {
  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-3 py-8 sm:py-10">
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      <p className="text-muted-foreground">{description}</p>
      <p className="w-fit rounded-lg border border-dashed bg-card px-3 py-1.5 text-sm text-muted-foreground">
        Tính năng đang được phát triển.
      </p>
    </section>
  );
}
