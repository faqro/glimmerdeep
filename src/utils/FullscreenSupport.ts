import { isKaiOsBuild } from '../kaios/KaiOsBuild';
import { isMobileBuild } from '../mobile/MobileInput';
import {
  isAmazonBuild,
  isGooglePlayBuild,
  isSteamworksBuild,
  isVegaOsBuild,
} from '../systems/SteamSystem';
import { isAndroidTvBuild } from './TvLayout';

function isDesktopShell(): boolean {
  if (isSteamworksBuild()) return true;
  if (import.meta.env.VITE_DESKTOP === 'true') return true;
  return typeof window !== 'undefined' && Boolean(window.glimmerdeepDesktop?.isDesktop);
}

// Fullscreen is only offered on desktop builds (incl. Steamworks) and the plain web build.
export function isFullscreenOptionAvailable(): boolean {
  if (isDesktopShell()) return true;
  return !(
    isMobileBuild() ||
    isAndroidTvBuild() ||
    isGooglePlayBuild() ||
    isAmazonBuild() ||
    isVegaOsBuild() ||
    isKaiOsBuild()
  );
}
