import fs from 'fs';
import path from 'path';
import { defineConfig, Plugin } from 'vite';

const OUT_DIR = 'dist-kaios';

// KaiStore needs 3.x.y versions that never collide with 2.5 builds: 1.8.8 -> 3.108.8, 2.0.0 -> 3.200.0.
function getKaiOsVersion(): string {
  const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')) as { version: string };
  const [major = 0, minor = 0, patch = 0] = pkg.version.split('.').map((n) => parseInt(n, 10) || 0);
  return `3.${major * 100 + minor}.${patch}`;
}

function copyDir(src: string, dst: string): void {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else fs.copyFileSync(from, to);
  }
}

// Turns the Vite output into a KaiOS 3.0 packaged-app directory (zip its contents to submit it).
function kaiOsPackagePlugin(): Plugin {
  const outDir = path.resolve(__dirname, OUT_DIR);
  const kaiAdsLoader = path.resolve(__dirname, 'kaios/vendor/kaiads.v5.min.js');
  const hasKaiAdsLoader = fs.existsSync(kaiAdsLoader);

  return {
    name: 'kaios-package',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        // Gecko on KaiOS 3.0 predates import.meta, so the bundle is a classic script (see output.format).
        let out = html
          .replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/g, '<script defer src="$1"></script>')
          .replace('</head>', `  <link rel="stylesheet" href="${ctx.server ? '/kaios/kaios.css' : './kaios.css'}" />\n  </head>`);
        if (hasKaiAdsLoader) {
          out = out.replace('</head>', '  <script src="./kaiads.v5.min.js"></script>\n  </head>');
        }
        return out;
      },
    },
    closeBundle() {
      const html = path.join(outDir, 'kaios.html');
      if (fs.existsSync(html)) fs.renameSync(html, path.join(outDir, 'index.html'));

      const manifest = fs
        .readFileSync(path.resolve(__dirname, 'kaios/manifest.webmanifest'), 'utf8')
        .replace('__KAIOS_VERSION__', getKaiOsVersion());
      fs.writeFileSync(path.join(outDir, 'manifest.webmanifest'), manifest);
      // KaiStore also expects a default-language manifest next to the main one.
      fs.writeFileSync(path.join(outDir, 'manifest.en-US.webmanifest'), manifest);

      copyDir(path.resolve(__dirname, 'kaios/icons'), path.join(outDir, 'icons'));
      fs.copyFileSync(path.resolve(__dirname, 'kaios/kaios.css'), path.join(outDir, 'kaios.css'));
      if (hasKaiAdsLoader) fs.copyFileSync(kaiAdsLoader, path.join(outDir, 'kaiads.v5.min.js'));
    },
  };
}

export default defineConfig({
  base: './',
  define: {
    'import.meta.env.VITE_KAIOS': JSON.stringify('true'),
    // Never inherit another target's flags from the environment.
    'import.meta.env.VITE_MOBILE': JSON.stringify('false'),
    'import.meta.env.VITE_ANDROID_TV': JSON.stringify('false'),
    'import.meta.env.VITE_DESKTOP': JSON.stringify('false'),
    'import.meta.env.VITE_STEAMWORKS': JSON.stringify('false'),
    'import.meta.env.VITE_GOOGLE_PLAY': JSON.stringify('false'),
    'import.meta.env.VITE_AMAZON': JSON.stringify('false'),
    'import.meta.env.VITE_VEGA_OS': JSON.stringify('false'),
  },
  plugins: [kaiOsPackagePlugin()],
  // Public assets (PWA service worker, icons, manifest) belong to the web build only.
  publicDir: false,
  build: {
    outDir: OUT_DIR,
    assetsInlineLimit: 0,
    // KaiOS 3.0 runs Gecko 84.
    target: 'firefox84',
    rollupOptions: {
      input: {
        index: path.resolve(__dirname, 'kaios.html'),
      },
      output: {
        format: 'iife',
      },
    },
  },
  server: {
    port: 5177,
    open: false,
  },
});
