export declare function theaterFixture(): Promise<{
  endpoint: string
  headers(user: string, org?: string, area?: string): Record<string, string>
  close(): Promise<void>
}>
