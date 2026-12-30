declare const worker: {
  fetch(request: Request, env: {
    RELEASE_UPLOAD_TOKEN: string
    RELEASE_VERSION: string
    RELEASE_NAMESPACE?: 'windows-preview'
    SHERLOCK_RELEASES: {
      get?(key: string, options: { range: { offset: number; length: number } }): Promise<{
        size: number
        range?: { offset: number; length: number }
        arrayBuffer(): Promise<ArrayBuffer>
      } | null>
      createMultipartUpload(key: string, options?: unknown): Promise<{ uploadId: string }>
      resumeMultipartUpload?(key: string, uploadId: string): unknown
    }
  }): Promise<Response>
}

export default worker
