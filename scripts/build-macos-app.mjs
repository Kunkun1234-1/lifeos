import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

if (process.platform !== "darwin") {
  console.error("macos:build requires macOS.");
  process.exit(1);
}

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const sourcePath = join(rootDir, "apps/macos/Sources/LifeOSApp.swift");
const appDir = join(rootDir, "dist/macos/LifeOS.app");
const contentsDir = join(appDir, "Contents");
const macosDir = join(contentsDir, "MacOS");
const resourcesDir = join(contentsDir, "Resources");
const binaryPath = join(macosDir, "LifeOS");
const icnsPath = join(resourcesDir, "AppIcon.icns");

const iconCandidates = [
  join(rootDir, "apps/mobile/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png"),
  join(rootDir, "public/pwa/icon-512.png"),
];
const iconSource = iconCandidates.find((p) => existsSync(p));

rmSync(appDir, { recursive: true, force: true });
mkdirSync(macosDir, { recursive: true });
mkdirSync(resourcesDir, { recursive: true });

if (iconSource) {
  const workDir = mkdtempSync(join(tmpdir(), "lifeos-icon-"));
  const iconsetDir = join(workDir, "AppIcon.iconset");
  mkdirSync(iconsetDir, { recursive: true });
  try {
    const sizes = [
      [16, "icon_16x16.png"],
      [32, "icon_16x16@2x.png"],
      [32, "icon_32x32.png"],
      [64, "icon_32x32@2x.png"],
      [128, "icon_128x128.png"],
      [256, "icon_128x128@2x.png"],
      [256, "icon_256x256.png"],
      [512, "icon_256x256@2x.png"],
      [512, "icon_512x512.png"],
      [1024, "icon_512x512@2x.png"],
    ];
    for (const [px, filename] of sizes) {
      execFileSync(
        "sips",
        ["-z", String(px), String(px), iconSource, "--out", join(iconsetDir, filename)],
        { stdio: "ignore" },
      );
    }
    execFileSync("iconutil", ["-c", "icns", iconsetDir, "-o", icnsPath], { stdio: "inherit" });
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

const infoPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>zh_CN</string>
  <key>CFBundleDisplayName</key>
  <string>LifeOS</string>
  <key>CFBundleExecutable</key>
  <string>LifeOS</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundleIdentifier</key>
  <string>com.kunkun1234.lifeos.macos</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>LifeOS</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>0.1.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSApplicationCategoryType</key>
  <string>public.app-category.productivity</string>
  <key>LSMinimumSystemVersion</key>
  <string>13.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSSupportsAutomaticGraphicsSwitching</key>
  <true/>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsLocalNetworking</key>
    <true/>
    <key>NSAllowsArbitraryLoads</key>
    <true/>
  </dict>
</dict>
</plist>
`;
writeFileSync(join(contentsDir, "Info.plist"), infoPlist, "utf8");

execFileSync(
  "xcrun",
  [
    "swiftc",
    "-module-cache-path",
    join(tmpdir(), "lifeos-swift-module-cache"),
    "-O",
    sourcePath,
    "-framework",
    "AppKit",
    "-framework",
    "WebKit",
    "-o",
    binaryPath,
  ],
  { stdio: "inherit" },
);

execFileSync("codesign", ["--force", "--deep", "--sign", "-", appDir], { stdio: "inherit" });

console.log(`Built ${appDir}`);
