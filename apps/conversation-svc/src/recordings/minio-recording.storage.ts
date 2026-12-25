import { APP_CONFIG } from '@echo-lingo/nest-common';
import { Inject, Injectable } from '@nestjs/common';
import { Client } from 'minio';

import type { ConversationConfig } from '../config/env.schema';

import { RecordingStorage } from './recording-storage';
import type { StoredRecording } from './recording-storage';

type MinioConfig = Pick<
  ConversationConfig,
  'MINIO_ENDPOINT' | 'MINIO_ACCESS_KEY' | 'MINIO_SECRET_KEY' | 'MINIO_BUCKET'
>;

const isMissing = (error: unknown): boolean => {
  const code = (error as { code?: unknown } | null)?.code;
  return code === 'NoSuchKey' || code === 'NotFound';
};

/**
 * Adapter pattern: `RecordingStorage` on MinIO through the `minio` client, with the service
 * account limited to the recordings bucket (infra/minio/init.sh). The endpoint is the internal
 * address; the browser never talks to MinIO, recordings are streamed by conversation-svc.
 */
@Injectable()
export class MinioRecordingStorage extends RecordingStorage {
  private readonly client: Client;
  private readonly bucket: string;

  constructor(@Inject(APP_CONFIG) config: MinioConfig) {
    super();
    const endpoint = new URL(config.MINIO_ENDPOINT);
    this.client = new Client({
      endPoint: endpoint.hostname,
      port: Number(endpoint.port) || (endpoint.protocol === 'https:' ? 443 : 80),
      useSSL: endpoint.protocol === 'https:',
      accessKey: config.MINIO_ACCESS_KEY,
      secretKey: config.MINIO_SECRET_KEY,
    });
    this.bucket = config.MINIO_BUCKET;
  }

  async put(key: string, data: Uint8Array, mime: string): Promise<void> {
    await this.client.putObject(this.bucket, key, Buffer.from(data), data.byteLength, {
      'Content-Type': mime,
    });
  }

  async get(key: string): Promise<StoredRecording | null> {
    try {
      const stat = await this.client.statObject(this.bucket, key);
      const stream = await this.client.getObject(this.bucket, key);
      const chunks: Buffer[] = [];
      for await (const chunk of stream) chunks.push(chunk as Buffer);
      const mime = (stat.metaData as Record<string, string> | undefined)?.['content-type'];
      return { data: Buffer.concat(chunks), mime: mime ?? 'application/octet-stream' };
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  async deleteByPrefix(prefix: string): Promise<number> {
    const keys: string[] = [];
    for await (const object of this.client.listObjectsV2(this.bucket, prefix, true)) {
      if (object.name) keys.push(object.name);
    }
    if (keys.length > 0) await this.client.removeObjects(this.bucket, keys);
    return keys.length;
  }
}
