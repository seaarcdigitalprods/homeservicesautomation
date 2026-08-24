import type { StorageProvider, UploadParams, UploadResult } from './types';

type StoredObject = {
  body: UploadParams['body'];
  contentType?: string;
  metadata?: Record<string, string>;
};

/**
 * In-memory storage provider for tests. Stores objects in a Map and mints
 * deterministic placeholder URLs without any I/O.
 *
 * Test doubles are constructor-based and env-independent: tests create and
 * inject the instance directly rather than relying on the factory.
 */
export class TestStorageProvider implements StorageProvider {
  private readonly store = new Map<string, StoredObject>();

  async upload(params: UploadParams): Promise<UploadResult> {
    this.store.set(params.key, {
      body: params.body,
      contentType: params.contentType,
      metadata: params.metadata,
    });
    return { key: params.key, url: `s3://test-bucket/${params.key}` };
  }

  async getSignedUrl(key: string, expiresInSeconds = 900): Promise<string> {
    if (!this.store.has(key)) {
      throw new Error(`TestStorageProvider: object not found for key "${key}"`);
    }
    return `https://test-bucket.s3.local/${key}?expires=${expiresInSeconds}`;
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  /** Test helper: whether an object exists for the given key. */
  has(key: string): boolean {
    return this.store.has(key);
  }

  /** Test helper: all stored keys. */
  get keys(): string[] {
    return [...this.store.keys()];
  }
}
