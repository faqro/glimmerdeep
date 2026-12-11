// Fire TV models report an "AFT..." build model in the WebView user agent (e.g. "AFTMM"). The Fire and Fire TV
// APKs share one Amazon listing, so the touch (Fire) build can end up on a Fire TV and must switch to the
// remote-driven TV layout at runtime.
export function isTvDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /\bAFT[A-Z0-9]*\b/.test(navigator.userAgent) || /\bAndroid TV\b/i.test(navigator.userAgent);
}

interface NativeBridge {
  setBackIntercept(enabled: boolean): void;
  exitApp(): void;
}

export function exitNativeApp(): void {
  const bridge = (window as unknown as { GlimmerNative?: NativeBridge }).GlimmerNative;
  if (bridge) bridge.exitApp();
  else window.close();
}

// While a run is active the TV remote's Back button pauses the game (the native shell sends it as Escape)
// instead of exiting the app; menus keep the default Back behaviour.
export function setNativeBackIntercept(enabled: boolean): void {
  const bridge = (window as unknown as { GlimmerNative?: NativeBridge }).GlimmerNative;
  bridge?.setBackIntercept(enabled);
}