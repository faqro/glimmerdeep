const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

const pkg = require('../package.json');
const isSteamworksEnabled =
  pkg.steamworks === true ||
  pkg.steamworks === 'true' ||
  process.env.GLIMMERDEEP_STEAMWORKS === 'true';

function parsePositiveInt(val) {
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

// Microsoft Store (GDK) build: the Expansion Pack is a durable add-on checked and sold through XStore.
const isMicrosoftStore = pkg.microsoftStore === true || pkg.microsoftStore === 'true';
const E_ABORT = -2147467260; // 0x80004004, returned when the purchase dialog is dismissed
let gdkStore = null;

function initGdkStore() {
  if (!isMicrosoftStore) return;
  try {
    gdkStore = require('./native/gdk_store.node');
    if (!gdkStore.isAvailable()) {
      console.warn(
        `[GDK] XStore unavailable (HRESULT 0x${(gdkStore.initResult >>> 0).toString(16)}); ` +
          'the game must be launched from its installed Microsoft Store package.'
      );
    }
  } catch (err) {
    console.warn('[GDK] Failed to load the XStore addon:', err?.message || err);
    gdkStore = null;
  }
}

async function ownsExpansion() {
  if (!gdkStore || !gdkStore.isAvailable()) return false;
  const token = pkg.msStoreExpansionToken || 'glimmerdeep_expansion';
  try {
    const res = await gdkStore.hasAddOn(token);
    return res.hr >= 0 && res.owned;
  } catch (err) {
    console.warn('[GDK] Add-on license query failed:', err?.message || err);
    return false;
  }
}

let steamClient = null;
let currentLobby = null;
let mainWindow = null;
let pendingInviteData = null;
let launchLobbyArg = null;
const knownFriendIds = new Set();

async function handleSteamLobbyJoin(lobbyId) {
  if (!steamClient || !lobbyId) return;
  try {
    if (currentLobby && currentLobby.id?.toString() === String(lobbyId)) {
      return;
    }
    if (currentLobby) {
      try {
        currentLobby.leave();
      } catch {
        // ignore leave error
      }
      currentLobby = null;
    }
    const lobby = await steamClient.matchmaking.joinLobby(BigInt(lobbyId));
    currentLobby = lobby;
    const roomId = lobby.getData('trystero_room');
    const signaling = lobby.getData('signaling') || 'nostr';
    if (!roomId) {
      console.warn('[Steamworks] Joined Steam lobby without trystero_room data');
      return;
    }
    const payload = { roomId, signaling, lobbyId: lobby.id.toString() };
    pendingInviteData = payload;
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isLoading()) {
      mainWindow.webContents.send('steam:lobbyJoinInvite', payload);
    }
  } catch (err) {
    console.warn('[Steamworks] Failed to join Steam lobby:', err?.message || err);
  }
}

function enableSteamOverlayBeforeReady() {
  if (!isSteamworksEnabled) return;
  try {
    const steamworks = require('steamworks.js');
    if (typeof steamworks.electronEnableSteamOverlay === 'function') {
      steamworks.electronEnableSteamOverlay();
    }
  } catch (err) {
    console.warn('[Steamworks] Overlay setup skipped or failed:', err?.message || err);
  }
}

