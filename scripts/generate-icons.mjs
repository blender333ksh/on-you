import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = crcTable[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function createChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crcBuffer = Buffer.alloc(4);
  const crcVal = crc32(Buffer.concat([typeBuffer, data]));
  crcBuffer.writeUInt32BE(crcVal, 0);
  return Buffer.concat([length, typeBuffer, data, crcBuffer]);
}

function createPngBuffer(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = size / 2;
  const pinCy = size * 0.43;
  const outerR = size * 0.22;
  const innerR = size * 0.095;
  const tipY = size * 0.78;

  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;

    for (let x = 0; x < size; x += 1) {
      const idx = rowStart + 1 + x * 4;
      const dx = x - cx;
      const dy = y - pinCy;
      const dist = Math.hypot(dx, dy);

      // 기본 배경: 트리플 블루 (#368FFF) -> 하단 미세 그라데이션
      const ratio = y / size;
      let r = Math.round(54 - ratio * 18);
      let g = Math.round(143 - ratio * 18);
      let b = Math.round(255 - ratio * 8);

      const inCircle = dist <= outerR;
      const inTriangle =
        y >= pinCy &&
        y <= tipY &&
        Math.abs(dx) <= outerR * (1 - (y - pinCy) / (tipY - pinCy));

      if (inCircle || inTriangle) {
        r = 255;
        g = 255;
        b = 255;
      }

      if (dist <= innerR) {
        r = 38;
        g = 206;
        b = 194;
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 9 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  return Buffer.concat([
    signature,
    createChunk('IHDR', ihdr),
    createChunk('IDAT', compressed),
    createChunk('IEND', Buffer.alloc(0))
  ]);
}

const outDir = path.resolve('public/icons');
fs.mkdirSync(outDir, { recursive: true });

for (const size of [180, 192, 512]) {
  const filePath = path.join(outDir, `icon-${size}.png`);
  fs.writeFileSync(filePath, createPngBuffer(size));
  console.log(`✅ Generated ${filePath}`);
}
