/// <reference types="vite/client" />

interface LeaderboardEntry {
  rank: number;
  name: string;
  timeMs: number;
  isSelf?: boolean;
}

interface LeaderboardData {
  available: boolean;
  bestTimeMs: number | null;
  clears: number;
  entries: LeaderboardEntry[];
  appId: number | null;
}

interface GlimmerdeepDesktopBridge {
  isDesktop: boolean;
  isSteamworks: boolean;
  isMicrosoftStore?: boolean;
  storeHasAvatarDlc?: () => Promise<boolean>;
  storePurchaseAvatarDlc?: () => Promise<{ unlocked: boolean; cancelled?: boolean; error?: string }>;
  isAvailable: () => Promise<boolean>;
  hasAvatarDlc: () => Promise<boolean>;
  getPlayerName: () => Promise<string | null>;
  unlockAchievement: (id: string) => Promise<boolean>;
  submitLeaderboardTime: (name: string, timeMs: number) => Promise<boolean>;
  submitLeaderboardScore: (name: string, score: number) => Promise<boolean>;
  getLeaderboardData: (name: string) => Promise<LeaderboardData>;
  openLeaderboardOverlay: () => Promise<boolean>;
  setStat: (name: string, value: number) => Promise<boolean>;
  incrementStat: (name: string, amount?: number) => Promise<boolean>;
  cloudIsAvailable: () => Promise<boolean>;
  cloudReadFile: (name: string) => Promise<string | null>;
  cloudWriteFile: (name: string, content: string) => Promise<boolean>;
  createLobby: (roomId: string, signaling?: string) => Promise<string | null>;
  joinLobbyById: (lobbyId: string) => Promise<boolean>;
  getSteamId: () => Promise<string | null>;
  isFriend: (steamId64: string) => Promise<boolean>;
  addFriend: (steamId64: string) => Promise<boolean>;
  updateLobbyState: (state: string, joinable?: boolean) => Promise<boolean>;
  openInviteDialog: () => Promise<boolean>;
  leaveLobby: () => Promise<boolean>;
  consumePendingInvite: () => Promise<{ roomId: string; signaling?: string; lobbyId?: string } | null>;
  onLobbyJoinInvite: (cb: (data: { roomId: string; signaling?: string; lobbyId?: string }) => void) => () => void;
}

interface VegaIapBridge {
  hasEntitlement?: (sku: string) => Promise<boolean>;
  purchase?: (sku: string) => Promise<{ unlocked: boolean; cancelled?: boolean }>;
}

interface Window {
  glimmerdeepDesktop?: GlimmerdeepDesktopBridge;
  vegaIap?: VegaIapBridge;
}
