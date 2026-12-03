import { isKaiOsBuild } from './KaiOsBuild';

// KaiOS 3.0 ships Gecko 84. The bundled multiplayer stack (Trystero + MQTT) calls a few APIs that arrived
// in later engines, so they are filled in here. Imported first by main.ts and a no-op outside the KaiOS build.
if (isKaiOsBuild()) {
  if (!('hasOwn' in Object)) {
    Object.defineProperty(Object, 'hasOwn', {
      configurable: true,
      writable: true,
      value: (obj: object, key: PropertyKey) => Object.prototype.hasOwnProperty.call(obj, key),
    });
  }

  if (!('at' in Array.prototype)) {
    Object.defineProperty(Array.prototype, 'at', {
      configurable: true,
      writable: true,
      value: function at(this: unknown[], index: number) {
        const i = Math.trunc(index) || 0;
        return this[i < 0 ? this.length + i : i];
      },
    });
  }

  if (!('withResolvers' in Promise)) {
    Object.defineProperty(Promise, 'withResolvers', {
      configurable: true,
      writable: true,
      value: function withResolvers<T>() {
        let resolve!: (value: T | PromiseLike<T>) => void;
        let reject!: (reason?: unknown) => void;
        const promise = new Promise<T>((res, rej) => {
          resolve = res;
          reject = rej;
        });
        return { promise, resolve, reject };
      },
    });
  }

  if (typeof crypto !== 'undefined' && !('randomUUID' in crypto)) {
    Object.defineProperty(crypto, 'randomUUID', {
      configurable: true,
      writable: true,
      value: () => {
        const b = crypto.getRandomValues(new Uint8Array(16));
        b[6] = (b[6] & 0x0f) | 0x40;
        b[8] = (b[8] & 0x3f) | 0x80;
        const h = Array.from(b, (x) => x.toString(16).padStart(2, '0'));
        return `${h.slice(0, 4).join('')}-${h.slice(4, 6).join('')}-${h.slice(6, 8).join('')}-${h.slice(8, 10).join('')}-${h.slice(10).join('')}`;
      },
    });
  }

  if (typeof AbortSignal !== 'undefined' && !('any' in AbortSignal)) {
    Object.defineProperty(AbortSignal, 'any', {
      configurable: true,
      writable: true,
      value: (signals: AbortSignal[]) => {
        const controller = new AbortController();
        for (const signal of signals) {
          if (signal.aborted) {
            controller.abort((signal as { reason?: unknown }).reason);
            break;
          }
          signal.addEventListener('abort', () => controller.abort((signal as { reason?: unknown }).reason), {
            once: true,
          });
        }
        return controller.signal;
      },
    });
  }
}