function initSteamworks() {
  if (!isSteamworksEnabled) return;
  try {
    const steamworks = require('steamworks.js');
    const appId =
      parsePositiveInt(pkg.steamAppId) ||
      parsePositiveInt(process.env.STEAM_APP_ID) ||
      parsePositiveInt(process.env.SteamAppId) ||
      480;
    steamClient = steamworks.init(appId);

    if (steamClient.callback && typeof steamClient.callback.register === 'function') {
      const JoinRequested = steamworks.SteamCallback?.GameLobbyJoinRequested ?? 8;
      steamClient.callback.register(JoinRequested, (data) => {
        if (data?.friend_steam_id) {
          knownFriendIds.add(data.friend_steam_id.toString());
        }
        if (data && data.lobby_steam_id) {
          void handleSteamLobbyJoin(data.lobby_steam_id);
        }
      });
    }

    // Handle +connect_lobby <lobbyId> launch argument (joining via Steam invite while game was closed)
    const connectIdx = process.argv.indexOf('+connect_lobby');
    if (connectIdx !== -1 && process.argv[connectIdx + 1]) {
      launchLobbyArg = process.argv[connectIdx + 1];
    } else {
      for (const arg of process.argv) {
        if (arg.startsWith('+connect_lobby=')) {
          launchLobbyArg = arg.slice('+connect_lobby='.length);
          break;
        }
      }
    }

    console.log(`[Steamworks] Initialized for AppID ${appId}`);
  } catch (err) {
    console.warn('[Steamworks] Initialization skipped or failed:', err?.message || err);
    steamClient = null;
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1080,
    height: 810,
    minWidth: 720,
    minHeight: 540,
    title: 'Glimmerdeep',
    icon: path.join(__dirname, 'icons', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    backgroundColor: '#0b0917',
    autoHideMenuBar: true,
    useContentSize: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  mainWindow = win;
  win.webContents.once('did-finish-load', () => {
    if (launchLobbyArg) {
      const arg = launchLobbyArg;
      launchLobbyArg = null;
      void handleSteamLobbyJoin(arg);
    }
  });
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

ipcMain.handle('steam:isAvailable', () => Boolean(steamClient));

ipcMain.handle('store:isAvailable', () => Boolean(gdkStore && gdkStore.isAvailable()));

ipcMain.handle('store:hasAvatarDlc', () => ownsExpansion());

ipcMain.handle('store:purchaseAvatarDlc', async () => {
  const storeId = pkg.msStoreExpansionId;
  if (!gdkStore || !gdkStore.isAvailable() || !storeId) {
    return { unlocked: false, error: 'Store unavailable' };
  }
  if (await ownsExpansion()) return { unlocked: true };
  try {
    const { hr } = await gdkStore.purchase(String(storeId));
    // Closing the confirmation dialog with [X] reports E_ABORT even after a completed purchase,
    // so ownership is always re-checked; the license can take a moment to appear.
    for (let attempt = 0; attempt < (hr >= 0 ? 5 : 1); attempt++) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 1000));
      if (await ownsExpansion()) return { unlocked: true };
    }
    if (hr === E_ABORT) return { unlocked: false, cancelled: true };
    return { unlocked: false, error: hr >= 0 ? 'Purchase pending' : 'Purchase failed' };
  } catch (err) {
    console.warn('[GDK] Purchase failed:', err?.message || err);
    return { unlocked: false, error: 'Purchase failed' };
  }
});

ipcMain.handle('steam:hasAvatarDlc', () => {
  if (!steamClient) return false;
  const dlcAppId =
    parsePositiveInt(pkg.steamDlcAppId) ||
    parsePositiveInt(process.env.STEAM_DLC_APP_ID);
  if (!dlcAppId) return false;
  try {
    return Boolean(steamClient.apps.isDlcInstalled(dlcAppId));
  } catch {
    return false;
  }
});

ipcMain.handle('steam:getPlayerName', () => {
  if (!steamClient) return null;
  try {
    return steamClient.localplayer.getName();
  } catch {
    return null;
  }
});

ipcMain.handle('steam:unlockAchievement', (_event, achievementId) => {
  if (!steamClient || typeof achievementId !== 'string') return false;
  try {
    if (steamClient.achievement.isActivated(achievementId)) return true;
    const ok = steamClient.achievement.activate(achievementId);
    steamClient.stats.store();
    return ok;
  } catch (err) {
    console.warn('[Steamworks] unlockAchievement failed:', achievementId, err?.message || err);
    return false;
  }
});

