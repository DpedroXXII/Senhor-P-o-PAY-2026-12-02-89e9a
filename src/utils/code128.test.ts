import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CODE128_PATTERNS,
  CODE128_QUIET_ZONE_MODULES,
  CODE128_START_B,
  CODE128_STOP,
  decodeCode128BBars,
  decodeCode128BModules,
  encodeCode128B,
  generateUniqueCardCode,
  generateUniqueReservationCode,
} from './code128';

test('ISO/IEC 15417 pattern table has 107 unique valid patterns', () => {
  assert.equal(CODE128_PATTERNS.length, 107);
  const unique = new Set(CODE128_PATTERNS);
  assert.equal(unique.size, 107);

  for (let i = 0; i < 106; i++) {
    const pat = CODE128_PATTERNS[i];
    assert.equal(pat.length, 6, `Pattern ${i} must have 6 elements`);
    const sum = pat.split('').reduce((acc, ch) => acc + Number(ch), 0);
    assert.equal(sum, 11, `Pattern ${i} (${pat}) must sum to 11 modules`);
  }

  const stop = CODE128_PATTERNS[CODE128_STOP];
  assert.equal(stop, '2331112');
  const stopSum = stop.split('').reduce((acc, ch) => acc + Number(ch), 0);
  assert.equal(stopSum, 13);
});

test('Code-128B round-trips customer cards and unique redemption vouchers', () => {
  const samples = [
    'SP-1001-01',
    'SP-4821-01',
    'SP-9999-01',
    'RES-592841',
    'RES-100001',
    'SP-GIFT:SP-1001-01:2026',
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-:/',
    'abcdefghijklmnopqrstuvwxyz !#$%&()*+,.',
  ];

  for (const sample of samples) {
    const encoded = encodeCode128B(sample);
    assert.equal(encoded.text, sample);
    assert.equal(encoded.codes[0], CODE128_START_B);
    assert.equal(encoded.codes[encoded.codes.length - 1], CODE128_STOP);
    assert.equal(encoded.quietZone, CODE128_QUIET_ZONE_MODULES);

    // Quiet zones on both sides >= 10 modules
    const firstBar = encoded.bars[0];
    const lastBar = encoded.bars[encoded.bars.length - 1];
    assert.ok(firstBar.x >= 10, 'Left quiet zone must be >= 10 modules');
    assert.ok(
      encoded.totalWidth - (lastBar.x + lastBar.width) >= 10,
      'Right quiet zone must be >= 10 modules'
    );

    // Decode from modules and from rendered SVG bar coordinates
    assert.equal(decodeCode128BModules(encoded.modules), sample);
    assert.equal(decodeCode128BBars(encoded.bars), sample);
  }
});

test('Code-128B checksum matches official weighted modulo-103 formula', () => {
  // Known vector: "SP-1001-01"
  // Start B = 104
  // S(51)*1 + P(48)*2 + -(13)*3 + 1(17)*4 + 0(16)*5 + 0(16)*6 + 1(17)*7 + -(13)*8 + 0(16)*9 + 1(17)*10
  const expectedSum =
    104 +
    51 * 1 +
    48 * 2 +
    13 * 3 +
    17 * 4 +
    16 * 5 +
    16 * 6 +
    17 * 7 +
    13 * 8 +
    16 * 9 +
    17 * 10;
  const encoded = encodeCode128B('SP-1001-01');
  assert.equal(encoded.checksum, expectedSum % 103);

  // Tampering with checksum must fail decoding
  const corrupted = [...encoded.modules];
  corrupted[corrupted.length - 13] = corrupted[corrupted.length - 13] === 1 ? 2 : 1;
  assert.throws(() => decodeCode128BModules(corrupted));
});

test('Different customer/voucher codes always produce distinct barcodes', () => {
  const a = encodeCode128B('SP-1001-01');
  const b = encodeCode128B('SP-1002-01');
  const r1 = encodeCode128B('RES-111111');
  const r2 = encodeCode128B('RES-111112');

  assert.notDeepEqual(a.modules, b.modules);
  assert.notDeepEqual(r1.modules, r2.modules);
  assert.notDeepEqual(a.modules, r1.modules);
});

test('Unique card and reservation code generators avoid collisions', () => {
  const existingRes = new Set<string>(['RES-123456', 'RES-654321']);
  for (let i = 0; i < 100; i++) {
    const code = generateUniqueReservationCode(existingRes);
    assert.match(code, /^RES-\d{6,8}$/);
    assert.equal(existingRes.has(code), false);
    existingRes.add(code);
  }

  const existingCards = new Set<string>(['SP-1001-01', 'SP-2001-01']);
  for (let i = 0; i < 100; i++) {
    const card = generateUniqueCardCode(existingCards);
    assert.match(card, /^SP-\d{4,6}-01$/);
    assert.equal(existingCards.has(card), false);
    existingCards.add(card);
  }
});
