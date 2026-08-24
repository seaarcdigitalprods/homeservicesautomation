import { S3StorageProvider } from './s3';
import { TestStorageProvider } from './test';
import type { StorageProvider } from './types';

export * from './types';
export { S3StorageProvider } from './s3';
export type { S3StorageProviderConfig } from './s3';
export { TestStorageProvider } from './test';

let _storageProvider: StorageProvider | null = null;

/**
 * Lazily-initialized storage provider singleton. Test doubles are selected by
 * `NODE_ENV=test`; production uses the S3-backed implementation reading
 * `AWS_REGION`, `AWS_S3_BUCKET`, and optional `AWS_ACCESS_KEY_ID` /
 * `AWS_SECRET_ACCESS_KEY` from the environment.
 */
export function getStorageProvider(): StorageProvider {
  if (!_storageProvider) {
    if (process.env.NODE_ENV === 'test') {
      _storageProvider = new TestStorageProvider();
    } else {
      _storageProvider = new S3StorageProvider({
        region: process.env.AWS_REGION ?? 'us-east-1',
        bucket: process.env.AWS_S3_BUCKET ?? '',
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      });
    }
  }
  return _storageProvider;
}
