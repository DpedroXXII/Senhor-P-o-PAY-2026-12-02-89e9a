/**
 * ISO/IEC 15417 Code-128 (Code Set B) encoder & decoder.
 * Produces genuine, standards-compliant 1D barcodes readable by any USB/Bluetooth
 * laser, CCD, or 2D optical cashier scanner directly off a mobile screen.
 */

// Official ISO/IEC 15417 Code-128 symbol patterns (values 0..106).
// Values 0..105: 6 widths (bar, space, bar, space, bar, space) summing to 11 modules.
// Value 106 (STOP): 7 widths (bar, space, bar, space, bar, space, bar) summing to 13 modules.
export const CODE128_PATTERNS: readonly string[] = [
  '212222', // 0   ' '
  '222122', // 1   '!'
  '222221', // 2   '"'
  '121223', // 3   '#'
  '121322', // 4   '$'
  '131222', // 5   '%'
  '122213', // 6   '&'
  '122312', // 7   "'"
  '132212', // 8   '('
  '221213', // 9   ')'
  '221312', // 10  '*'
  '231212', // 11  '+'
  '112232', // 12  ','
  '122132', // 13  '-'
  '122231', // 14  '.'
  '113222', // 15  '/'
  '123122', // 16  '0'
  '123221', // 17  '1'
  '223211', // 18  '2'
  '221132', // 19  '3'
  '221231', // 20  '4'
  '213212', // 21  '5'
  '223112', // 22  '6'
  '312131', // 23  '7'
  '311222', // 24  '8'
  '321122', // 25  '9'
  '321221', // 26  ':'
  '312212', // 27  ';'
  '322112', // 28  '<'
  '322211', // 29  '='
  '212123', // 30  '>'
  '212321', // 31  '?'
  '232121', // 32  '@'
  '111323', // 33  'A'
  '131123', // 34  'B'
  '131321', // 35  'C'
  '112313', // 36  'D'
  '132113', // 37  'E'
  '132311', // 38  'F'
  '211313', // 39  'G'
  '231113', // 40  'H'
  '231311', // 41  'I'
  '112133', // 42  'J'
  '112331', // 43  'K'
  '132131', // 44  'L'
  '113123', // 45  'M'
  '113321', // 46  'N'
  '133121', // 47  'O'
  '313121', // 48  'P'
  '211331', // 49  'Q'
  '231131', // 50  'R'
  '213113', // 51  'S'
  '213311', // 52  'T'
  '213131', // 53  'U'
  '311123', // 54  'V'
  '311321', // 55  'W'
  '331121', // 56  'X'
  '312113', // 57  'Y'
  '312311', // 58  'Z'
  '332111', // 59  '['
  '314111', // 60  '\'
  '221411', // 61  ']'
  '431111', // 62  '^'
  '111224', // 63  '_'
  '111422', // 64  '`'
  '121124', // 65  'a'
  '121421', // 66  'b'
  '141122', // 67  'c'
  '141221', // 68  'd'
  '112214', // 69  'e'
  '112412', // 70  'f'
  '122114', // 71  'g'
  '122411', // 72  'h'
  '142112', // 73  'i'
  '142211', // 74  'j'
  '241211', // 75  'k'
  '221114', // 76  'l'
  '413111', // 77  'm'
  '241112', // 78  'n'
  '134111', // 79  'o'
  '111242', // 80  'p'
  '121142', // 81  'q'
  '121241', // 82  'r'
  '114212', // 83  's'
  '124112', // 84  't'
  '124211', // 85  'u'
  '411212', // 86  'v'
  '421112', // 87  'w'
  '421211', // 88  'x'
  '212141', // 89  'y'
  '214121', // 90  'z'
  '412121', // 91  '{'
  '111143', // 92  '|'
  '111341', // 93  '}'
  '131141', // 94  '~'
  '114113', // 95  DEL
  '114311', // 96  FNC3
  '411113', // 97  FNC2
  '411311', // 98  SHIFT
  '113141', // 99  CODE C
  '114131', // 100 FNC4
  '311141', // 101 CODE A
  '411131', // 102 FNC1
  '211412', // 103 START A
  '211214', // 104 START B
  '211232', // 105 START C
  '2331112', // 106 STOP
];

export const CODE128_START_B = 104;
export const CODE128_STOP = 106;
export const CODE128_QUIET_ZONE_MODULES = 10;

export interface Code128Bar {
  x: number;
  width: number;
}

export interface Code128Encoded {
  text: string;
  codes: number[];
  checksum: number;
  modules: number[];
  bars: Code128Bar[];
  quietZone: number;
  totalWidth: number;
}

const PATTERN_TO_CODE = new Map<string, number>(
  CODE128_PATTERNS.map((pattern, index) => [pattern, index])
);

/**
 * Sanitizes text to printable ASCII characters valid in Code-128 Set B (char codes 32..126).
 */
export function sanitizeCode128B(input: string): string {
  const normalized = (input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  let out = '';
  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    if (code >= 32 && code <= 126) {
      out += normalized[i];
    }
  }
  return out;
}

/**
 * Encodes a string into a strict ISO/IEC 15417 Code-128B barcode layout.
 */
