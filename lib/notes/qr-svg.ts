/**
 * Zero-dependency, pure TypeScript QR Code SVG generator.
 * Implements ISO/IEC 18004 Byte mode with ECC Level L across Versions 1–6 (up to 134 UTF-8 bytes).
 */

export interface QrSvgOptions {
  size?: number;
  margin?: number;
  color?: string;
  background?: string;
}

interface QrVersionSpec {
  version: number;
  dimension: number;
  totalCodewords: number;
  dataCodewords: number;
  eccPerBlock: number;
  numBlocks: number;
  maxBytes: number;
  remainderBits: number;
  alignmentCenters: readonly number[];
}

// ISO/IEC 18004 ECC Level L parameters for Versions 1 through 6 (Group 1 only)
const QR_VERSIONS_L: readonly QrVersionSpec[] = [
  {
    version: 1,
    dimension: 21,
    totalCodewords: 26,
    dataCodewords: 19,
    eccPerBlock: 7,
    numBlocks: 1,
    maxBytes: 17,
    remainderBits: 0,
    alignmentCenters: [],
  },
  {
    version: 2,
    dimension: 25,
    totalCodewords: 44,
    dataCodewords: 34,
    eccPerBlock: 10,
    numBlocks: 1,
    maxBytes: 32,
    remainderBits: 7,
    alignmentCenters: [6, 18],
  },
  {
    version: 3,
    dimension: 29,
    totalCodewords: 70,
    dataCodewords: 55,
    eccPerBlock: 15,
    numBlocks: 1,
    maxBytes: 53,
    remainderBits: 7,
    alignmentCenters: [6, 22],
  },
  {
    version: 4,
    dimension: 33,
    totalCodewords: 100,
    dataCodewords: 80,
    eccPerBlock: 20,
    numBlocks: 1,
    maxBytes: 78,
    remainderBits: 7,
    alignmentCenters: [6, 26],
  },
  {
    version: 5,
    dimension: 37,
    totalCodewords: 134,
    dataCodewords: 108,
    eccPerBlock: 26,
    numBlocks: 1,
    maxBytes: 106,
    remainderBits: 7,
    alignmentCenters: [6, 30],
  },
  {
    version: 6,
    dimension: 41,
    totalCodewords: 172,
    dataCodewords: 136,
    eccPerBlock: 18,
    numBlocks: 2,
    maxBytes: 134,
    remainderBits: 7,
    alignmentCenters: [6, 34],
  },
];

// GF(256) lookup tables with primitive polynomial 0x11d (x^8 + x^4 + x^3 + x^2 + 1)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) {
      x ^= 0x11d;
    }
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function computeRsGenerator(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function computeRsEcc(data: Uint8Array, eccLen: number): Uint8Array {
  const gen = computeRsGenerator(eccLen);
  const rem = new Uint8Array(data.length + eccLen);
  rem.set(data, 0);

  for (let i = 0; i < data.length; i++) {
    const factor = rem[i];
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j++) {
        rem[i + j] ^= gfMul(gen[j], factor);
      }
    }
  }

  return rem.slice(data.length);
}

function encodeDataCodewords(bytes: Uint8Array, spec: QrVersionSpec): Uint8Array {
  const bits: number[] = [];

  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >> i) & 1);
    }
  };

  // Mode indicator: Byte mode = 0100
  pushBits(0b0100, 4);
  // Character count indicator: 8 bits for Versions 1–9 in Byte mode
  pushBits(bytes.length, 8);

  for (let i = 0; i < bytes.length; i++) {
    pushBits(bytes[i], 8);
  }

  const totalDataBits = spec.dataCodewords * 8;
  const terminatorLen = Math.min(4, totalDataBits - bits.length);
  for (let i = 0; i < terminatorLen; i++) {
    bits.push(0);
  }

  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const codewords = new Uint8Array(spec.dataCodewords);
  const byteCount = bits.length / 8;
  for (let i = 0; i < byteCount; i++) {
    let b = 0;
    for (let k = 0; k < 8; k++) {
      b = (b << 1) | bits[i * 8 + k];
    }
    codewords[i] = b;
  }

  // Pad remaining capacity with alternating 0xEC, 0x11
  let padIdx = 0;
  for (let i = byteCount; i < spec.dataCodewords; i++) {
    codewords[i] = padIdx % 2 === 0 ? 0xec : 0x11;
    padIdx++;
  }

  return codewords;
}

