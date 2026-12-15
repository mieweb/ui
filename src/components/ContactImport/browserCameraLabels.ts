const english = {
  cameraPreview: 'Live camera preview',
  cameraGuideQr: 'Hold the QR code inside the camera view until it is read.',
  cameraGuideLicense:
    'Hold the barcode on the back of the license inside the camera view until it is read.',
  cameraGuideCard: 'Fit the business card in the camera view, then capture it.',
  captureCard: 'Capture card',
  readingCard: 'Reading card…',
  cancelScan: 'Cancel scan',
};
const arabic: typeof english = {
  cameraPreview: 'معاينة الكاميرا المباشرة',
  cameraGuideQr: 'ضع رمز QR داخل إطار الكاميرا حتى تتم قراءته.',
  cameraGuideLicense:
    'ضع الرمز الشريطي على ظهر الرخصة داخل إطار الكاميرا حتى تتم قراءته.',
  cameraGuideCard: 'ضع بطاقة العمل داخل إطار الكاميرا، ثم التقطها.',
  captureCard: 'التقاط البطاقة',
  readingCard: 'جارٍ قراءة البطاقة…',
  cancelScan: 'إلغاء المسح',
};
export const browserCameraLabels = (locale: string) =>
  locale.startsWith('ar') ? arabic : english;
export type BrowserCameraLabels = typeof english;
