import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

import type { StorageProvider, UploadParams, UploadResult } from './types';

export type S3StorageProviderConfig = {
  region: string;
  bucket: string;
  /** Omit to fall back to the ambient AWS credential chain (IAM role, etc.). */
  accessKeyId?: string;
  secretAccessKey?: string;
};

/**
 * S3-backed storage provider. Uploads objects, mints time-limited signed URLs
 * for retrieval, and deletes objects. Credentials are optional so deployments
 * using IAM roles can rely on the default credential provider chain.
 */
export class S3StorageProvider implements StorageProvider {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly region: string;

  constructor(config: S3StorageProviderConfig) {
    this.client = new S3Client({
      region: config.region,
      ...(config.accessKeyId && config.secretAccessKey
        ? {
            credentials: {
              accessKeyId: config.accessKeyId,
              secretAccessKey: config.secretAccessKey,
            },
          }
        : {}),
    });
    this.bucket = config.bucket;
    this.region = config.region;
  }

  async upload(params: UploadParams): Promise<UploadResult> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: params.key,
        Body: params.body,
        ContentType: params.contentType,
        Metadata: params.metadata,
      }),
    );

    return {
      key: params.key,
      url: `https://${this.bucket}.s3.${this.region}.amazonaws.com/${params.key}`,
    };
  }

  async getSignedUrl(key: string, expiresInSeconds = 900): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      { expiresIn: expiresInSeconds },
    );
  }

  async delete(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }
}
