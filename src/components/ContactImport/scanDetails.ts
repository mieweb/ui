import { captureText, type ScanMode, type ScanResult } from './contactImport';

export const MAX_SCAN_DETAILS_BYTES = 32_768;
export interface ScanDetails {
  rawText: string;
  displayText: string;
  notesText: string;
}

const encoder = new TextEncoder();
function bounded(text: string) {
  if (
    text.length > MAX_SCAN_DETAILS_BYTES ||
    encoder.encode(text).byteLength > MAX_SCAN_DETAILS_BYTES
  )
    throw new Error('scanInvalid');
  return text;
}

/** Keep unmapped fields available for review. The caller explicitly opts in before storing Notes. */
export function formatScanDetails(
  mode: ScanMode,
  result: ScanResult
): ScanDetails {
  const rawText = bounded(captureText(mode, result));
  const displayText = bounded(
    rawText.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, (char) => {
      if (char === '\n') return char;
      if (char === '\r') return '\\r';
      const hex = char.codePointAt(0)!.toString(16);
      return hex.length <= 4
        ? '\\u' + hex.padStart(4, '0')
        : '\\u{' + hex + '}';
    })
  );
  return { rawText, displayText, notesText: displayText };
}