ipcMain.handle('steam:submitLeaderboardTime', async (_event, leaderboardName, timeMs) => {
  if (!steamClient || typeof timeMs !== 'number' || !Number.isFinite(timeMs) || timeMs <= 0) {
    return false;
  }
  const roundedMs = Math.max(1, Math.round(timeMs));
  const isCoop = String(leaderboardName || '').toLowerCase().includes('co-op');
  const bestStat = isCoop ? 'mp_best_time_ms' : 'solo_best_time_ms';
  const clearsStat = isCoop ? 'mp_clears' : 'solo_clears';

  try {
    const prev = steamClient.stats.getInt(bestStat);
    if (prev === null || prev <= 0 || roundedMs < prev) {
      steamClient.stats.setInt(bestStat, roundedMs);
    }
    const clears = steamClient.stats.getInt(clearsStat) ?? 0;
    steamClient.stats.setInt(clearsStat, clears + 1);
    steamClient.stats.store();

    if (steamClient.leaderboard && typeof steamClient.leaderboard.findOrCreateLeaderboard === 'function') {
      const lb = await steamClient.leaderboard.findOrCreateLeaderboard(
        String(leaderboardName || 'Solo Speedrun'),
        'Ascending',
        'TimeMilliseconds'
      );
      if (lb && typeof lb.uploadScore === 'function') {
        await lb.uploadScore(roundedMs, 'KeepBest');
      }
    }
    return true;
  } catch (err) {
    console.warn('[Steamworks] submitLeaderboardTime failed:', err?.message || err);
    return false;
  }
});

ipcMain.handle('steam:submitLeaderboardScore', async (_event, leaderboardName, score) => {
  if (!steamClient || typeof score !== 'number' || !Number.isFinite(score) || score <= 0) {
    return false;
  }
  const roundedScore = Math.max(1, Math.round(score));
  const lbName = String(leaderboardName || 'Solo All Runs');

  try {
    const prev = steamClient.stats.getInt('solo_best_run_score');
    if (prev === null || prev <= 0 || roundedScore > prev) {
      steamClient.stats.setInt('solo_best_run_score', roundedScore);
    }
    const runs = steamClient.stats.getInt('solo_runs') ?? 0;
    steamClient.stats.setInt('solo_runs', runs + 1);
    steamClient.stats.store();

    if (steamClient.leaderboard && typeof steamClient.leaderboard.findOrCreateLeaderboard === 'function') {
      const lb = await steamClient.leaderboard.findOrCreateLeaderboard(
        lbName,
        'Descending',
        'Numeric'
      );
      if (lb && typeof lb.uploadScore === 'function') {
        await lb.uploadScore(roundedScore, 'KeepBest');
      }
    }
    return true;
  } catch (err) {
    console.warn('[Steamworks] submitLeaderboardScore failed:', err?.message || err);
    return false;
  }
});

