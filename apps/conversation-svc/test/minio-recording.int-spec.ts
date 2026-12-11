import { randomUUID } from 'node:crypto';

import { MinioRecordingStorage } from '../src/recordings/minio-recording.storage';

// T084 (feature 004, US7): the MinIO adapter against a real server. Skipped unless MINIO_ENDPOINT
// (with MINIO_ACCESS_KEY, MINIO_SECRET_KEY and MINIO_BUCKET) points at one, e.g. the compose
// stack: MINIO_ENDPOINT=http://localhost:9000 (publish the port for the test).

const endpoint = process.env['MINIO_ENDPOINT'];
const describeWithMinio = endpoint ? describe : describe.skip;

describeWithMinio('MinioRecordingStorage', () => {
  const storage = new MinioRecordingStorage({
    MINIO_ENDPOINT: endpoint ?? 'http://127.0.0.1:9000',
    MINIO_ACCESS_KEY: process.env['MINIO_ACCESS_KEY'] ?? '',
    MINIO_SECRET_KEY: process.env['MINIO_SECRET_KEY'] ?? '',
    MINIO_BUCKET: process.env['MINIO_BUCKET'] || 'voice-recordings',
  });
  const user = randomUUID();
  const other = randomUUID();

  afterAll(async () => {
    await storage.deleteByPrefix(`${user}/`);
    await storage.deleteByPrefix(`${other}/`);
  });

  it('puts an object and gets the same bytes and MIME type back', async () => {
    const key = `${user}/s1/m1`;
    await storage.put(key, Buffer.from('recording-bytes'), 'audio/webm;codecs=opus');
    const stored = await storage.get(key);
    expect(stored?.data.toString()).toBe('recording-bytes');
    expect(stored?.mime).toBe('audio/webm;codecs=opus');
  });

  it('answers null for an object that does not exist', async () => {
    expect(await storage.get(`${user}/none/none`)).toBeNull();
  });

  it('deletes by prefix: all of one learner, nothing of another', async () => {
    await storage.put(`${user}/s1/m2`, Buffer.from('a'), 'audio/webm');
    await storage.put(`${user}/s2/m3`, Buffer.from('b'), 'audio/webm');
    await storage.put(`${other}/s1/m1`, Buffer.from('c'), 'audio/webm');
    expect(await storage.deleteByPrefix(`${user}/`)).toBeGreaterThanOrEqual(2);
    expect(await storage.get(`${user}/s2/m3`)).toBeNull();
    expect(await storage.get(`${other}/s1/m1`)).not.toBeNull();
    expect(await storage.deleteByPrefix(`${user}/`)).toBe(0);
  });
});
