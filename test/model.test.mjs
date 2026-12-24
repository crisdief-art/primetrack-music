import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
require(new URL('../model.js', import.meta.url).pathname);
const PT = globalThis.PT;
const created = '2026-12-22T00:00:00.000';
const sample = (video) => PT.release({ id: 'single-1', title: 'New Dawn', artist: 'KING BALE', kind: 'single', description: 'Electronic music', createdAt: created, video });
test('draft not sent without mp4', () => {
  const d = sample();
  assert.equal(PT.ready(d), false);
  assert.equal(PT.markSent(d, created).sentAt, null);
  assert.deepEqual(PT.confirm(d, 'YouTube', true).confirmed, []);
  assert.equal(PT.ready(sample({ name: 'invalid.mp3', bytes: 10 })), false);
});
test('size threshold', () => {
  assert.equal(PT.socialSizeEligible(sample({ name: 'v.mp4', bytes: 44999999 })), true);
  assert.equal(PT.socialSizeEligible(sample({ name: 'v.mp4', bytes: 45000000 })), false);
});
test('caption and confirm', () => {
  const s = PT.markSent(sample({ name: 't.mp4', bytes: 100 }), created);
  assert.ok(PT.caption(s).startsWith('NEW RELEASE FROM KING BALE ©️'));
  assert.equal(PT.allConfirmed(s), false);
  let c = PT.confirm(PT.confirm(PT.confirm(s, 'YouTube', true), 'Instagram', true), 'TikTok', true);
  assert.equal(PT.allConfirmed(c), true);
  assert.equal(PT.allConfirmed(PT.confirm(c, 'TikTok', false)), false);
});
test('urls', () => {
  assert.equal(PT.allowedDriveUrl('https://drive.google.com/drive/folders/abc'), true);
  assert.equal(PT.allowedDriveUrl('https://example.com/drive/folders/abc'), false);
  assert.equal(PT.allowedMakeUrl('https://us2.make.com/1/scenarios/2'), true);
  assert.equal(PT.allowedMakeUrl('http://us2.make.com/1/scenarios/2'), false);
});
test('backup roundtrip and flutter format', () => {
  const r = PT.markSent(sample({ name: 't.mp4', bytes: 100 }), created);
  const back = PT.decode(PT.encode(PT.defaultConfig(), [r]));
  assert.equal(back.releases[0].sentAt, created);
  assert.equal(back.releases[0].video.name, 't.mp4');
  assert.throws(() => PT.decode('{"version":2,"releases":[]}'));
});