ipcMain.handle('steam:getLeaderboardData', async (_event, leaderboardName) => {
  const lbName = String(leaderboardName || 'Solo Speedrun');
  const isAllRuns = lbName.toLowerCase().includes('all runs');
  const isCoop = lbName.toLowerCase().includes('co-op');
  const bestStat = isAllRuns ? 'solo_best_run_score' : isCoop ? 'mp_best_time_ms' : 'solo_best_time_ms';
  const clearsStat = isAllRuns ? 'solo_runs' : isCoop ? 'mp_clears' : 'solo_clears';

  if (!steamClient) {
    return { available: false, bestTimeMs: null, clears: 0, entries: [], appId: null };
  }

  let bestTimeMs = null;
  let clears = 0;
  let appId = null;
  const entries = [];

  try {
    const rawBest = steamClient.stats.getInt(bestStat);
    if (typeof rawBest === 'number' && rawBest > 0) bestTimeMs = rawBest;
    clears = steamClient.stats.getInt(clearsStat) ?? 0;
  } catch {
    // ignore stat errors
  }

  try {
    appId = steamClient.utils?.getAppId?.() ?? null;
  } catch {
    // ignore
  }

  try {
    if (steamClient.leaderboard && typeof steamClient.leaderboard.findOrCreateLeaderboard === 'function') {
      const lb = await steamClient.leaderboard.findOrCreateLeaderboard(
        lbName,
        isAllRuns ? 'Descending' : 'Ascending',
        isAllRuns ? 'Numeric' : 'TimeMilliseconds'
      );
      const selfId = steamClient.localplayer?.getSteamId?.()?.steamId64?.toString?.() ?? '';
      let rawEntries = null;
      if (lb && typeof lb.downloadScores === 'function') {
        rawEntries = await lb.downloadScores('Global', 1, 10);
      } else if (lb && typeof lb.getScores === 'function') {
        rawEntries = await lb.getScores('Global', 1, 10);
      }
      if (Array.isArray(rawEntries)) {
        for (let i = 0; i < rawEntries.length; i++) {
          const r = rawEntries[i];
          const steamIdStr = r.steamId?.steamId64?.toString?.() ?? r.steamId?.toString?.() ?? '';
          const scoreVal = typeof r.score === 'number' ? r.score : Number(r.score) || 0;
          if (scoreVal > 0) {
            entries.push({
              rank: typeof r.rank === 'number' ? r.rank : i + 1,
              name: String(r.name || r.personaName || (steamIdStr && steamIdStr === selfId ? steamClient.localplayer?.getName?.() : 'Player') || 'Player'),
              timeMs: scoreVal,
              isSelf: Boolean(selfId && steamIdStr === selfId),
            });
          }
        }
      }
    }
  } catch (err) {
    console.warn('[Steamworks] getLeaderboardData failed:', err?.message || err);
  }

  return { available: true, bestTimeMs, clears, entries, appId };
});

ipcMain.handle('steam:openLeaderboardOverlay', () => {
  if (!steamClient || !steamClient.overlay) return false;
  try {
    const appId = steamClient.utils?.getAppId?.();
    if (appId && typeof steamClient.overlay.activateToWebPage === 'function') {
      steamClient.overlay.activateToWebPage(`https://steamcommunity.com/stats/${appId}/leaderboards/`);
      return true;
    }
    if (typeof steamClient.overlay.activateDialog === 'function') {
      steamClient.overlay.activateDialog(5); // Stats
      return true;
    }
  } catch {
    // ignore
  }
  return false;
});

ipcMain.handle('steam:incrementStat', (_event, statName, amount = 1) => {
  if (!steamClient || typeof statName !== 'string') return false;
  try {
    const cur = steamClient.stats.getInt(statName) ?? 0;
    steamClient.stats.setInt(statName, cur + Math.round(amount));
    return steamClient.stats.store();
  } catch {
    return false;
  }
});

ipcMain.handle('steam:createLobby', async (_event, roomId, signaling = 'nostr') => {
  if (!steamClient || typeof roomId !== 'string' || !roomId) return null;
  try {
    if (currentLobby) {
      try {
        currentLobby.leave();
      } catch {
        // ignore
      }
      currentLobby = null;
    }
    // LobbyType.FriendsOnly = 1, maxMembers = 4
    const lobby = await steamClient.matchmaking.createLobby(1, 4);
    lobby.setData('trystero_room', roomId);
    lobby.setData('signaling', String(signaling || 'nostr'));
    lobby.setData('state', 'lobby');
    lobby.setJoinable(true);
    currentLobby = lobby;
    return lobby.id.toString();
  } catch (err) {
    console.warn('[Steamworks] createLobby failed:', err?.message || err);
    return null;
  }
});

ipcMain.handle('steam:joinLobbyById', async (_event, lobbyIdStr) => {
  if (!steamClient || !lobbyIdStr) return false;
  try {
    if (currentLobby && currentLobby.id?.toString() === String(lobbyIdStr)) {
      return true;
    }
    if (currentLobby) {
      try {
        currentLobby.leave();
      } catch {
        // ignore
      }
      currentLobby = null;
    }
    const lobby = await steamClient.matchmaking.joinLobby(BigInt(lobbyIdStr));
    currentLobby = lobby;
    return true;
  } catch (err) {
    console.warn('[Steamworks] joinLobbyById failed:', err?.message || err);
    return false;
  }
});

