/* global ImageData */
import {
  BinaryBitmap,
  ChecksumException,
  FormatException,
  HybridBinarizer,
  NotFoundException,
  PDF417Reader,
  QRCodeReader,
  RGBLuminanceSource,
} from '@zxing/library';
import type { ScanMode } from './contactDraft';

/** Reuse the grayscale buffer and reader between frames of a single scan. */
export function createBarcodeReader(mode: Exclude<ScanMode, 'businessCard'>) {
  const reader = mode === 'qr' ? new QRCodeReader() : new PDF417Reader();
  let gray = new Uint8ClampedArray(0);
  return ({ data, width, height }: ImageData): string | undefined => {
    const pixels = width * height;
    if (gray.length !== pixels) gray = new Uint8ClampedArray(pixels);
    for (let i = 0, src = 0; i < pixels; i++, src += 4) {
      gray[i] = (data[src] + 2 * data[src + 1] + data[src + 2]) >>> 2;
    }
    const image = new BinaryBitmap(
      new HybridBinarizer(new RGBLuminanceSource(gray, width, height))
    );
    try {
      return reader.decode(image).getText();
    } catch (error) {
      // An unfocused, partial or absent code is normal while the user aims the camera.
      if (
        error instanceof NotFoundException ||
        error instanceof ChecksumException ||
        error instanceof FormatException
      )
        return;
      throw error;
    }
  };
}
