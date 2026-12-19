export interface ReportReadyToast {
  sessionId: string;
}

type Listener = () => void;

let latestToast: ReportReadyToast | null = null;
const listeners = new Set<Listener>();

function emit() {
  for (const listener of listeners) listener();
}

export function notifyReportReady(sessionId: string): void {
  latestToast = { sessionId };
  emit();
}

export function dismissReportToast(): void {
  latestToast = null;
  emit();
}

export const reportToastStore = {
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getSnapshot(): ReportReadyToast | null {
    return latestToast;
  },
};
