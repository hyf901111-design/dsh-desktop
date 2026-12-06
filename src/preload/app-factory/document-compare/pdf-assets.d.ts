declare module 'pdfjs-dist/build/pdf.worker.mjs' {
  export const WorkerMessageHandler: unknown
}

declare module 'document-compare-pdf-cmaps' {
  const maps: Record<string, string>
  export default maps
}
