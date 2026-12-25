/** Submit button + "saved" note shared by the settings forms. */
export function SaveRow({
  state,
  label,
  savedLabel,
  primary = false,
}: {
  state: 'idle' | 'saving' | 'saved';
  label: string;
  savedLabel: string;
  primary?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <button
        type="submit"
        disabled={state === 'saving'}
        className={
          primary
            ? 'w-fit rounded-lg bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50'
            : 'w-fit rounded-lg border bg-card px-4 py-2 hover:bg-accent disabled:opacity-50'
        }
      >
        {state === 'saving' ? 'Đang lưu…' : label}
      </button>
      {state === 'saved' && (
        <span role="status" className="text-sm text-muted-foreground">
          {savedLabel}
        </span>
      )}
    </div>
  );
}
