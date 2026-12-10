import { packager } from '@electron/packager';
import selectionBinary from './build-desktop-native.mjs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const out = join(root, 'dist/desktop');
await mkdir(out, { recursive: true });
const paths = await packager({
  dir: join(root, 'apps/desktop'), out, name: 'LifeOS Pet',
  executableName: 'LifeOS Pet', appBundleId: 'app.lifeos.desktop-pet',
  platform: 'darwin', arch: 'arm64', electronVersion: require('electron/package.json').version,
  electronZipDir: process.env.LIFEOS_ELECTRON_ZIP_DIR || undefined,
  overwrite: true, asar: true, prune: false, extraResource: [selectionBinary], ignore: [/\/tests($|\/)/, /\/native($|\/)/, /\.md$/],
  extendInfo: { CFBundleURLTypes: [{ CFBundleURLName: 'LifeOS desktop companion', CFBundleURLSchemes: ['lifeos-pet'] }], LSUIElement: true },
});
const bundle = join(paths[0], 'LifeOS Pet.app');
// Local ad-hoc signing permits this machine to launch a freshly constructed bundle.
// Distribution to other Macs requires a Developer ID certificate and notarization.
execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', bundle], { stdio: 'inherit' });
execFileSync('/usr/bin/ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', bundle, join(out, 'LifeOS-Pet-mac-arm64.zip')], { stdio: 'inherit' });
console.log(`Desktop app: ${bundle}\nDownload: ${join(out, 'LifeOS-Pet-mac-arm64.zip')}`);
