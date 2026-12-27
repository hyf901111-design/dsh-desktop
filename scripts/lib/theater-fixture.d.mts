export declare function theaterFixture(): Promise<{
  endpoint: string
  headers(user: string, org?: string, area?: string): Record<string, string>
  run(sql: string, ...params: (string | number | null)[]): Promise<unknown>
  close(): Promise<void>
}>
