// Runtime air-gap guard, volatile memory tracking, and zero-persistence utilities.

export interface OfflineSecurityState {
  guardInstalled: boolean;
  blockedExternalRequests: number;
  lastBlockedUrl: string | null;
  activeBuffersCount: number;
  activeBytesInRam: number;
  activeObjectUrlsCount: number;
}

type Listener = (state: OfflineSecurityState) => void;

const trackedBuffers = new Set<Uint8Array>();
const trackedUrls = new Set<string>();
const listeners = new Set<Listener>();

let guardInstalled = false;
let blockedExternalRequests = 0;
let lastBlockedUrl: string | null = null;

function notify() {
  const snapshot = getSecurityState();
  listeners.forEach((fn) => fn(snapshot));
}

export function getSecurityState(): OfflineSecurityState {
  let totalBytes = 0;
  trackedBuffers.forEach((buf) => {
    totalBytes += buf.byteLength;
  });
  return {
    guardInstalled,
    blockedExternalRequests,
    lastBlockedUrl,
    activeBuffersCount: trackedBuffers.size,
    activeBytesInRam: totalBytes,
    activeObjectUrlsCount: trackedUrls.size,
  };
}

export function subscribeSecurityState(listener: Listener): () => void {
  listeners.add(listener);
  listener(getSecurityState());
  return () => {
    listeners.delete(listener);
  };
}

export function trackBuffer(buffer: Uint8Array): Uint8Array {
  trackedBuffers.add(buffer);
  notify();
  return buffer;
}

export function releaseBuffer(buffer: Uint8Array | null | undefined): void {
  if (!buffer) return;
  try {
    buffer.fill(0);
  } catch {
    // Buffer may already be detached by a worker transfer.
  }
  trackedBuffers.delete(buffer);
  notify();
}

export function createTrackedObjectUrl(blob: Blob): string {
  const url = URL.createObjectURL(blob);
  trackedUrls.add(url);
  notify();
  return url;
}

export function revokeTrackedObjectUrl(url: string | null | undefined): void {
  if (!url) return;
  if (trackedUrls.has(url)) {
    URL.revokeObjectURL(url);
    trackedUrls.delete(url);
    notify();
  }
}

export function purgeAllSessionMemory(): { wipedBuffers: number; revokedUrls: number } {
  const wipedBuffers = trackedBuffers.size;
  const revokedUrls = trackedUrls.size;

  trackedBuffers.forEach((buf) => {
    try {
      buf.fill(0);
    } catch {
      // Already detached.
    }
  });
  trackedBuffers.clear();

  trackedUrls.forEach((url) => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore revoke errors.
    }
  });
  trackedUrls.clear();

  // Ensure no accidental storage persists in browser storage APIs.
  try {
    window.localStorage?.clear();
    window.sessionStorage?.clear();
  } catch {
    // Ignore restricted storage contexts.
  }

  notify();
  return { wipedBuffers, revokedUrls };
}

function isAllowedLocalUrl(input: string): boolean {
  if (!input) return true;
  const trimmed = input.trim();
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('./') ||
    trimmed.startsWith('../') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:')
  ) {
    return true;
  }
  try {
    const parsed = new URL(trimmed, window.location.href);
    return parsed.origin === window.location.origin;
  } catch {
    return false;
  }
}

function safelyPatchMethod<T extends object, K extends keyof T>(
  target: T,
  key: K,
  replacement: T[K]
): void {
  try {
    const desc = Object.getOwnPropertyDescriptor(target, key);
    if (!desc || desc.writable) {
      target[key] = replacement;
    } else if (desc.configurable) {
      Object.defineProperty(target, key, {
        value: replacement,
        configurable: true,
        writable: true,
      });
    }
  } catch {
    // Some sandboxed iframes expose non-configurable getter-only globals;
    // the HTML Content-Security-Policy still enforces strict offline isolation.
  }
}

/**
 * Installs a strict client-side air-gap guard preventing any accidental
 * external network calls via fetch, XHR, or sendBeacon.
 */
export function installOfflineNetworkGuard(): void {
  if (guardInstalled || typeof window === 'undefined') return;
  guardInstalled = true;

  if (typeof window.fetch === 'function') {
    const originalFetch = window.fetch.bind(window);
    const guardedFetch: typeof window.fetch = (
      input: RequestInfo | URL,
      init?: RequestInit
    ): Promise<Response> => {
      const urlStr =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (!isAllowedLocalUrl(urlStr)) {
        blockedExternalRequests += 1;
        lastBlockedUrl = urlStr;
        notify();
        return Promise.reject(
          new Error(`Offline Air-Gap Policy blocked external request to: ${urlStr}`)
        );
      }
      return originalFetch(input, init);
    };
    safelyPatchMethod(window, 'fetch', guardedFetch);
  }

  if (typeof XMLHttpRequest !== 'undefined' && XMLHttpRequest.prototype?.open) {
    const originalXhrOpen = XMLHttpRequest.prototype.open;
    const guardedOpen = function (
      this: XMLHttpRequest,
      method: string,
      url: string | URL,
      async?: boolean,
      username?: string | null,
      password?: string | null
    ) {
      const urlStr = typeof url === 'string' ? url : url.href;
      if (!isAllowedLocalUrl(urlStr)) {
        blockedExternalRequests += 1;
        lastBlockedUrl = urlStr;
        notify();
        throw new Error(`Offline Air-Gap Policy blocked external XHR to: ${urlStr}`);
      }
      return originalXhrOpen.call(
        this,
        method,
        url,
        async !== undefined ? async : true,
        username ?? null,
        password ?? null
      );
    };
    safelyPatchMethod(XMLHttpRequest.prototype, 'open', guardedOpen as XMLHttpRequest['open']);
  }

  if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    const originalBeacon = navigator.sendBeacon.bind(navigator);
    const guardedBeacon: typeof navigator.sendBeacon = (
      url: string | URL,
      data?: BodyInit | null
    ): boolean => {
      const urlStr = typeof url === 'string' ? url : url.href;
      if (!isAllowedLocalUrl(urlStr)) {
        blockedExternalRequests += 1;
        lastBlockedUrl = urlStr;
        notify();
        return false;
      }
      return originalBeacon(url, data);
    };
    safelyPatchMethod(navigator, 'sendBeacon', guardedBeacon);
  }

  window.addEventListener('beforeunload', () => {
    purgeAllSessionMemory();
  });

  notify();
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 100 || idx === 0 ? value.toFixed(0) : value.toFixed(2)} ${units[idx]}`;
}

export function downloadBytes(bytes: Uint8Array, filename: string, mimeType: string): void {
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  const blob = new Blob([safeCopy], { type: mimeType });
  downloadBlob(blob, filename);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 4000);
}

export function sanitizeFilenameBase(name: string): string {
  return name.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9._-]+/g, '_') || 'document';
}
