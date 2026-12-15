// Version 0.11 ships its declarations but omits their path from its exports map.
declare module 'tesseract-wasm' {
  export const OCRClient: typeof import('../../node_modules/tesseract-wasm/dist/ocr-client').OCRClient;
}
