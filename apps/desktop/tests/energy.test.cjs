const test = require('node:test');
const assert = require('node:assert/strict');
const {connectionCode, promptFor} = require('../energy.cjs');

test('pairing link pins endpoint and does not accept destinations, tokens or malformed codes', () => {
  const code = 'a'.repeat(43);
  const link = 'lifeos-pet://connect?code=' + code;
  assert.equal(connectionCode(link),code);
  for (const url of [link + '&origin=https://example.com',link.slice(0,-1),link.replace('code','token'),link.replace('connect','other')]) {
    assert.equal(connectionCode(url),undefined);
  }
});
test('timer handoffs, red lines, unoccupied peak and closing windows respect quiet mode', () => {
  const base = {minute:610,current:{mind:85,body:60},top3:['写作'],overall:70,coreRemaining:true};
  assert.equal(promptFor(base,{idle:1799999}),undefined);
  assert.equal(promptFor(base,{idle:1800000}).kind,'peak');
  assert.equal(promptFor(base,{idle:1800000,active:true}),undefined);
  assert.equal(promptFor({...base,current:{mind:20,body:80}},{mounted:true}).kind,'low');
  assert.equal(promptFor({...base,minute:1290,overall:44},{}).kind,'close');
  assert.equal(promptFor({...base,minute:1289,overall:44},{}),undefined);
  assert.equal(promptFor(base,{completed:'work'}).action,'stretching');
  assert.equal(promptFor(base,{completed:'rest'}).action,'wave');
  assert.equal(promptFor({...base,quiet:true},{completed:'work'}),undefined);
});