export function encodeCode128B(
  rawText: string,
  quietZone = CODE128_QUIET_ZONE_MODULES
): Code128Encoded {
  const text = sanitizeCode128B(rawText);
  if (!text) {
    throw new Error('Code-128B requires at least one printable ASCII character.');
  }

  const codes: number[] = [CODE128_START_B];
  let weightedSum = CODE128_START_B;

  for (let i = 0; i < text.length; i++) {
    const val = text.charCodeAt(i) - 32;
    codes.push(val);
    weightedSum += val * (i + 1);
  }

  const checksum = weightedSum % 103;
  codes.push(checksum);
  codes.push(CODE128_STOP);

  const modules: number[] = [];
  for (const sym of codes) {
    const pat = CODE128_PATTERNS[sym];
    for (let j = 0; j < pat.length; j++) {
      modules.push(Number(pat[j]));
    }
  }

  const bars: Code128Bar[] = [];
  let cursor = quietZone;
  for (let i = 0; i < modules.length; i++) {
    const w = modules[i];
    if (i % 2 === 0) {
      bars.push({ x: cursor, width: w });
    }
    cursor += w;
  }

  return {
    text,
    codes,
    checksum,
    modules,
    bars,
    quietZone,
    totalWidth: cursor + quietZone,
  };
}

/**
 * Decodes a sequence of Code-128B bar/space module widths back into text,
 * verifying Start Code B, Stop pattern, and modulo-103 checksum (just like a real scanner).
 */
export function decodeCode128BModules(modules: number[]): string {
  if (modules.length < 6 * 3 + 7 || (modules.length - 7) % 6 !== 0) {
    throw new Error('Invalid Code-128 module length.');
  }

  const symbolCount = (modules.length - 7) / 6;
  const codes: number[] = [];

  for (let s = 0; s < symbolCount; s++) {
    const pat = modules.slice(s * 6, s * 6 + 6).join('');
    const code = PATTERN_TO_CODE.get(pat);
    if (code === undefined) {
      throw new Error(`Unknown Code-128 pattern "${pat}" at symbol ${s}.`);
    }
    codes.push(code);
  }

  const stopPat = modules.slice(symbolCount * 6).join('');
  if (stopPat !== CODE128_PATTERNS[CODE128_STOP]) {
    throw new Error(`Invalid Code-128 stop pattern "${stopPat}".`);
  }

  if (codes[0] !== CODE128_START_B) {
    throw new Error(`Expected Start Code B (104), got ${codes[0]}.`);
  }

  const dataCodes = codes.slice(1, -1);
  const checksumCode = codes[codes.length - 1];

  let expectedSum = CODE128_START_B;
  for (let i = 0; i < dataCodes.length; i++) {
    expectedSum += dataCodes[i] * (i + 1);
  }
  const expectedChecksum = expectedSum % 103;
  if (checksumCode !== expectedChecksum) {
    throw new Error(
      `Code-128 checksum mismatch: expected ${expectedChecksum}, got ${checksumCode}.`
    );
  }

  return dataCodes.map((c) => String.fromCharCode(c + 32)).join('');
}

/**
 * Decodes an SVG bar list (`{ x, width }[]`) back to the original Code-128B string.
 */
export function decodeCode128BBars(bars: Code128Bar[]): string {
  if (bars.length < 4) {
    throw new Error('Not enough bars for a valid Code-128 symbol.');
  }
  const modules: number[] = [];
  for (let i = 0; i < bars.length; i++) {
    modules.push(bars[i].width);
    if (i < bars.length - 1) {
      const gap = bars[i + 1].x - (bars[i].x + bars[i].width);
      modules.push(gap);
    }
  }
  return decodeCode128BModules(modules);
}

/**
 * Generates a collision-free unique redemption voucher code (`RES-XXXXXX`)
 * using crypto randomness when available.
 */
export function generateUniqueReservationCode(existingCodes: Iterable<string>): string {
  const used = new Set<string>();
  for (const c of existingCodes) {
    used.add(c.trim().toUpperCase());
  }

  const randomDigits = (length: number): string => {
    const out: string[] = [];
    if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
      const bytes = new Uint32Array(length);
      globalThis.crypto.getRandomValues(bytes);
      for (let i = 0; i < length; i++) {
        out.push(String(bytes[i] % 10));
      }
    } else {
      for (let i = 0; i < length; i++) {
        out.push(String(Math.floor(Math.random() * 10)));
      }
    }
    if (out[0] === '0') out[0] = String(1 + (Number(out[length - 1]) % 9));
    return out.join('');
  };

  for (let attempt = 0; attempt < 50; attempt++) {
    const candidate = `RES-${randomDigits(6)}`;
    if (!used.has(candidate)) return candidate;
  }

  return `RES-${randomDigits(8)}`;
}

/**
 * Generates a collision-free unique customer loyalty card code (`SP-XXXX-01`).
 */
export function generateUniqueCardCode(existingCodes: Iterable<string>): string {
  const used = new Set<string>();
  for (const c of existingCodes) {
    used.add(c.trim().toUpperCase());
  }

  const randomDigits = (length: number): string => {
    const out: string[] = [];
    if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
      const bytes = new Uint32Array(length);
      globalThis.crypto.getRandomValues(bytes);
      for (let i = 0; i < length; i++) {
        out.push(String(bytes[i] % 10));
      }
    } else {
      for (let i = 0; i < length; i++) {
        out.push(String(Math.floor(Math.random() * 10)));
      }
    }
    if (out[0] === '0') out[0] = String(1 + (Number(out[length - 1]) % 9));
    return out.join('');
  };

  for (let attempt = 0; attempt < 50; attempt++) {
    const candidate = `SP-${randomDigits(4)}-01`;
    if (!used.has(candidate)) return candidate;
  }

  return `SP-${randomDigits(6)}-01`;
}