function buildInterleavedBitStream(
  dataCodewords: Uint8Array,
  spec: QrVersionSpec,
): Uint8Array {
  const blockDataSize = spec.dataCodewords / spec.numBlocks;
  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];

  for (let b = 0; b < spec.numBlocks; b++) {
    const start = b * blockDataSize;
    const block = dataCodewords.slice(start, start + blockDataSize);
    dataBlocks.push(block);
    eccBlocks.push(computeRsEcc(block, spec.eccPerBlock));
  }

  const interleaved: number[] = [];
  for (let i = 0; i < blockDataSize; i++) {
    for (let b = 0; b < spec.numBlocks; b++) {
      interleaved.push(dataBlocks[b][i]);
    }
  }
  for (let i = 0; i < spec.eccPerBlock; i++) {
    for (let b = 0; b < spec.numBlocks; b++) {
      interleaved.push(eccBlocks[b][i]);
    }
  }

  const totalBits = interleaved.length * 8 + spec.remainderBits;
  const bitStream = new Uint8Array(totalBits);
  for (let i = 0; i < interleaved.length; i++) {
    const cw = interleaved[i];
    for (let bit = 0; bit < 8; bit++) {
      bitStream[i * 8 + bit] = (cw >> (7 - bit)) & 1;
    }
  }
  // Remainder bits are already 0
  return bitStream;
}

