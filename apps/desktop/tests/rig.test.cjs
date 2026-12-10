const { test } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const path = require('node:path');

const rigDir = path.join(__dirname, '..', 'renderer', 'assets', 'rig');
const rig = JSON.parse(readFileSync(path.join(rigDir, 'rig.json'), 'utf8'));

const EXPECTED_PARTS = {
  deskBoy: ['body', 'head', 'eyeL', 'eyeR', 'eyesClosed', 'handL', 'handR', 'armRaised', 'handRaised', 'sleeveWave', 'boyRim'],
  lyingDog: ['body', 'head', 'earL', 'earR', 'tail', 'pawL', 'pawR'],
  gamer: ['body', 'head', 'eyeL', 'eyeR', 'pad'],
  stretch: ['body', 'head', 'armL', 'armR'],
  walker: ['torso', 'head', 'armFar', 'armNear', 'legFar', 'legNear'],
  trotDog: ['body', 'head', 'earL', 'earR', 'tail', 'legBack', 'legFront'],
};

test('rig contains exactly the expected characters and parts', () => {
  assert.deepEqual(Object.keys(rig.characters).sort(), Object.keys(EXPECTED_PARTS).sort());
  for (const [charName, char] of Object.entries(rig.characters)) {
    assert.deepEqual(char.parts.map(p => p.name).sort(), EXPECTED_PARTS[charName].sort(),
      `${charName} part list changed`);
  }
});

for (const [charName, char] of Object.entries(rig.characters)) {
  test(`${charName}: every part file exists with a unique name`, () => {
    const names = new Set();
    for (const part of char.parts) {
      assert.ok(!names.has(part.name), `duplicate part name ${part.name}`);
      names.add(part.name);
      assert.ok(existsSync(path.join(rigDir, part.file)), `missing ${part.file}`);
      assert.ok(part.w > 0 && part.h > 0, `${part.name} has empty bounds`);
    }
  });

  test(`${charName}: parents exist and the hierarchy is acyclic`, () => {
    const byName = new Map(char.parts.map(p => [p.name, p]));
    for (const part of char.parts) {
      if (part.parent == null) continue;
      assert.ok(byName.has(part.parent), `${part.name} has unknown parent ${part.parent}`);
      const seen = new Set([part.name]);
      for (let n = byName.get(part.parent); n; n = byName.get(n.parent)) {
        assert.ok(!seen.has(n.name), `cycle through ${n.name}`);
        seen.add(n.name);
      }
    }
  });

  test(`${charName}: pivots and crops stay inside the source bounds`, () => {
    for (const part of char.parts) {
      const [px, py] = part.pivot;
      assert.ok(px >= 0 && px < char.sourceWidth, `${part.name} pivot x ${px}`);
      assert.ok(py >= 0 && py < char.sourceHeight, `${part.name} pivot y ${py}`);
      assert.ok(part.x >= 0 && part.y >= 0, `${part.name} crop origin out of bounds`);
      assert.ok(part.x + part.w <= char.sourceWidth && part.y + part.h <= char.sourceHeight,
        `${part.name} crop ${part.x}+${part.w}x${part.y}+${part.h} exceeds source`);
    }
  });

  test(`${charName}: z order is unique and restAlpha is 0 or 1`, () => {
    const zs = new Set(char.parts.map(p => p.z));
    assert.equal(zs.size, char.parts.length, 'duplicate z values');
    for (const part of char.parts) assert.ok(part.restAlpha === 0 || part.restAlpha === 1);
  });
}

test('rig-data.js payload matches rig.json', () => {
  const src = readFileSync(path.join(rigDir, 'rig-data.js'), 'utf8');
  const embedded = JSON.parse(src.replace(/^window\.PET_RIG=/, '').replace(/;\s*$/, ''));
  assert.deepEqual(embedded, rig);
});
