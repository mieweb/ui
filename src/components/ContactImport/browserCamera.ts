/* global CanvasRenderingContext2D, MediaDevices, PermissionState, PermissionStatus */
import { canUseBusinessCardOcr, readBusinessCardText } from './businessCardOcr';
import type {
  ContactScanCapabilities,
  ContactScanCapability,
} from './contactDraft';

type CameraPermissionPolicy = { allowsFeature: (name: string) => boolean };

function cameraDevices() {
  if (typeof window === 'undefined' || !window.isSecureContext) return;
  const page = document as Document & {
    permissionsPolicy?: CameraPermissionPolicy;
    featurePolicy?: CameraPermissionPolicy;
  };
  const policy = page.permissionsPolicy ?? page.featurePolicy;
  if (policy && !policy.allowsFeature('camera')) return;
  const devices = navigator.mediaDevices;
  if (
    typeof devices?.getUserMedia === 'function' &&
    typeof devices?.enumerateDevices === 'function'
  )
    return devices;
}

interface CardTextDetector {
  detect(image: HTMLCanvasElement): Promise<Array<{ rawValue: string }>>;
}

function cardTextDetector() {
  const Detector = (
    window as Window & { TextDetector?: new () => CardTextDetector }
  ).TextDetector;
  try {
    return Detector ? new Detector() : undefined;
  } catch {
    return undefined;
  }
}

export function releaseCamera(stream: MediaStream) {
  stream.getTracks().forEach((track) => track.stop());
}

/** Prompt only after an explicit action. If a cancelled prompt eventually resolves, dispose of its stream. */
function openCamera(
  devices: MediaDevices,
  signal: AbortSignal
): Promise<MediaStream> {
  return new Promise((resolve, reject) => {
    const abort = () =>
      reject(new window.DOMException('Camera request cancelled', 'AbortError'));
    if (signal.aborted) return abort();
    signal.addEventListener('abort', abort, { once: true });
    devices
      .getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      })
      .then((stream) => {
        if (signal.aborted) releaseCamera(stream);
        else resolve(stream);
      }, reject)
      .finally(() => signal.removeEventListener('abort', abort));
  });
}

/** Tracks camera authorization and hardware without acquiring a stream during discovery. */
export class BrowserCamera {
  capabilities: ContactScanCapabilities = {};
  private listeners = new Set<(value: ContactScanCapabilities) => void>();
  private lastPermission?: PermissionState;
  private probe = 0;
  private nativeTextAvailable = false;
  private localOcrFailed = false;
  private revocation = 0;

  constructor(private readonly ocrAssetRoot?: string) {}

