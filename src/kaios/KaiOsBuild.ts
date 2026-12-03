// True only in the packaged KaiOS build (vite.kaios.config.ts defines VITE_KAIOS). Never enabled via URL
// parameters, so the web/PWA and every other target are unaffected by KaiOS-specific behavior.
export function isKaiOsBuild(): boolean {
  return import.meta.env.VITE_KAIOS === 'true';
}