ipcMain.handle('steam:getSteamId', () => {
  if (!steamClient) return null;
  try {
    return steamClient.localplayer.getSteamId().steamId64.toString();
  } catch {
    return null;
  }
});

ipcMain.handle('steam:isFriend', (_event, steamId64) => {
  if (!steamClient || !steamId64) return false;
  const idStr = String(steamId64);
  if (knownFriendIds.has(idStr)) return true;
  try {
    if (steamClient.friends && typeof steamClient.friends.getFriendRelationship === 'function') {
      // EFriendRelationship::k_EFriendRelationshipFriend === 3
      return steamClient.friends.getFriendRelationship(BigInt(idStr)) === 3;
    }
  } catch {
    // ignore
  }
  return false;
});

ipcMain.handle('steam:addFriend', (_event, steamId64) => {
  if (!steamClient || !steamId64) return false;
  const idStr = String(steamId64);
  knownFriendIds.add(idStr);
  try {
    if (typeof steamClient.overlay?.activateToWebPage === 'function') {
      steamClient.overlay.activateToWebPage(`steam://friends/add/${idStr}`);
      return true;
    }
    if (typeof steamClient.overlay?.activateDialogToUser === 'function') {
      steamClient.overlay.activateDialogToUser(0, BigInt(idStr));
      return true;
    }
  } catch (err) {
    console.warn('[Steamworks] addFriend failed:', err?.message || err);
  }
  return false;
});

ipcMain.handle('steam:updateLobbyState', (_event, state, joinable = true) => {
  if (!steamClient || !currentLobby) return false;
  try {
    currentLobby.setData('state', String(state || 'lobby'));
    currentLobby.setJoinable(Boolean(joinable));
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('steam:openInviteDialog', () => {
  if (!steamClient || !currentLobby) return false;
  try {
    currentLobby.openInviteDialog();
    return true;
  } catch (err) {
    console.warn('[Steamworks] openInviteDialog failed:', err?.message || err);
    return false;
  }
});

ipcMain.handle('steam:leaveLobby', () => {
  if (currentLobby) {
    try {
      currentLobby.leave();
    } catch {
      // ignore
    }
    currentLobby = null;
  }
  return true;
});

ipcMain.handle('steam:consumePendingInvite', () => {
  const data = pendingInviteData;
  pendingInviteData = null;
  return data;
});

app.on('before-quit', () => {
  if (currentLobby) {
    try {
      currentLobby.leave();
    } catch {
      // ignore
    }
    currentLobby = null;
  }
});

ipcMain.handle('steam:setStat', (_event, statName, value) => {
  if (!steamClient || typeof statName !== 'string' || typeof value !== 'number') return false;
  try {
    steamClient.stats.setInt(statName, Math.round(value));
    return steamClient.stats.store();
  } catch {
    return false;
  }
});

function isSteamCloudReady() {
  if (!steamClient || !steamClient.cloud) return false;
  try {
    return Boolean(steamClient.cloud.isEnabledForAccount() && steamClient.cloud.isEnabledForApp());
  } catch {
    return false;
  }
}

ipcMain.handle('steam:cloudIsAvailable', () => isSteamCloudReady());

ipcMain.handle('steam:cloudReadFile', (_event, name) => {
  if (!isSteamCloudReady() || typeof name !== 'string' || !name) return null;
  try {
    if (!steamClient.cloud.fileExists(name)) return null;
    return steamClient.cloud.readFile(name);
  } catch {
    return null;
  }
});

ipcMain.handle('steam:cloudWriteFile', (_event, name, content) => {
  if (!isSteamCloudReady() || typeof name !== 'string' || !name || typeof content !== 'string') {
    return false;
  }
  try {
    return Boolean(steamClient.cloud.writeFile(name, content));
  } catch {
    return false;
  }
});

enableSteamOverlayBeforeReady();

app.whenReady().then(() => {
  initSteamworks();
  initGdkStore();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
