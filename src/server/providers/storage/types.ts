export type UploadParams = {
  /** Object key (path) within the bucket. */
  key: string;
  /** Object content. Buffers/byte arrays are uploaded verbatim; strings as UTF-8. */
  body: Buffer | Uint8Array | string;
  contentType?: string;
  /** Optional user metadata attached to the stored object. */
  metadata?: Record<string, string>;
};

export type UploadResult = {
  key: string;
  /** Best-effort public/reference URL. Use `getSignedUrl` for time-limited access. */
  url: string;
};

export interface StorageProvider {
  upload(params: UploadParams): Promise<UploadResult>;
  getSignedUrl(key: string, expiresInSeconds?: number): Promise<string>;
  delete(key: string): Promise<void>;
}