function computeFormatBits(maskPattern: number): number {
  // ECC Level L = 01
  const data = (0b01 << 3) | (maskPattern & 0b111);
  let rem = data << 10;
  for (let i = 4; i >= 0; i--) {
    if ((rem >> (i + 10)) & 1) {
      rem ^= 0x537 << i;
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function maskCondition(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return false;
  }
}

function drawFormatInfo(modules: Uint8Array, dim: number, mask: number): void {
  const formatBits = computeFormatBits(mask);
  const bit = (idx: number) => (formatBits >> idx) & 1;

  // Copy 1 (around top-left finder)
  for (let i = 0; i <= 5; i++) {
    modules[i * dim + 8] = bit(i);
  }
  modules[7 * dim + 8] = bit(6);
  modules[8 * dim + 8] = bit(7);
  modules[8 * dim + 7] = bit(8);
  for (let i = 9; i < 15; i++) {
    modules[8 * dim + (14 - i)] = bit(i);
  }

  // Copy 2 (top-right and bottom-left)
  for (let i = 0; i < 8; i++) {
    modules[8 * dim + (dim - 1 - i)] = bit(i);
  }
  for (let i = 8; i < 15; i++) {
    modules[(dim - 15 + i) * dim + 8] = bit(i);
  }
}

function evaluatePenalty(modules: Uint8Array, dim: number): number {
  let penalty = 0;

  // N1: Adjacent modules in row/column in same color (>= 5)
  for (let r = 0; r < dim; r++) {
    let runColor = modules[r * dim];
    let runLen = 1;
    for (let c = 1; c < dim; c++) {
      const val = modules[r * dim + c];
      if (val === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = val;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }

  for (let c = 0; c < dim; c++) {
    let runColor = modules[c];
    let runLen = 1;
    for (let r = 1; r < dim; r++) {
      const val = modules[r * dim + c];
      if (val === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = val;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }

  // N2: 2x2 blocks of same color
  for (let r = 0; r < dim - 1; r++) {
    for (let c = 0; c < dim - 1; c++) {
      const v = modules[r * dim + c];
      if (
        v === modules[r * dim + c + 1] &&
        v === modules[(r + 1) * dim + c] &&
        v === modules[(r + 1) * dim + c + 1]
      ) {
        penalty += 3;
      }
    }
  }

  // N3: 1:1:3:1:1 finder-like ratio preceded or followed by 4 light modules
  const isN3Pattern = (seq: number[]): boolean => {
    if (seq.length < 11) return false;
    // Check 0,0,0,0,1,0,1,1,1,0,1 or 1,0,1,1,1,0,1,0,0,0,0
    const leftLight =
      seq[0] === 0 &&
      seq[1] === 0 &&
      seq[2] === 0 &&
      seq[3] === 0 &&
      seq[4] === 1 &&
      seq[5] === 0 &&
      seq[6] === 1 &&
      seq[7] === 1 &&
      seq[8] === 1 &&
      seq[9] === 0 &&
      seq[10] === 1;
    const rightLight =
      seq[0] === 1 &&
      seq[1] === 0 &&
      seq[2] === 1 &&
      seq[3] === 1 &&
      seq[4] === 1 &&
      seq[5] === 0 &&
      seq[6] === 1 &&
      seq[7] === 0 &&
      seq[8] === 0 &&
      seq[9] === 0 &&
      seq[10] === 0;
    return leftLight || rightLight;
  };

  const windowBuf = new Array<number>(11);
  for (let r = 0; r < dim; r++) {
    for (let c = 0; c <= dim - 11; c++) {
      for (let k = 0; k < 11; k++) {
        windowBuf[k] = modules[r * dim + c + k];
      }
      if (isN3Pattern(windowBuf)) penalty += 40;
    }
  }
  for (let c = 0; c < dim; c++) {
    for (let r = 0; r <= dim - 11; r++) {
      for (let k = 0; k < 11; k++) {
        windowBuf[k] = modules[(r + k) * dim + c];
      }
      if (isN3Pattern(windowBuf)) penalty += 40;
    }
  }

  // N4: Dark module balance
  let darkCount = 0;
  const total = dim * dim;
  for (let i = 0; i < total; i++) {
    darkCount += modules[i];
  }
  const k = Math.floor(Math.abs(darkCount * 20 - total) / total);
  penalty += k * 10;

  return penalty;
}

function buildQrMatrix(data: string): { modules: Uint8Array; dimension: number } {
  const bytes = new TextEncoder().encode(data);
  const spec = QR_VERSIONS_L.find((v) => bytes.length <= v.maxBytes);
  if (!spec) {
    throw new Error(
      `QR code data length (${bytes.length} bytes) exceeds maximum supported capacity (134 bytes for Version 6-L).`,
    );
  }

  const dim = spec.dimension;
  const baseModules = new Uint8Array(dim * dim);
  const isFunction = new Uint8Array(dim * dim);

  const setFunction = (r: number, c: number, dark: number) => {
    baseModules[r * dim + c] = dark;
    isFunction[r * dim + c] = 1;
  };

  // Finder patterns (7x7) + 1-module light separators
  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || r >= dim || c < 0 || c >= dim) continue;
        const isDark =
          dr >= 0 &&
          dr <= 6 &&
          dc >= 0 &&
          dc <= 6 &&
          (dr === 0 ||
            dr === 6 ||
            dc === 0 ||
            dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4))
            ? 1
            : 0;
        setFunction(r, c, isDark);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, dim - 7);
  drawFinder(dim - 7, 0);

  // Timing patterns (row 6, col 6)
  for (let i = 8; i < dim - 8; i++) {
    const bit = i % 2 === 0 ? 1 : 0;
    if (!isFunction[6 * dim + i]) setFunction(6, i, bit);
    if (!isFunction[i * dim + 6]) setFunction(i, 6, bit);
  }

  // Alignment patterns (Versions 2–6)
  for (const ar of spec.alignmentCenters) {
    for (const ac of spec.alignmentCenters) {
      // Skip positions overlapping finder zones
      const overlapsTopLeft = ar <= 8 && ac <= 8;
      const overlapsTopRight = ar <= 8 && ac >= dim - 9;
      const overlapsBottomLeft = ar >= dim - 9 && ac <= 8;
      if (overlapsTopLeft || overlapsTopRight || overlapsBottomLeft) continue;

      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const isDark =
            Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0)
              ? 1
              : 0;
          setFunction(ar + dr, ac + dc, isDark);
        }
      }
    }
  }

  // Dark module
  setFunction(dim - 8, 8, 1);

  // Reserve format info zones before data placement
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      isFunction[8 * dim + i] = 1;
      isFunction[i * dim + 8] = 1;
    }
  }
  for (let i = dim - 8; i < dim; i++) {
    isFunction[8 * dim + i] = 1;
  }
  for (let i = dim - 7; i < dim; i++) {
    isFunction[i * dim + 8] = 1;
  }

  // Encode data + RS ECC + remainder bits
  const dataCodewords = encodeDataCodewords(bytes, spec);
  const bitStream = buildInterleavedBitStream(dataCodewords, spec);

  // Zigzag data placement
  let bitIdx = 0;
  let upward = true;
  for (let right = dim - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // Skip vertical timing column
    for (let step = 0; step < dim; step++) {
      const r = upward ? dim - 1 - step : step;
      for (let offset = 0; offset < 2; offset++) {
        const c = right - offset;
        if (!isFunction[r * dim + c]) {
          baseModules[r * dim + c] =
            bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
        }
      }
    }
    upward = !upward;
  }

  // Evaluate all 8 masks and select the lowest-penalty pattern
  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  let bestModules = baseModules;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = new Uint8Array(baseModules);
    for (let r = 0; r < dim; r++) {
      for (let c = 0; c < dim; c++) {
        if (!isFunction[r * dim + c] && maskCondition(mask, r, c)) {
          candidate[r * dim + c] ^= 1;
        }
      }
    }
    drawFormatInfo(candidate, dim, mask);
    const penalty = evaluatePenalty(candidate, dim);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
      bestModules = candidate;
    }
  }

  // Ensure chosen format info is finalized (already written in bestModules)
  void bestMask;
  return { modules: bestModules, dimension: dim };
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Generates a crisp, self-contained inline QR Code SVG (ECC Level L, Byte mode, Versions 1–6).
 */
