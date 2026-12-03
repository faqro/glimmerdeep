import { mobileInput, NavDir, VirtualButton } from '../mobile/MobileInput';
import { isKaiOsBuild } from './KaiOsBuild';

const ARROW_NAV: Record<string, NavDir> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

// Keypad keys that only make sense while a run is on screen (they would fire stray actions in menus).
const GAME_SCENE_KEYS: Record<string, VirtualButton> = {
  '0': 'q',
  '#': 'space',
  '*': 'tab',
};

const HANDLED_KEYS = new Set([
  ...Object.keys(ARROW_NAV),
  ...Object.keys(GAME_SCENE_KEYS),
  'Enter',
  '5',
  'SoftLeft',
  'SoftRight',
  'Backspace',
  '1',
  '3',
]);

const held = new Set<string>();
let attackHeld = false;
// Auto-aim: attacks always point along the last direction the D-pad was pressed (defaults to facing right).
let aimX = 1;
let aimY = 0;
let suspended = false;
let installed = false;

function updateMovement(): void {
  let x = 0;
  let y = 0;
  if (held.has('ArrowLeft')) x -= 1;
  if (held.has('ArrowRight')) x += 1;
  if (held.has('ArrowUp')) y -= 1;
  if (held.has('ArrowDown')) y += 1;

  const mag = Math.hypot(x, y);
  if (mag > 0) {
    x /= mag;
    y /= mag;
    aimX = x;
    aimY = y;
    if (attackHeld) mobileInput.setDpad(true, aimX, aimY);
  }
  mobileInput.setMove(x, y);
}

function startAttack(): void {
  attackHeld = true;
  mobileInput.setDpad(true, aimX, aimY);
}

function stopAttack(): void {
  if (!attackHeld) return;
  attackHeld = false;
  mobileInput.setDpad(false, 0, 0);
}

function releaseAll(): void {
  held.clear();
  stopAttack();
  mobileInput.setMove(0, 0);
}

function onKeyDown(ev: KeyboardEvent): void {
  if (suspended || !HANDLED_KEYS.has(ev.key)) return;
  // Also blocks the system default for Backspace, which would otherwise close the app.
  ev.preventDefault();

  const key = ev.key;
  const navDir = ARROW_NAV[key];
  if (navDir) {
    if (!held.has(key)) {
      held.add(key);
      updateMovement();
    }
    mobileInput.emitNav(navDir);
    return;
  }

  if (ev.repeat) return;

  switch (key) {
    case 'Enter':
    case '5':
      if (mobileInput.gameplayActive) startAttack();
      else mobileInput.emitButton('e');
      break;
    case 'SoftLeft':
      mobileInput.emitButton('e');
      break;
    case 'SoftRight':
      mobileInput.emitButton('esc');
      break;
    case 'Backspace':
      // Never pauses mid-run (that's the right softkey) so a stray press cannot interrupt play.
      if (!mobileInput.gameplayActive) mobileInput.emitButton('esc');
      break;
    case '1':
      mobileInput.emitButton('prevSlot');
      break;
    case '3':
      mobileInput.emitButton('nextSlot');
      break;
    default: {
      const btn = GAME_SCENE_KEYS[key];
      if (btn && mobileInput.gameSceneActive) mobileInput.emitButton(btn);
    }
  }
}

function onKeyUp(ev: KeyboardEvent): void {
  if (!HANDLED_KEYS.has(ev.key)) return;
  if (!suspended) ev.preventDefault();
  if (ARROW_NAV[ev.key]) {
    held.delete(ev.key);
    updateMovement();
  } else if (ev.key === 'Enter' || ev.key === '5') {
    stopAttack();
  }
}

function buildSoftkeyBar(): void {
  const bar = document.getElementById('kaios-softkeys');
  if (!bar) return;
  const left = bar.querySelector('.sk-left');
  const center = bar.querySelector('.sk-center');
  const right = bar.querySelector('.sk-right');
  if (!left || !center || !right) return;

  let lastMode = '';
  window.setInterval(() => {
    const mode = mobileInput.gameplayActive ? 'play' : 'menu';
    if (mode === lastMode) return;
    lastMode = mode;
    if (mode === 'play') {
      left.textContent = 'INTERACT';
      center.textContent = 'ATTACK';
      right.textContent = 'PAUSE';
    } else {
      left.textContent = 'OK';
      center.textContent = 'SELECT';
      right.textContent = 'BACK';
    }
  }, 120);
}

// Keypad-only input for KaiOS: the D-pad moves (and auto-aims), OK/5 attacks, softkeys interact/pause.
// Listens in the capture phase so keys are consumed before any other handler can treat them as keyboard input.
export function installKaiOsInput(): void {
  if (!isKaiOsBuild() || installed || typeof window === 'undefined') return;
  installed = true;

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAll();
  });
  // The app has no use for a mouse or touch pointer, and the emulated cursor must never appear.
  window.addEventListener('contextmenu', (ev) => ev.preventDefault());
  buildSoftkeyBar();
}

// While a fullscreen ad is up the SDK owns the keypad (softleft closes, softright opens it).
export function setKaiOsInputSuspended(value: boolean): void {
  suspended = value;
  if (value) releaseAll();
}
