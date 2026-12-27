#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
binary=$(mktemp -t lifeos-startup-test)
trap 'rm -f "$binary"' EXIT
swiftc ios/App/App/StartupRecoveryPolicy.swift tests/StartupRecoveryPolicyTests.swift -o "$binary"
"$binary"
node --input-type=module - <<'JS'
import assert from 'node:assert/strict';
import fs from 'node:fs';
const config = fs.readFileSync('capacitor.config.ts', 'utf8');
const expected = new URL(config.match(/url: "(https:\/\/[^"]+)"/)[1]).href;
for (const page of ['index.html', 'offline.html']) {
  const html = fs.readFileSync(`www/${page}`, 'utf8');
  const href = html.match(/<a href="([^"]+)">重新连接<\/a>/)?.[1];
  assert.equal(href, expected, `${page}: retry must target the remote origin`);
  console.log(`PASS: ${page} retry -> ${href}`);
}
JS
