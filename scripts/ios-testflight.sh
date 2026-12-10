#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
IOS_PROJECT="$ROOT_DIR/apps/mobile/ios/App/App.xcodeproj"
EXPORT_PLIST="$ROOT_DIR/apps/mobile/ios/ExportOptions-AppStore.plist"
DERIVED_DATA="${LIFEOS_IOS_DERIVED_DATA:-/tmp/lifeos-ios-release-dd}"
ARCHIVE_PATH="${LIFEOS_IOS_ARCHIVE_PATH:-/tmp/lifeos-ios-release/LifeOS.xcarchive}"
EXPORT_PATH="${LIFEOS_IOS_EXPORT_PATH:-/tmp/lifeos-ios-release/export}"

mkdir -p "$(dirname "$ARCHIVE_PATH")" "$EXPORT_PATH"
rm -rf "$ARCHIVE_PATH" "$EXPORT_PATH"

echo "==> Archiving LifeOS (Release, iPhone + iPad)..."
xcodebuild \
  -project "$IOS_PROJECT" \
  -scheme App \
  -configuration Release \
  -sdk iphoneos \
  -destination 'generic/platform=iOS' \
  -derivedDataPath "$DERIVED_DATA" \
  -archivePath "$ARCHIVE_PATH" \
  -allowProvisioningUpdates \
  archive

echo "==> Uploading archive to App Store Connect / TestFlight..."
xcodebuild \
  -exportArchive \
  -archivePath "$ARCHIVE_PATH" \
  -exportPath "$EXPORT_PATH" \
  -exportOptionsPlist "$EXPORT_PLIST" \
  -allowProvisioningUpdates

echo "==> Done! Check TestFlight in App Store Connect (usually processes in 3-10 minutes)."
