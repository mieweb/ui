/* global ImageData */
import { BarcodeFormat, QRCodeWriter } from '@zxing/library';
import { describe, expect, it } from 'vitest';
import { createBarcodeReader } from './browserContactRecognition';

function frame(
  width: number,
  height: number,
  isBlack: (x: number, y: number) => boolean
): ImageData {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const offset = 4 * (y * width + x);
      if (isBlack(x, y)) data.fill(0, offset, offset + 3);
    }
  return { width, height, data, colorSpace: 'srgb' } as ImageData;
}

describe('browser barcode recognition', () => {
  it('decodes a real contact QR frame to the exact original text', () => {
    const text = 'MECARD:N:Brown,Alex;TEL:+15550101234;;';
    const code = new QRCodeWriter().encode(
      text,
      BarcodeFormat.QR_CODE,
      160,
      160,
      new Map()
    );
    const image = frame(160, 160, (x, y) => code.get(x, y));
    expect(createBarcodeReader('qr')(image)).toBe(text);
    expect(createBarcodeReader('driversLicense')(image)).toBeUndefined();
  });

  it('decodes PDF417 pixels and ignores other frames while aiming', () => {
    // Independent pdf417gen encoding of "MIE PDF417" (two columns, correction level 1).
    const rows = [
      [130728, 125680, 108640, 71360, 125680, 260649],
      [130728, 125472, 107396, 110714, 129720, 260649],
      [130728, 120312, 92216, 119034, 86496, 260649],
      [130728, 89720, 121112, 68708, 89720, 260649],
      [130728, 125838, 120624, 92100, 120624, 260649],
      [130728, 125904, 113926, 114216, 125892, 260649],
    ].map((row) => row.map((word) => word.toString(2)).join(''));
    const image = frame(
      230,
      60,
      (x, y) =>
        rows[Math.floor((y - 12) / 6)]?.[Math.floor((x - 12) / 2)] === '1'
    );
    const read = createBarcodeReader('driversLicense');
    expect(read(frame(230, 60, () => false))).toBeUndefined();
    expect(read(image)).toBe('MIE PDF417');
    expect(createBarcodeReader('qr')(image)).toBeUndefined();
  });
});
