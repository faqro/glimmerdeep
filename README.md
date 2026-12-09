# Glimmerdeep

16-bit top-down cozy dungeon roguelike built with Phaser, TypeScript, Vite, Electron, and Capacitor.

Available on:
- [Windows](https://github.com/faqro/glimmerdeep/releases/latest) (Solo/Online/Local)
- [Android](https://github.com/faqro/glimmerdeep/releases/latest) (Solo/Online)
- [Web/PWA](https://faqro.github.io/glimmerdeep) (Solo/Online)
- [Nintendo DS](https://github.com/faqro/glimmerdeep-ds/releases/latest) (Solo)
- [Nintendo 3DS](https://github.com/faqro/glimmerdeep-3ds/releases/latest) (Solo/Online)
- [Nintendo Wii](https://github.com/faqro/glimmerdeep-wii/releases/latest) (Solo/Online/Local)
- [Fire OS (Mobile/Fire TV)](https://www.amazon.com/dp/B0HBQNVH68/) (Solo/Online, Local for Fire TV)

Coming soon:
- [Steam (Windows/Linux/macOS)](https://store.steampowered.com/app/1715140) (Solo/Online/Local)
- [Google Play Store (Mobile/Android TV)](https://play.google.com/store/apps/details?id=com.orion.glimmerdeep) (Solo/Online, Local for Android TV)
- [KaiOS](https://webstore.kaiostech.com/apps?bundle_id=kaios.app.glimmerdeep) (Solo/Online)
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
npm run dev:kaios    # KaiOS dev server (open /kaios.html)
npm run build        # Typecheck + production web build
npm run build:mobile # Typecheck + Capacitor mobile build
npm run build:tv     # Typecheck + Capacitor TV (16:9) build
npm run build:vega   # Typecheck + Vega OS build
npm run build:kaios  # Typecheck + KaiOS 3.0 packaged app build (dist-kaios/)
npm run electron:dev # Run Electron desktop build locally
```

---

## CI/CD Workflows & Required Configuration

The repository includes six GitHub Actions workflows:

1. **`.github/workflows/deploy.yml`** — Builds and deploys the Web / PWA version to GitHub Pages on pushes to `main`/`master`.
2. **`.github/workflows/deploy-worker.yml`** — Deploys the Cloudflare TURN credentials worker (`workers/turn-credentials/`).
3. **`.github/workflows/desktop-release.yml`** — Builds Windows Standalone (GitHub Release) and Windows/Linux/macOS Steamworks builds (uploaded to Steam via SteamCMD) on published GitHub Releases.
4. **`.github/workflows/android-release.yml`** — Builds and publishes all mobile/TV targets on published GitHub Releases:
   - **Android Standalone APK** → attached to GitHub Release
   - **Mobile Google Play AAB** → published to Google Play Console via `fastlane supply`
   - **Android TV Google Play AAB** → published to Google Play Console via `fastlane supply`
   - **Amazon Fire APK** & **Amazon Fire TV APK** → published to a single Amazon Appstore listing via the App Submission API
   - **Vega OS (`.vpkg`)** → attached to GitHub Release
5. **`.github/workflows/kaios-release.yml`** — Builds the KaiOS 3.0 packaged app on published GitHub Releases (or manually via *Run workflow*). The app ZIP and a KaiStore assets ZIP (banner, screenshots, icons, listing text) are attached to the GitHub Release for manual upload to the KaiOS developer portal.
6. **`.github/workflows/microsoft-store-release.yml`** — Packages the Electron Windows x64 build as a GDK `.msixvc` with `makepkg` (via `.github/scripts/package-gdk.ps1` and `gdk/`), then submits it to Microsoft Partner Center with the [Package Uploader](https://github.com/microsoft/PackageUploader) CLI on published GitHub Releases. Run manually via *Run workflow*; the upload only happens when *submit* is checked.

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

### Microsoft Store / Partner Center (`microsoft-store-release.yml`)
| Secret | Description |
| --- | --- |
| `PARTNER_CENTER_TENANT_ID` | Directory (tenant) ID of the Microsoft Entra ID tenant linked to your Partner Center account. |
| `PARTNER_CENTER_CLIENT_ID` | Application (client) ID of the Entra app registration used by Package Uploader. |
| `PARTNER_CENTER_CLIENT_SECRET` | Client secret of that app registration. |
| `GDK_LEKB_BASE64` | *(Optional)* Base64-encoded key from `makepkg genkey /ekb package.lekb`. When set, the package is encrypted with `/lk` (stable key, enables delta uploads); otherwise `/l` (unique key) is used. |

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

### KaiOS / KaiAds (`kaios-release.yml`)
| Secret | Description |
| --- | --- |
| `KAIADS_PUBLISHER_ID` | KaiAds Publisher ID from [publishers.kaiads.com](https://publishers.kaiads.com/). The workflow fails without it, because the KaiStore only accepts KaiAds-monetized apps. |

---

## GitHub Repository Variables

Configure these under **Settings → Secrets and variables → Actions → Variables**.

| Variable | Workflow | Default | Description |
| --- | --- | --- | --- |
| `VITE_TURN_CREDENTIALS_URL` | `deploy.yml`, `kaios-release.yml` | *(none)* | HTTPS URL of your deployed `glimmerdeep-turn` Cloudflare Worker for WebRTC TURN credentials. |
| `PLAY_IAP_SKU` | `android-release.yml` | `glimmerdeep_expansion` | In-app product ID for the Expansion Pack on Google Play. |
| `PLAY_MOBILE_TRACK` | `android-release.yml` | `internal` | Google Play release track for Mobile (`internal`, `alpha`, `beta`, `production`). |
| `PLAY_TV_TRACK` | `android-release.yml` | `internal` | Google Play release track for Android TV (e.g. `internal` or your TV form-factor track). |
| `DISABLE_GPLAY_UPLOAD` | `android-release.yml` | `false` | Set to `true` to skip the Google Play `fastlane supply` upload while still building downloadable Play Mobile & Android TV AAB artifacts (useful for your first manual upload). |
| `AMAZON_IAP_SKU` | `android-release.yml` | `glimmerdeep_expansion` | In-app item SKU for the Expansion Pack on Amazon Appstore & Vega OS (falls back to `PLAY_IAP_SKU`). |
| `DISABLE_AMAZON_UPLOAD` | `android-release.yml` | `false` | Set to `true` to skip the Amazon Appstore CLI upload while still building downloadable Fire & Fire TV APK artifacts (useful for your first manual upload). |
| `GDK_IDENTITY_NAME` | `microsoft-store-release.yml` | *(required)* | `Package/Identity/Name` from Partner Center **Game setup → Identity**. |
| `GDK_IDENTITY_PUBLISHER` | `microsoft-store-release.yml` | *(required)* | `Package/Identity/Publisher` (`CN=...`) from the same page. |
| `GDK_PUBLISHER_DISPLAY_NAME` | `microsoft-store-release.yml` | *(required)* | Publisher display name shown in the Store (`Package/Properties/PublisherDisplayName`). If the Identity page doesn't list it, use the publisher name under **Account settings → Organization profile**. |
| `GDK_STORE_ID` | `microsoft-store-release.yml` | *(required)* | Store ID of the game (e.g. `9NXXXXXXXXXX`); written to `MicrosoftGame.config` (XStore needs it) and used as the Package Uploader `bigId`. |
| `GDK_EXPANSION_STORE_ID` | `microsoft-store-release.yml` | *(required)* | Store ID of the Expansion Pack durable add-on; passed to `XStoreShowPurchaseUIAsync`. |
| `GDK_EXPANSION_OFFER_TOKEN` | `microsoft-store-release.yml` | `glimmerdeep_expansion` | Product ID given to the add-on in Partner Center; matched against `XStoreAddonLicense.inAppOfferToken` to detect ownership. |
| `GDK_MSA_APP_ID` / `GDK_TITLE_ID` | `microsoft-store-release.yml` | *(none)* | The **MSA app ID** and **Xbox Title ID** from the Identity page. Set both or neither (the config requires them together). The build still uses no Xbox services. The Package Family Name, Package SID, Xbox SCID and legacy product ID are not needed. |
| `PARTNER_CENTER_BRANCH` | `microsoft-store-release.yml` | `Main` | Partner Center branch that packages are uploaded to. |
| `PARTNER_CENTER_MARKET_GROUP` | `microsoft-store-release.yml` | `default` | Partner Center market group (case sensitive). |
| `DISABLE_PARTNER_CENTER_UPLOAD` | `microsoft-store-release.yml` | `false` | Set to `true` to skip the Package Uploader step (even on releases or with *submit* checked) while still building the downloadable `glimmerdeep-gdk-msixvc` artifact, e.g. before the Entra app is set up or for manual Partner Center uploads. |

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

### 5. Microsoft Store (GDK `.msixvc` via Partner Center)
The Windows build is the standalone Electron app (no Steamworks) wrapped with `gdk/MicrosoftGame.config` and packaged by `makepkg pack /pc` from the pinned October 2026 GDK (`GDK_VERSION` in the workflow). It uses no Xbox services (no Xbox Live, achievements or title ID), only the Store commerce APIs (XStore) for the Expansion Pack, so ID@Xbox membership is not required.

- **Product**: Create the game product in Partner Center and copy the Identity values (see the `GDK_*` variables above). The package version is `major.minor.patch.0` from `package.json`; the fourth part is reserved for the Store, so bump `package.json` for every submission.
- **Expansion Pack (XStore)**: Create a **Durable** add-on in Partner Center (without a package), set its *Product ID* to `glimmerdeep_expansion` (or match `GDK_EXPANSION_OFFER_TOKEN`) and copy its Store ID into `GDK_EXPANSION_STORE_ID`. The workflow compiles `gdk/store-addon/` (a Node-API addon using the `Microsoft.GDK.Windows` NuGet headers and `xgameruntime.lib`) against Electron and bundles it as `electron/native/gdk_store.node`. At runtime `electron/main.cjs` calls `XStoreQueryAddOnLicensesAsync` to detect ownership and `XStoreShowPurchaseUIAsync` to sell the add-on; the renderer treats it like the Play/Amazon IAP flow (skins/pets buy prompt and *Restore in-app purchases*). XStore only works from the installed Store package (it needs package identity and the Store ID), so test with `wdapp install` and a test account; running the loose Electron build leaves the expansion locked.
- **Branding**: Shell images in `gdk/assets/` are generated from `electron/icons/icon-1024.png` (100/150/44/480 px logos and a 1920×1080 splash). Replace them for final art.
- **Upload access**: Register an Entra ID application in the tenant linked to Partner Center, create a client secret, then in Partner Center go to **Account settings → User management → Microsoft Entra applications**, add the app and grant it **Read/Write** under *Publishing* for the product. The product and its branch must already exist (Package Uploader cannot create them).
- **Package**: The workflow always uploads the `glimmerdeep-gdk-msixvc` artifact (`.msixvc`, `.ekb`, Submission Validator log, `layout.xml`). Review `Validator_*.xml` before certification; the Electron executable does not call GDK APIs, so some warnings are expected. Without `GDK_LEKB_BASE64` the package uses `/l` and cannot be sideloaded before upload; set the key (`makepkg genkey /ekb package.lekb`, then base64) to get test-installable packages (`wdapp install <file>.msixvc`).
- **Submission**: Package Uploader only uploads the package; publishing to a sandbox or certification is done in Partner Center. For a dry run, use *Run workflow* with *submit* unchecked, or set `DISABLE_PARTNER_CENTER_UPLOAD` to `true` to also skip the upload on releases.
- **Local packaging**: Build the addon (set `GDK_NATIVE_ROOT` to the NuGet package's `native/<edition>/windows` folder with forward slashes, then in `gdk/store-addon` run `npm ci` and `npx node-gyp rebuild --target=<electron version> --arch=x64 --dist-url=https://electronjs.org/headers`) and copy `build/Release/gdk_store.node` to `electron/native/`. Then run `npx electron-builder --win dir --x64 --config.extraMetadata.steamworks=false --config.extraMetadata.microsoftStore=true --config.extraMetadata.msStoreExpansionId=<store id> --config.extraMetadata.msStoreExpansionToken=glimmerdeep_expansion`, set the `GDK_*` variables in your shell (with the GDK installed) and run `pwsh .github/scripts/package-gdk.ps1`.

### 6. KaiOS 3.0 (KaiStore + KaiAds)
The KaiOS target is a **packaged app** (not hosted) for 240×320 keypad phones. It is built only by `kaios-release.yml` / `npm run build:kaios` (`vite.kaios.config.ts`, `kaios.html`, `src/kaios/`); every KaiOS-specific behavior is gated behind `isKaiOsBuild()`, so the web/PWA and other builds are unchanged.

- **KaiAds**: Create a publisher account at [publishers.kaiads.com](https://publishers.kaiads.com/), store the Publisher ID in the `KAIADS_PUBLISHER_ID` secret, and host KaiAds' `app-ads.txt` (from [adstxt.kaiads.com](https://adstxt.kaiads.com/)) at the root of your publisher domain. The workflow downloads the KaiAds SDK v5 loader at build time and the manifest declares the required `ads-sdk` dependency. *Run workflow → test_ads* builds with KaiAds test mode (never submit such a build).
- **Release & submission**: Publish a GitHub Release (or run the workflow manually). Download `glimmerdeep-<tag>-kaios.zip` (the app; `manifest.webmanifest` and `index.html` are at the ZIP root) and `glimmerdeep-<tag>-kaios-store-assets.zip` (240×130 marketing banner, 240×320 screenshots, 56/112 icons, `listing.txt`), then upload them manually at [developer.kaiostech.com](https://developer.kaiostech.com/devlogin/) (OS series 3.0.x, portrait). The manifest version is derived from `package.json` as `3.<major*100+minor>.<patch>` (e.g. `1.8.8` → `3.108.8`) so it never collides with a 2.5 build.
- **Manifest permissions**: only `audio-channel-content` (music/SFX) is requested. `tcp-socket` is **not** needed — it only covers the raw `mozTCPSocket` API; WebSocket (MQTT/Nostr signaling), WebRTC and `fetch` use KaiOS's implicit network access. `systemXHR` is not needed either (the TURN worker allows CORS). The emulated cursor is disabled (`"cursor": false`), and the developer site (`https://orion-studio-ca.github.io`) is listed under `b2g_features.developer`.
- **Controls** (keypad only; keyboard, gamepad, touch and the cursor are ignored): D-pad moves and aims automatically along the last direction pressed; **OK / 5** attacks; **left softkey** interacts; **right softkey** pauses (back in menus); **1 / 3** cycle inventory slots; **0** drops the active item; **#** dashes and **\*** opens the map. **Backspace** is intercepted so it can never close the app (it only acts as *back* in menus).
- **Progression**: players start with only the Lavender skin; every other skin and pet (except *None*) shows a lock icon. Once per week, after at least 5 finished games (solo or online) since the previous lootbox, the main menu's **LOOTBOX** button opens a box that unlocks a random skin or pet that is still locked. It is unavailable once everything is unlocked.
- **Ads**: a fullscreen KaiAds interstitial shows at launch and again after every 5th finished game (death or victory, solo or online). The next ad is preloaded when the 5th game starts, the game and music are paused while it is shown, and a failed or missing ad never blocks the game.
- **Device notes**: the game uses a portrait canvas 240 logical px wide whose height follows the real window shape (264–330 px), so it fills any 240×320-ish screen above a softkey label bar. In a run the HUD is a top bar (hearts, stamina, shards, minimap) and a bottom bar (inventory and key hints) around a full-width room view; the shop becomes a vertical list, the skin/pet browsers use 3 columns, and the menu art is cropped to the screen ratio. KaiOS 3.0 runs Gecko 84, so the bundle is built as a classic script for `firefox84` with small polyfills (`src/kaios/polyfills.ts`) for APIs used by the multiplayer stack. Test on a real 256 MB device: the audio assets (~19 MB) and Phaser's renderer are the main memory/size risks.
