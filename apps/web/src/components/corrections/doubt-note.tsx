/** Accuracy First: places only one of the two models finds strange. A nudge to look again, not a correction. */
export function DoubtNote({ doubts }: { doubts: readonly string[] }) {
  if (doubts.length === 0) return null;
  return (
    <aside
      aria-label="Chỗ nên xem lại"
      className="rise-in flex w-full max-w-[85%] flex-col gap-1 rounded-xl border border-dashed bg-card p-3 text-sm"
    >
      <p>Bạn xem lại chỗ này nhé:</p>
      <ul className="list-disc pl-5">
        {doubts.map((words) => (
          <li key={words} lang="en" className="font-medium">
            {words}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        Máy chưa chắc chỗ này sai. Nếu bạn thấy đúng thì cứ bỏ qua.
      </p>
    </aside>
  );
}
