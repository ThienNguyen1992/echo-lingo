import { CircleCheck, CircleX, X } from 'lucide-react';
import { useEffect } from 'react';

/** What the last press of the button ended in. */
export type Notice = { ok: boolean; text: string };

const SUCCESS_MS = 4000;

/** Submit button of the settings forms; its result is told by a toast at the top of the screen. */
export function SaveRow({
  saving,
  label,
  notice,
  setNotice,
  primary = false,
}: {
  saving: boolean;
  label: string;
  notice: Notice | null;
  setNotice: (notice: null) => void;
  primary?: boolean;
}) {
  return (
    <>
      <button
        type="submit"
        disabled={saving}
        className={
          primary
            ? 'w-fit rounded-lg bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50'
            : 'w-fit rounded-lg border bg-card px-4 py-2 hover:bg-accent disabled:opacity-50'
        }
      >
        {saving ? 'Đang lưu…' : label}
      </button>
      {notice && <Toast notice={notice} setNotice={setNotice} />}
    </>
  );
}

/** A success closes itself; a failure stays until it is closed or the learner tries again. */
function Toast({ notice, setNotice }: { notice: Notice; setNotice: (notice: null) => void }) {
  useEffect(() => {
    if (!notice.ok) return;
    const timer = setTimeout(() => setNotice(null), SUCCESS_MS);
    return () => clearTimeout(timer);
  }, [notice, setNotice]);

  const Icon = notice.ok ? CircleCheck : CircleX;
  return (
    <div
      role={notice.ok ? 'status' : 'alert'}
      className="fixed inset-x-0 top-4 z-50 mx-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm shadow-lg"
    >
      <Icon
        aria-hidden
        className={`size-5 shrink-0 ${notice.ok ? 'text-emerald-600' : 'text-destructive'}`}
      />
      <span className="font-medium">{notice.text}</span>
      <button
        type="button"
        onClick={() => setNotice(null)}
        aria-label="Đóng thông báo"
        className="rounded p-1 hover:bg-accent"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}