export function generateQrSvg(data: string, options?: QrSvgOptions): string {
  if (typeof data !== "string" || data.length === 0) {
    throw new Error("QR code data must be a non-empty string.");
  }

  const size =
    typeof options?.size === "number" &&
    Number.isFinite(options.size) &&
    options.size > 0
      ? Math.round(options.size)
      : 160;
  const margin =
    typeof options?.margin === "number" &&
    Number.isFinite(options.margin) &&
    options.margin >= 0
      ? Math.round(options.margin)
      : 4;
  const color = options?.color?.trim() || "#111827";
  const background = options?.background?.trim() || "#ffffff";

  const { modules, dimension } = buildQrMatrix(data);
  const totalViewSize = dimension + margin * 2;

  // Merge horizontal runs of dark modules per row for compact, seam-free vector geometry
  const pathParts: string[] = [];
  for (let r = 0; r < dimension; r++) {
    let c = 0;
    while (c < dimension) {
      if (modules[r * dimension + c] === 1) {
        const startC = c;
        while (c < dimension && modules[r * dimension + c] === 1) {
          c++;
        }
        const runLen = c - startC;
        pathParts.push(`M${startC + margin} ${r + margin}h${runLen}v1h-${runLen}z`);
      } else {
        c++;
      }
    }
  }

  const safeSize = escapeXmlAttr(String(size));
  const safeViewSize = escapeXmlAttr(String(totalViewSize));
  const safeColor = escapeXmlAttr(color);
  const safeBackground = escapeXmlAttr(background);
  const safePath = escapeXmlAttr(pathParts.join(""));

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${safeViewSize} ${safeViewSize}" width="${safeSize}" height="${safeSize}" role="img" aria-label="QR Code" shape-rendering="crispEdges"><rect width="${safeViewSize}" height="${safeViewSize}" fill="${safeBackground}"/><path d="${safePath}" fill="${safeColor}"/></svg>`;
}
