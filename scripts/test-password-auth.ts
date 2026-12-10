import assert from "node:assert/strict";
import {
  hashPassword,
  isValidPassword,
  isValidUsername,
  normalizeUsername,
  verifyPassword,
} from "../src/lib/password";

async function main() {
  // Hash/verify roundtrip.
  const hash = await hashPassword("correct horse battery staple");
  assert.match(
    hash,
    /^pbkdf2_sha256\$600000\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/
  );
  assert.equal(await verifyPassword("correct horse battery staple", hash), true);

  // Wrong password fails.
  assert.equal(
    await verifyPassword("wrong horse battery staple", hash),
    false
  );

  // Tampered hash fails (flip a char in the digest part).
  const tampered = hash.slice(0, -2) + (hash.endsWith("a") ? "b" : "a");
  assert.equal(await verifyPassword("correct horse battery staple", tampered), false);

  // Malformed stored strings fail instead of throwing.
  for (const bad of ["", "x", "pbkdf2_sha256", "pbkdf2_sha256$0$AA$AA", "pbkdf2_sha256$600000$!!$AA", "md5$1$AA$AA"]) {
    assert.equal(await verifyPassword("pw", bad), false, `bad stored: ${bad}`);
  }

  // Different salts → different hashes for the same password.
  const hash2 = await hashPassword("correct horse battery staple");
  assert.notEqual(hash, hash2);
  assert.equal(await verifyPassword("correct horse battery staple", hash2), true);

  // A non-default iteration count in the stored string is honored.
  const custom = "pbkdf2_sha256$1$" + hash.split("$")[2] + "$" + hash.split("$")[3];
  assert.equal(await verifyPassword("correct horse battery staple", custom), false);

  // normalizeUsername + isValidUsername.
  assert.equal(normalizeUsername("  Kai_Wang123 "), "kai_wang123");
  for (const ok of ["abc", "kai_wang123", "a1_", "x".repeat(24)]) {
    assert.equal(isValidUsername(normalizeUsername(ok)), true, `username: ${ok}`);
  }
  for (const bad of ["ab", "x".repeat(25), "has space", "has-dash", "中文字", "UPPER ok?", "a.b"]) {
    assert.equal(isValidUsername(normalizeUsername(bad)), false, `username: ${bad}`);
  }

  // Password length rules.
  assert.equal(isValidPassword("1234567"), false);
  assert.equal(isValidPassword("12345678"), true);
  assert.equal(isValidPassword("x".repeat(128)), true);
  assert.equal(isValidPassword("x".repeat(129)), false);

  console.log("password-auth tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
