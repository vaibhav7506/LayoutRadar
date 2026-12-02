import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const root = resolve(import.meta.dirname, '..');
const iconDirectory = resolve(root, 'apps/extension/public/icons');
const storeDirectory = resolve(root, 'store-assets');
await mkdir(iconDirectory, { recursive: true });
await mkdir(storeDirectory, { recursive: true });

for (const size of [16, 32, 48, 128]) {
  await writeFile(resolve(iconDirectory, `icon-${size}.png`), renderIcon(size));
}
await writeFile(resolve(storeDirectory, 'small-promo-440x280.png'), renderPromo(440, 280));
await writeFile(resolve(storeDirectory, 'marquee-1400x560.png'), renderPromo(1400, 560));

function renderIcon(size) {
  const pixels = canvas(size, size, [0, 0, 0, 0]);
  const scale = size / 128;
  roundedRect(
    pixels,
    size,
    16 * scale,
    16 * scale,
    96 * scale,
    96 * scale,
    17 * scale,
    [27, 28, 27, 255],
  );
  circleStroke(
    pixels,
    size,
    69 * scale,
    67 * scale,
    29 * scale,
    Math.max(1, 5 * scale),
    [224, 112, 68, 255],
  );
  line(
    pixels,
    size,
    42 * scale,
    91 * scale,
    91 * scale,
    43 * scale,
    Math.max(1, 5 * scale),
    [224, 112, 68, 255],
  );
  filledCircle(
    pixels,
    size,
    67 * scale,
    66 * scale,
    Math.max(1.4, 7 * scale),
    [245, 226, 218, 255],
  );
  return png(size, size, pixels);
}

function renderPromo(width, height) {
  const pixels = canvas(width, height, [23, 24, 22, 255]);
  const unit = height / 280;
  for (let radius = 42 * unit; radius < height * 1.15; radius += 44 * unit) {
    circleStroke(pixels, width, width * 0.68, height * 0.52, radius, 3 * unit, [79, 55, 44, 255]);
  }
  line(
    pixels,
    width,
    width * 0.43,
    height * 0.9,
    width * 0.84,
    height * 0.13,
    8 * unit,
    [224, 112, 68, 255],
  );
  filledCircle(pixels, width, width * 0.67, height * 0.51, 15 * unit, [245, 226, 218, 255]);
  roundedRect(
    pixels,
    width,
    width * 0.09,
    height * 0.21,
    height * 0.34,
    height * 0.34,
    18 * unit,
    [245, 226, 218, 255],
  );
  circleStroke(
    pixels,
    width,
    width * 0.09 + height * 0.2,
    height * 0.38,
    height * 0.11,
    7 * unit,
    [224, 112, 68, 255],
  );
  line(
    pixels,
    width,
    width * 0.09 + height * 0.12,
    height * 0.48,
    width * 0.09 + height * 0.29,
    height * 0.29,
    7 * unit,
    [224, 112, 68, 255],
  );
  return png(width, height, pixels);
}

function canvas(width, height, color) {
  const pixels = new Uint8Array(width * height * 4);
  for (let index = 0; index < pixels.length; index += 4) pixels.set(color, index);
  return pixels;
}
function blend(pixels, width, x, y, color) {
  const px = Math.round(x);
  const py = Math.round(y);
  if (px < 0 || py < 0 || px >= width || py >= pixels.length / 4 / width) return;
  const index = (py * width + px) * 4;
  pixels.set(color, index);
}
function filledCircle(pixels, width, centerX, centerY, radius, color) {
  for (let y = centerY - radius; y <= centerY + radius; y += 0.6) {
    for (let x = centerX - radius; x <= centerX + radius; x += 0.6) {
      if ((x - centerX) ** 2 + (y - centerY) ** 2 <= radius ** 2) blend(pixels, width, x, y, color);
    }
  }
}
function circleStroke(pixels, width, centerX, centerY, radius, thickness, color) {
  const outer = radius + thickness / 2;
  const inner = radius - thickness / 2;
  for (let y = centerY - outer; y <= centerY + outer; y += 0.5) {
    for (let x = centerX - outer; x <= centerX + outer; x += 0.5) {
      const distance = (x - centerX) ** 2 + (y - centerY) ** 2;
      if (distance <= outer ** 2 && distance >= inner ** 2) blend(pixels, width, x, y, color);
    }
  }
}
function line(pixels, width, x1, y1, x2, y2, thickness, color) {
  const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) * 2);
  for (let index = 0; index <= steps; index += 1) {
    const progress = index / steps;
    filledCircle(
      pixels,
      width,
      x1 + (x2 - x1) * progress,
      y1 + (y2 - y1) * progress,
      thickness / 2,
      color,
    );
  }
}
function roundedRect(pixels, width, x, y, boxWidth, boxHeight, radius, color) {
  for (let py = y; py < y + boxHeight; py += 1) {
    for (let px = x; px < x + boxWidth; px += 1) {
      const dx = Math.max(x + radius - px, 0, px - (x + boxWidth - radius));
      const dy = Math.max(y + radius - py, 0, py - (y + boxHeight - radius));
      if (dx ** 2 + dy ** 2 <= radius ** 2) blend(pixels, width, px, py, color);
    }
  }
}
function png(width, height, pixels) {
  const scanlines = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const offset = y * (width * 4 + 1);
    scanlines[offset] = 0;
    Buffer.from(pixels.buffer, y * width * 4, width * 4).copy(scanlines, offset + 1);
  }
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    signature,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(scanlines, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
function chunk(type, data) {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])) >>> 0);
  return Buffer.concat([length, name, data, checksum]);
}
function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}
