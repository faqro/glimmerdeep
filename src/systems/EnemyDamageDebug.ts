// Temporary testing overlay: per-run average damage dealt to the player by each enemy type encountered.
// Set to false to disable the overlay and all tracking.
export const ENEMY_DAMAGE_DEBUG = false;

interface Entry {
  name: string;
  encountered: number;
  damage: number;
}

const stats = new Map<string, Entry>();
const seenKeys = new Set<string>();

export function resetEnemyDamageStats(): void {
  stats.clear();
  seenKeys.clear();
}

export function recordEnemyEncounter(defId: string, name: string, uniqueKey: string): void {
  if (!ENEMY_DAMAGE_DEBUG || seenKeys.has(uniqueKey)) return;
  seenKeys.add(uniqueKey);
  const e = stats.get(defId) ?? { name, encountered: 0, damage: 0 };
  e.encountered++;
  stats.set(defId, e);
}

export function recordEnemyDamage(defId: string, amount: number): void {
  if (!ENEMY_DAMAGE_DEBUG || amount <= 0) return;
  const e = stats.get(defId);
  if (e) e.damage += amount;
}

export function downloadEnemyDamageReport(floorReached: number): void {
  if (!ENEMY_DAMAGE_DEBUG || typeof document === 'undefined') return;
  const lines = ['Enemy damage report', `Floor reached: ${floorReached}`, '', 'Enemy | Encountered | Total damage | Average damage'];
  for (const e of stats.values()) {
    lines.push(`${e.name} | ${e.encountered} | ${e.damage} | ${(e.damage / e.encountered).toFixed(2)}`);
  }
  const url = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `glimmerdeep-enemy-damage-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function formatEnemyDamageStats(): string {
  return Array.from(stats.values())
    .map((e) => `${e.name} x${e.encountered} ${(e.damage / e.encountered).toFixed(2)}`)
    .join('\n');
}
