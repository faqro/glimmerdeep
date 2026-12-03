# Glimmerdeep

16-bit top-down cozy dungeon roguelike built with Phaser, TypeScript, Vite, Electron, and Capacitor.

Available on:
- [Windows](https://github.com/faqro/glimmerdeep/releases/latest) (Solo/Online/Local)
- [Android](https://github.com/faqro/glimmerdeep/releases/latest) (Solo/Online)
- [Web/PWA](https://faqro.github.io/glimmerdeep) (Solo/Online)
- [Nintendo DS](https://github.com/faqro/glimmerdeep-ds/releases/latest) (Solo)
- [Nintendo 3DS](https://github.com/faqro/glimmerdeep-3ds/releases/latest) (Solo/Online)
- [Nintendo Wii](https://github.com/faqro/glimmerdeep-wii/releases/latest) (Solo/Online/Local)

Coming soon:
- [Steam (Windows/Linux/macOS)](https://store.steampowered.com/app/1715140) (Solo/Online/Local)
- [Google Play Store (Mobile/Android TV)](https://play.google.com/store/apps/details?id=com.orion.glimmerdeep) (Solo/Online, Local for Android TV)
- [Fire OS (Mobile/Fire TV)]() (Solo/Online, Local for Fire TV)
- KaiOS (Solo/Online)
- PS Vita (Solo/Online)
- Microsoft Store (Solo/Online)

In consideration:
- PS3 (Solo/Online/Local)
- PSP (Solo)
- Wii U (Solo/Online/Local)

## Local Development

```bash
npm install
npm run dev          # Web / PWA dev server
npm run dev:mobile   # Mobile layout dev server
npm run build        # Typecheck + production web build
npm run build:mobile # Typecheck + Capacitor mobile build
npm run build:tv     # Typecheck + Capacitor TV (16:9) build
npm run build:vega   # Typecheck + Vega OS build
npm run electron:dev # Run Electron desktop build locally
```

---

## CI/CD Workflows & Required Configuration

The repository includes four GitHub Actions workflows:

1. **`.github/workflows/deploy.yml`** — Builds and deploys the Web / PWA version to GitHub Pages on pushes to `main`/`master`.
2. **`.github/workflows/deploy-worker.yml`** — Deploys the Cloudflare TURN credentials worker (`workers/turn-credentials/`).
3. **`.github/workflows/desktop-release.yml`** — Builds Windows Standalone (GitHub Release) and Windows/Linux/macOS Steamworks builds (uploaded to Steam via SteamCMD) on published GitHub Releases.
4. **`.github/workflows/android-release.yml`** — Builds and publishes all mobile/TV targets on published GitHub Releases:
   - **Android Standalone APK** → attached to GitHub Release
   - **Mobile Google Play AAB** → published to Google Play Console via `fastlane supply`
   - **Android TV Google Play AAB** → published to Google Play Console via `fastlane supply`
   - **Amazon Fire APK** & **Amazon Fire TV APK** → published to a single Amazon Appstore listing via the App Submission API
   - **Vega OS (`.vpkg`)** → attached to GitHub Release

---

## GitHub Repository Secrets

Configure these under **Settings → Secrets and variables → Actions → Secrets**.

### Web / Multiplayer (Cloudflare TURN Worker)
| Secret | Workflow | Description |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | `deploy-worker.yml` | Cloudflare API token with Workers Scripts Edit permission. |
| `CLOUDFLARE_ACCOUNT_ID` | `deploy-worker.yml` | Cloudflare Account ID where the `glimmerdeep-turn` worker is deployed. |

### Desktop / Steamworks (`desktop-release.yml`)
| Secret | Description |
| --- | --- |
| `STEAM_APP_ID` | Steamworks App ID (falls back to `480` if unset). |
| `STEAM_DLC_APP_ID` | Steamworks DLC App ID for the Expansion Pack (falls back to `0` if unset). |
| `STEAM_DEPOT_ID_WIN` | Steamworks Depot ID for Windows. |
| `STEAM_DEPOT_ID_LINUX` | Steamworks Depot ID for Linux. |
| `STEAM_DEPOT_ID_MAC` | Steamworks Depot ID for macOS. |
| `STEAM_USERNAME` | Steamworks build account username for SteamCMD. |
| `STEAM_PASSWORD` | Steamworks build account password (optional if `STEAM_CONFIG_VDF_BASE64` is provided). |
| `STEAM_CONFIG_VDF_BASE64` | Base64-encoded SteamCMD `config.vdf` containing a cached Steam Guard login token (recommended for unattended CI). |

### Android Signing (Shared by Standalone, Google Play, Amazon Fire, Amazon Fire TV)
| Secret | Description |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Base64-encoded release `.keystore` / `.jks` file. |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password. |
| `ANDROID_KEY_ALIAS` | Signing key alias inside the keystore. |
| `ANDROID_KEY_PASSWORD` | Signing key password. |

### Google Play & Play Games Services (`android-release.yml`)
| Secret | Description |
| --- | --- |
| `PLAY_SERVICE_ACCOUNT_JSON` | Full JSON contents of the Google Play API service account key used by `fastlane supply`. |
| `PLAY_GAMES_APP_ID` | Numeric Google Play Games Services Project ID. |
| `PGS_LB_SOLO` | Play Games Leaderboard ID for **Solo Speedrun**. |
| `PGS_LB_COOP` | Play Games Leaderboard ID for **Co-op Speedrun**. |
| `PGS_LB_SOLO_ALL_RUNS` | Play Games Leaderboard ID for **Solo All Runs** (numeric score: `levelsCleared * 1000 + roomsCleared`). |
| `PGS_ACHIEVEMENT_MAP` | JSON object mapping each `ACH_*` ID to its Play Games Achievement ID (e.g. `{"ACH_FIRST_BLOOD":"CgkI...", ...}`). |

### Amazon Appstore (`android-release.yml`)
| Secret | Description |
| --- | --- |
| `AMAZON_CLIENT_ID` | Login with Amazon (LWA) Client ID with `appstore::apps:readwrite` scope. |
| `AMAZON_CLIENT_SECRET` | Login with Amazon (LWA) Client Secret. |
| `AMAZON_APP_ID` | Amazon Appstore Application ID (`amzn1.devportal.mobileapp....`) shared by Fire and Fire TV APKs. |

---

## GitHub Repository Variables

Configure these under **Settings → Secrets and variables → Actions → Variables**.

| Variable | Workflow | Default | Description |
| --- | --- | --- | --- |
| `VITE_TURN_CREDENTIALS_URL` | `deploy.yml` | *(none)* | HTTPS URL of your deployed `glimmerdeep-turn` Cloudflare Worker for WebRTC TURN credentials. |
| `PLAY_IAP_SKU` | `android-release.yml` | `glimmerdeep_expansion` | In-app product ID for the Expansion Pack on Google Play. |
| `PLAY_MOBILE_TRACK` | `android-release.yml` | `internal` | Google Play release track for Mobile (`internal`, `alpha`, `beta`, `production`). |
| `PLAY_TV_TRACK` | `android-release.yml` | `internal` | Google Play release track for Android TV (e.g. `internal` or your TV form-factor track). |
| `DISABLE_GPLAY_UPLOAD` | `android-release.yml` | `false` | Set to `true` to skip the Google Play `fastlane supply` upload while still building downloadable Play Mobile & Android TV AAB artifacts (useful for your first manual upload). |
| `AMAZON_IAP_SKU` | `android-release.yml` | `glimmerdeep_expansion` | In-app item SKU for the Expansion Pack on Amazon Appstore & Vega OS (falls back to `PLAY_IAP_SKU`). |
| `DISABLE_AMAZON_UPLOAD` | `android-release.yml` | `false` | Set to `true` to skip the Amazon Appstore CLI upload while still building downloadable Fire & Fire TV APK artifacts (useful for your first manual upload). |

---

## External Service / Dashboard Setup

### 1. Cloudflare Worker (`workers/turn-credentials`)
Set these via `wrangler secret put` or in the **Cloudflare Dashboard → Workers & Pages → `glimmerdeep-turn` → Settings → Variables and Secrets**:
- **`TURN_KEY_ID`** *(Secret)*: Cloudflare Realtime / Calls TURN Key ID.
- **`TURN_KEY_API_TOKEN`** *(Secret)*: Cloudflare Realtime / Calls TURN API Token.
- **`TURN_TTL_SECONDS`** *(Variable, configured in `wrangler.toml`)*: Credential TTL in seconds (default `14400`).
- **`ALLOWED_ORIGINS`** *(Variable, configured in `wrangler.toml`)*: Comma-separated allowed CORS origins (default `*`).

### 2. Steamworks Partner Portal
- **App & Depots**: Configure Windows, Linux, and macOS depots matching `STEAM_DEPOT_ID_*`.
- **DLC**: Create the Expansion Pack DLC matching `STEAM_DLC_APP_ID`.
- **Achievements**: Create the 21 `ACH_*` achievements (`ACH_FIRST_BLOOD`, `ACH_BOSS_SLAYER`, `ACH_FLOOR_3`, `ACH_FLOOR_6`, `ACH_EVERHEART_RESTORED`, `ACH_SOLO_CHAMPION`, `ACH_COOP_CHAMPION`, `ACH_HOARDER`, `ACH_LORE_SEEKER`, `ACH_ITEM_COLLECTOR`, `ACH_JOURNAL_MASTER`, `ACH_SECRET_ARSENAL`, `ACH_PERSISTENT`, `ACH_PINCUSHION`, `ACH_FRUGAL`, `ACH_COLD_HEARTED`, `ACH_PACIFIST`, `ACH_NO_HEAL`, `ACH_SPEEDRUNNER`, `ACH_SOLO_FULL_CLEAR`, `ACH_COOP_FULL_CLEAR`).
- **Stats**: Create integer stats `total_deaths`, `spike_stabs`, `solo_best_time_ms`, `solo_clears`, `mp_best_time_ms`, `mp_clears`, `solo_best_run_score`, `solo_runs`.
- **Leaderboards**:
  - `Solo Speedrun` and `Co-op Speedrun` (sort: Ascending, display: Time / Milliseconds).
  - `Solo All Runs` (sort: Descending, display: Numeric; score encoded as `levelsCleared * 1000 + roomsCleared`).
- **Steam Cloud**: Enable Steam Cloud for the app (save file: `glimmerdeep_save_v1.json`).

### 3. Google Play Console & Google Cloud
- **Package Name**: `com.orion.glimmerdeep` (shared by both Mobile and Android TV; TV uses `versionCode = run_number * 10 + 2` vs Mobile `run_number * 10 + 1`).
- **Android TV Form Factor**: Enable **Android TV** under **Setup → Advanced settings → Form factors** and upload TV store listing assets.
- **Initial Manual Upload**: Set `DISABLE_GPLAY_UPLOAD` to `true`, run a release (or workflow dispatch) to generate the `glimmerdeep-play-mobile-aab` and `glimmerdeep-play-tv-aab` artifacts, and upload the first AABs manually in Play Console. Afterward, remove `DISABLE_GPLAY_UPLOAD` (or set to `false`) so `fastlane supply` can push automated updates.
- **In-App Product**: Create an active one-time managed product with ID **`glimmerdeep_expansion`** (or match `PLAY_IAP_SKU`).
- **Play Games Services**:
  - Enable **Saved Games** in Play Games Services configuration (for cloud saves).
  - Link your Play App Signing / upload keystore SHA-1 & SHA-256 fingerprints.
  - Create the 21 achievements and 3 leaderboards (`Solo Speedrun` and `Co-op Speedrun` as `Time / Elapsed time` in ms, `Smaller is better`; `Solo All Runs` as `Numeric` integer with 0 decimal places, `Larger is better`, score = `levelsCleared * 1000 + roomsCleared`), publish Play Games changes, and copy the IDs into `PLAY_GAMES_APP_ID`, `PGS_LB_SOLO`, `PGS_LB_COOP`, `PGS_LB_SOLO_ALL_RUNS`, and `PGS_ACHIEVEMENT_MAP`.
- **API Access**: Create a Google Cloud service account linked under **Setup → API access** with **Release manager** permissions for `com.orion.glimmerdeep`, and store its JSON key in `PLAY_SERVICE_ACCOUNT_JSON`.

### 4. Amazon Appstore Developer Console
- **Single App Listing (`com.orion.glimmerdeep`)**: Create your app listing (supporting both Fire / Mobile and Fire TV targets) and note its Application ID (`AMAZON_APP_ID`).
- **Initial Manual Upload**: Set `DISABLE_AMAZON_UPLOAD` to `true`, run a release to generate the `glimmerdeep-amazon-fire-apk` and `glimmerdeep-amazon-fire-tv-apk` artifacts, and upload them manually once in the Amazon Developer Console. Afterward, remove `DISABLE_AMAZON_UPLOAD` (or set to `false`) to enable automated `replaceApk` updates.
- **In-App Purchasing**: Create a **Non-Consumable (Entitlement)** item with SKU **`glimmerdeep_expansion`** (or match `AMAZON_IAP_SKU`), and upload the 64×64 icon at `steam-assets/amazon/expansion-icon-64x64.png`.
- **API Access**: Under **Settings → API Access**, link a Login with Amazon Security Profile and copy its Client ID and Client Secret into `AMAZON_CLIENT_ID` and `AMAZON_CLIENT_SECRET`.
