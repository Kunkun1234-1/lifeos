import { packager } from '@electron/packager';
import selectionBinary from './build-desktop-native.mjs';
import { buildLocalModel } from './build-desktop-local.mjs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const out = join(root, 'dist/desktop');
await mkdir(out, { recursive: true });
const localResources = buildLocalModel(out);

function detectSigningIdentity() {
  if (process.env.LIFEOS_SIGN_IDENTITY) return process.env.LIFEOS_SIGN_IDENTITY;
  try {
    const stdout = execFileSync('/usr/bin/security', ['find-identity', '-v', '-p', 'codesigning'], { encoding: 'utf8' });
    const devId = stdout.match(/"(Developer ID Application:[^"]+)"/);
    if (devId) return devId[1];
    const appleDev = stdout.match(/"(Apple Development:[^"]+)"/);
    if (appleDev) return appleDev[1];
  } catch {
    /* Fall back to ad-hoc signing when keychain lookup fails. */
  }
  return '-';
}

const iconCandidates = [
  join(root, 'apps/mobile/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'),
  join(root, 'public/pwa/icon-512.png'),
];
const iconSource = iconCandidates.find(p => existsSync(p));
let iconWorkDir = null;
let iconPath;
if (iconSource && process.platform === 'darwin') {
  iconWorkDir = mkdtempSync(join(tmpdir(), 'lifeos-desktop-icon-'));
  const iconsetDir = join(iconWorkDir, 'AppIcon.iconset');
  mkdirSync(iconsetDir, { recursive: true });
  const sizes = [
    [16, 'icon_16x16.png'], [32, 'icon_16x16@2x.png'],
    [32, 'icon_32x32.png'], [64, 'icon_32x32@2x.png'],
    [128, 'icon_128x128.png'], [256, 'icon_128x128@2x.png'],
    [256, 'icon_256x256.png'], [512, 'icon_256x256@2x.png'],
    [512, 'icon_512x512.png'], [1024, 'icon_512x512@2x.png'],
  ];
  for (const [px, filename] of sizes) {
    execFileSync('sips', ['-z', String(px), String(px), iconSource, '--out', join(iconsetDir, filename)], { stdio: 'ignore' });
  }
  iconPath = join(iconWorkDir, 'AppIcon.icns');
  execFileSync('iconutil', ['-c', 'icns', iconsetDir, '-o', iconPath], { stdio: 'inherit' });
}

try {
  const paths = await packager({
    dir: join(root, 'apps/desktop'),
    out,
    name: 'LifeOS',
    executableName: 'LifeOS',
    appBundleId: 'com.kunkun1234.lifeos.desktop',
    appVersion: require('../apps/desktop/package.json').version,
    buildVersion: '6',
    icon: iconPath,
    platform: 'darwin',
    arch: 'arm64',
    electronVersion: require('electron/package.json').version,
    electronZipDir: process.env.LIFEOS_ELECTRON_ZIP_DIR || undefined,
    overwrite: true,
    asar: true,
    prune: false,
    extraResource: [selectionBinary, ...localResources],
    ignore: [/\/renderer\/assets\/_shot($|\/)/, /\/tests($|\/)/, /\/native($|\/)/, /\.md$/],
    extendInfo: {
      CFBundleDisplayName: 'LifeOS',
      CFBundleURLTypes: [
        { CFBundleURLName: 'LifeOS desktop companion', CFBundleURLSchemes: ['lifeos-pet', 'lifeos'] },
      ],
    },
  });
  const bundle = join(paths[0], 'LifeOS.app');
  const identity = detectSigningIdentity();
  console.log('Signing desktop app' + (identity === '-' ? ' (ad hoc)' : ''));
  if (localResources.length) {
    execFileSync('/usr/bin/codesign', ['--force', '--sign', identity,
      join(bundle, 'Contents/Resources/lifeos-infer')], { stdio: 'inherit' });
  }
  execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', identity, bundle], { stdio: 'inherit' });

  const zipPath = join(out, 'LifeOS-mac-arm64.zip');
  execFileSync('/usr/bin/ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', bundle, zipPath], { stdio: 'inherit' });

  const dmgPath = join(out, 'LifeOS-mac-arm64.dmg');
  rmSync(dmgPath, { force: true });
  const dmgStage = mkdtempSync(join(tmpdir(), 'lifeos-dmg-'));
  try {
    execFileSync('/usr/bin/ditto', [bundle, join(dmgStage, 'LifeOS.app')], { stdio: 'inherit' });
    symlinkSync('/Applications', join(dmgStage, 'Applications'));
    execFileSync(
      '/usr/bin/hdiutil',
      ['create', '-volname', 'LifeOS', '-srcfolder', dmgStage, '-ov', '-format', 'UDZO', dmgPath],
      { stdio: 'inherit' },
    );
  } finally {
    rmSync(dmgStage, { recursive: true, force: true });
  }

  console.log(`Desktop app: ${bundle}\nInstaller DMG: ${dmgPath}\nArchive ZIP: ${zipPath}`);
} finally {
  if (iconWorkDir) rmSync(iconWorkDir, { recursive: true, force: true });
}
