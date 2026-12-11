import { RecordingStorage } from './recording-storage';
import type { StoredRecording } from './recording-storage';

/** In-memory `RecordingStorage` for tests (no MinIO). Set `failing` to make every call fail. */
export class MemoryRecordingStorage extends RecordingStorage {
  readonly objects = new Map<string, StoredRecording>();
  failing = false;

  put(key: string, data: Uint8Array, mime: string): Promise<void> {
    if (this.failing) return Promise.reject(new Error('storage down'));
    this.objects.set(key, { data: Buffer.from(data), mime });
    return Promise.resolve();
  }

  get(key: string): Promise<StoredRecording | null> {
    if (this.failing) return Promise.reject(new Error('storage down'));
    return Promise.resolve(this.objects.get(key) ?? null);
  }

  deleteByPrefix(prefix: string): Promise<number> {
    if (this.failing) return Promise.reject(new Error('storage down'));
    const doomed = [...this.objects.keys()].filter((key) => key.startsWith(prefix));
    for (const key of doomed) this.objects.delete(key);
    return Promise.resolve(doomed.length);
  }
}
