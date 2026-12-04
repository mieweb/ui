/* global CanvasRenderingContext2D */
import * as ocr from './businessCardOcr';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useBrowserContactCapture } from './useBrowserContactCapture';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserCamera } from './browserCamera';

function setup() {
  const streamTrack = Object.assign(new window.EventTarget(), {
    readyState: 'live',
    stop: vi.fn(),
  });
  const stream = {
    getTracks: () => [streamTrack],
    getVideoTracks: () => [streamTrack],
  };
  const devices = Object.assign(new window.EventTarget(), {
    getUserMedia: vi.fn(async () => stream),
    enumerateDevices: vi.fn(async () => [{ kind: 'videoinput', label: '' }]),
  });
  const status = Object.assign(new window.EventTarget(), { state: 'prompt' });
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('navigator', {
    mediaDevices: devices,
    permissions: { query: vi.fn(async () => status) },
  });
  const camera = new BrowserCamera();
  return { stream, streamTrack, devices, status, camera };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('browser camera capabilities', () => {
  it('discovers devices without prompting and tracks permission and camera changes', async () => {
    const { camera, devices, status } = setup();
    const changes = vi.fn();
    const unsubscribe = camera.observe(changes);
    const stop = camera.watch();
    await vi.waitFor(() => expect(camera.capabilities.qr).toBe('requestable'));
    expect(camera.capabilities.businessCard).toBe('unavailable');
    expect(devices.getUserMedia).not.toHaveBeenCalled();
    status.state = 'granted';
    status.dispatchEvent(new Event('change'));
    await vi.waitFor(() =>
      expect(camera.capabilities.driversLicense).toBe('available')
    );
    devices.enumerateDevices.mockResolvedValue([]);
    devices.dispatchEvent(new Event('devicechange'));
    await vi.waitFor(() => expect(camera.capabilities.qr).toBe('unavailable'));
    status.state = 'denied';
    status.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(camera.capabilities.qr).toBe('denied'));
    unsubscribe();
    stop();
    expect(changes.mock.lastCall?.[0].qr).toBe('denied');
  });

  it('uses an explicit permission result until the browser reports an authorization change', async () => {
    const { camera, devices, status } = setup();
    const stop = camera.watch();
    await vi.waitFor(() => expect(camera.capabilities.qr).toBe('requestable'));
    await camera.requestAccess(new AbortController().signal);
    const calls = devices.enumerateDevices.mock.calls.length;
    devices.dispatchEvent(new Event('devicechange'));
    await vi.waitFor(() =>
      expect(devices.enumerateDevices.mock.calls.length).toBeGreaterThan(calls)
    );
    expect(camera.capabilities.qr).toBe('available');
    devices.getUserMedia.mockRejectedValueOnce(
      new window.DOMException('No capture device', 'NotFoundError')
    );
    await expect(
      camera.requestAccess(new AbortController().signal)
    ).rejects.toThrow('SCAN_UNAVAILABLE');
    devices.dispatchEvent(new Event('devicechange'));
    await vi.waitFor(() => expect(camera.capabilities.qr).toBe('requestable'));
    devices.getUserMedia.mockRejectedValueOnce(
      new window.DOMException('Permission denied', 'NotAllowedError')
    );
    await expect(
      camera.requestAccess(new AbortController().signal)
    ).rejects.toThrow('SCAN_PERMISSION');
    devices.dispatchEvent(new Event('devicechange'));
    await vi.waitFor(() => expect(camera.capabilities.qr).toBe('denied'));
    status.state = 'granted';
    status.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(camera.capabilities.qr).toBe('available'));
    stop();
  });

  it('stops every track as soon as an explicit permission check succeeds', async () => {
    const { camera, streamTrack, devices } = setup();
    await camera.requestAccess(new AbortController().signal);
    expect(devices.getUserMedia).toHaveBeenCalledTimes(1);
    expect(streamTrack.stop).toHaveBeenCalledTimes(1);
    expect(camera.capabilities.qr).toBe('available');
  });

  it('aborts immediately and stops the late stream when a dismissed prompt resolves', async () => {
    const { camera, streamTrack, stream, devices } = setup();
    let grant!: (value: typeof stream) => void;
    devices.getUserMedia.mockReturnValue(
      new Promise((resolve) => {
        grant = resolve;
      })
    );
    const controller = new AbortController();
    const pending = camera.requestAccess(controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    grant(stream);
    await vi.waitFor(() => expect(streamTrack.stop).toHaveBeenCalledTimes(1));
    expect(camera.capabilities.qr).toBeUndefined();
  });

  it('discards a late camera grant after permission is revoked', async () => {
    const { camera, status, devices, stream, streamTrack } = setup();
    const stop = camera.watch();
    await vi.waitFor(() => expect(camera.capabilities.qr).toBe('requestable'));
    let grant!: (value: typeof stream) => void;
    devices.getUserMedia.mockReturnValue(
      new Promise((resolve) => {
        grant = resolve;
      })
    );
    const pending = camera.requestAccess(new AbortController().signal);
    status.state = 'denied';
    status.dispatchEvent(new Event('change'));
    grant(stream);
    await expect(pending).rejects.toThrow('SCAN_PERMISSION');
    expect(streamTrack.stop).toHaveBeenCalledOnce();
    expect(camera.capabilities.qr).toBe('denied');
    stop();
  });

  it('keeps an empty frame retryable but withdraws an unsupported native card recognizer', async () => {
    const { camera, status } = setup();
    status.state = 'granted';
    const detect = vi.fn(async () => []);
    vi.stubGlobal(
      'TextDetector',
      class {
        detect = detect;
      }
    );
    const stop = camera.watch();
    await vi.waitFor(() =>
      expect(camera.capabilities.businessCard).toBe('available')
    );
    const frame = document.createElement('canvas');
    const context = {} as CanvasRenderingContext2D;
    const signal = new AbortController().signal;
    await expect(camera.readCard(frame, context, 'en', signal)).rejects.toThrow(
      'SCAN_EMPTY'
    );
    expect(camera.capabilities.businessCard).toBe('available');
    detect.mockRejectedValueOnce(
      new window.DOMException(
        'No text recognition backend',
        'NotSupportedError'
      )
    );
    await expect(camera.readCard(frame, context, 'en', signal)).rejects.toThrow(
      'SCAN_UNAVAILABLE'
    );
    expect(camera.capabilities).toEqual({
      qr: 'available',
      driversLicense: 'available',
      businessCard: 'unavailable',
    });
    stop();
  });

  it('withdraws only business-card capture when the configured local OCR cannot initialize', async () => {
    const { status } = setup();
    status.state = 'granted';
    vi.spyOn(ocr, 'canUseBusinessCardOcr').mockReturnValue(true);
    vi.spyOn(ocr, 'readBusinessCardText').mockRejectedValue(
      new Error('SCAN_UNAVAILABLE')
    );
    const camera = new BrowserCamera('/ocr/');
    const stop = camera.watch();
    await vi.waitFor(() =>
      expect(camera.capabilities.businessCard).toBe('available')
    );
    const canvas = document.createElement('canvas');
    const context = {
      getImageData: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    await expect(
      camera.readCard(canvas, context, 'en', new AbortController().signal)
    ).rejects.toThrow('SCAN_UNAVAILABLE');
    expect(camera.capabilities).toEqual({
      qr: 'available',
      driversLicense: 'available',
      businessCard: 'unavailable',
    });
    stop();
  });

  it('disables denied and policy-blocked capture without opening the camera', async () => {
    const { camera, devices } = setup();
    devices.getUserMedia.mockRejectedValue(
      new window.DOMException('Denied', 'NotAllowedError')
    );
    await expect(
      camera.requestAccess(new AbortController().signal)
    ).rejects.toThrow('SCAN_PERMISSION');
    expect(camera.capabilities.qr).toBe('denied');
    Object.defineProperty(document, 'featurePolicy', {
      configurable: true,
      value: { allowsFeature: () => false },
    });
    try {
      camera.watch();
      expect(camera.capabilities.qr).toBe('unavailable');
      await expect(
        camera.requestAccess(new AbortController().signal)
      ).rejects.toThrow('SCAN_UNAVAILABLE');
      expect(devices.getUserMedia).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.deleteProperty(document, 'featurePolicy');
    }
  });
});

describe('browser capture lifetime', () => {
  it('releases a live scan on abort and discards the unfinished result', async () => {
    const { status, devices, streamTrack } = setup();
    status.state = 'granted';
    const actionContainer = document.createElement('div');
    const { result, unmount } = renderHook(() =>
      useBrowserContactCapture({ enabled: true, actionContainer })
    );
    await waitFor(() =>
      expect(result.current.adapter.capabilities?.qr).toBe('available')
    );
    const abort = new AbortController();
    let pending!: ReturnType<typeof result.current.adapter.scan>;
    await act(async () => {
      pending = result.current.adapter.scan('qr', 'en', abort.signal);
    });
    expect(result.current.preview).not.toBeNull();
    expect(devices.getUserMedia).toHaveBeenCalledOnce();
    act(() => abort.abort());
    await expect(pending).resolves.toEqual({ status: 'cancelled' });
    expect(result.current.preview).toBeNull();
    expect(streamTrack.stop).toHaveBeenCalledOnce();
    unmount();
    expect(streamTrack.stop).toHaveBeenCalledOnce();
  });

  it('reports an ended camera and ignores stale events after the scan closes', async () => {
    const { status, streamTrack } = setup();
    status.state = 'granted';
    const actionContainer = document.createElement('div');
    const { result, unmount } = renderHook(() =>
      useBrowserContactCapture({ enabled: true, actionContainer })
    );
    await waitFor(() =>
      expect(result.current.adapter.capabilities?.driversLicense).toBe(
        'available'
      )
    );
    let pending!: ReturnType<typeof result.current.adapter.scan>;
    await act(async () => {
      pending = result.current.adapter.scan('driversLicense', 'en');
    });
    const failed = expect(pending).rejects.toThrow('SCAN_UNAVAILABLE');
    act(() => streamTrack.dispatchEvent(new Event('ended')));
    await failed;
    expect(result.current.preview).toBeNull();
    expect(streamTrack.stop).toHaveBeenCalledOnce();
    unmount();
  });
});
