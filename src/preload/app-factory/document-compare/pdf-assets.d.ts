declare module 'pdfjs-dist/build/pdf.worker.mjs' {
  export const WorkerMessageHandler: unknown
}

declare module 'document-compare-pdf-cmaps' {
  const maps: Record<string, string>
  export default maps
}

declare module 'document-compare-pdf-fonts' {
  const fonts: Record<string, string>
  export default fonts
}

declare module 'document-compare-pdf-samples' {
  const samples: { left: string; right: string }
  export default samples
}