  observe = (listener: (value: ContactScanCapabilities) => void) => {
    this.listeners.add(listener);
    listener(this.capabilities);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private get localOcrAvailable() {
    return !this.localOcrFailed && canUseBusinessCardOcr(this.ocrAssetRoot);
  }

  async readCard(
    canvas: HTMLCanvasElement,
    context: CanvasRenderingContext2D,
    locale: string,
    signal: AbortSignal
  ) {
    if (signal.aborted) throw signal.reason ?? new Error('SCAN_CANCELLED');
    const detector = this.nativeTextAvailable && cardTextDetector();
    if (detector) {
      try {
        const lines = await detector.detect(canvas);
        if (signal.aborted) throw signal.reason ?? new Error('SCAN_CANCELLED');
        const text = lines
          .map((line) => line.rawValue.trim())
          .filter(Boolean)
          .join('\n');
        if (text) return text;
      } catch (error) {
        if (
          signal.aborted ||
          !(
            typeof error === 'object' &&
            error !== null &&
            'name' in error &&
            error.name === 'NotSupportedError'
          )
        )
          throw error;
        this.nativeTextAvailable = false;
      }
    } else this.nativeTextAvailable = false;
    if (this.localOcrAvailable && this.ocrAssetRoot) {
      const frame = context.getImageData(0, 0, canvas.width, canvas.height);
      try {
        return await readBusinessCardText(
          frame,
          locale,
          signal,
          this.ocrAssetRoot
        );
      } catch (error) {
        if (signal.aborted) throw error;
        this.localOcrFailed = true;
      }
    }
    this.publish(this.capabilities.qr ?? 'unavailable');
    throw new Error(
      this.nativeTextAvailable ? 'SCAN_EMPTY' : 'SCAN_UNAVAILABLE'
    );
  }

  private publish(state: ContactScanCapability) {
    const businessCard =
      state !== 'unavailable' &&
      (this.nativeTextAvailable || this.localOcrAvailable)
        ? state
        : 'unavailable';
    if (
      this.capabilities.qr === state &&
      this.capabilities.businessCard === businessCard
    )
      return;
    if (
      this.capabilities.qr !== state &&
      (state === 'denied' || state === 'unavailable')
    )
      this.revocation++;
    this.capabilities = { qr: state, driversLicense: state, businessCard };
    this.listeners.forEach((listener) => listener(this.capabilities));
  }

  watch() {
    const devices = cameraDevices();
    if (!devices) {
      this.publish('unavailable');
      return () => {};
    }
    let active = true;
    let permission: PermissionStatus | undefined;
    // Some engines expose the draft TextDetector API even when their platform has no OCR backend.
    const detector = cardTextDetector();
    if (detector) {
      const probeImage = document.createElement('canvas');
      probeImage.width = probeImage.height = 32;
      void Promise.resolve()
        .then(() => detector.detect(probeImage))
        .then(
          () => {
            if (active) {
              this.nativeTextAvailable = true;
              this.publish(this.capabilities.qr ?? 'unavailable');
            }
          },
          () => {}
        );
    }
    const refresh = async () => {
      if (!active || document.visibilityState === 'hidden') return;
      const revision = ++this.probe;
      try {
        const inputs = await devices.enumerateDevices();
        if (!active || revision !== this.probe) return;
        const cameras = inputs.filter((device) => device.kind === 'videoinput');
        const authorization =
          this.lastPermission ??
          permission?.state ??
          (cameras.some((camera) => camera.label) ? 'granted' : 'prompt');
        if (authorization === 'denied') this.publish('denied');
        else if (!cameras.length) this.publish('unavailable');
        else if (authorization === 'granted') this.publish('available');
        else this.publish('requestable');
      } catch {
        if (active && revision === this.probe) this.publish('unavailable');
      }
    };
    // A camera prompt can produce a more recent decision than Permissions.query (including Safari's
    // privacy-preserving 'prompt'). A change event or return from system settings invalidates it.
    const permissionChanged = () => {
      this.lastPermission = undefined;
      if (permission?.state === 'denied') this.publish('denied');
      else void refresh();
    };
    const visibilityChanged = () => {
      if (document.visibilityState === 'visible') permissionChanged();
    };
    void (async () => {
      try {
        const status = await navigator.permissions?.query({
          name: 'camera' as PermissionName,
        });
        if (!active) return;
        permission = status;
        status?.addEventListener('change', permissionChanged);
      } catch {
        /* Safari versions without camera Permissions API use the acquisition result. */
      }
      await refresh();
    })();
    devices.addEventListener?.('devicechange', refresh);
    document.addEventListener('visibilitychange', visibilityChanged);
    return () => {
      active = false;
      this.probe++;
      this.lastPermission = undefined;
      this.nativeTextAvailable = false;
      permission?.removeEventListener('change', permissionChanged);
      devices.removeEventListener?.('devicechange', refresh);
      document.removeEventListener('visibilitychange', visibilityChanged);
      this.publish('unavailable');
    };
  }

  async acquire(signal: AbortSignal) {
    const devices = cameraDevices();
    if (!devices) throw new Error('SCAN_UNAVAILABLE');
    const revision = this.revocation;
    try {
      const stream = await openCamera(devices, signal);
      if (signal.aborted) {
        releaseCamera(stream);
        throw new window.DOMException('Camera request cancelled', 'AbortError');
      }
      if (revision !== this.revocation) {
        releaseCamera(stream);
        throw new Error(
          this.capabilities.qr === 'denied'
            ? 'SCAN_PERMISSION'
            : 'SCAN_UNAVAILABLE'
        );
      }
      if (
        !stream.getVideoTracks().some((track) => track.readyState === 'live')
      ) {
        releaseCamera(stream);
        throw new Error('SCAN_UNAVAILABLE');
      }
      this.probe++;
      this.lastPermission = 'granted';
      this.publish('available');
      return stream;
    } catch (error) {
      if (signal.aborted || revision !== this.revocation) throw error;
      this.probe++;
      const denied =
        typeof error === 'object' &&
        error !== null &&
        'name' in error &&
        (error.name === 'NotAllowedError' || error.name === 'SecurityError');
      this.lastPermission = denied ? 'denied' : undefined;
      this.publish(denied ? 'denied' : 'unavailable');
      throw new Error(denied ? 'SCAN_PERMISSION' : 'SCAN_UNAVAILABLE');
    }
  }

  requestAccess = async (signal: AbortSignal) => {
    releaseCamera(await this.acquire(signal));
  };
}
