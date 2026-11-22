// Generates simple PWA icons into public/icons (uses sharp, which ships with Next.js).
import sharp from "sharp";
import { mkdirSync } from "node:fs";

mkdirSync("public/icons", { recursive: true });

// Teal rounded square with a white shield + check. `pad` shrinks the glyph for maskable icons.
const svg = (pad) => `
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#2a7a96"/>
  <g transform="translate(256 256) scale(${1 - pad}) translate(-256 -256)">
    <path d="M256 96 L384 144 V252 C384 328 328 384 256 416 C184 384 128 328 128 252 V144 Z" fill="#ffffff"/>
    <path d="M200 256 L244 300 L318 214" fill="none" stroke="#2a7a96" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
</svg>`;

const jobs = [
  ["icon-192.png", 192, 0.0],
  ["icon-512.png", 512, 0.0],
  ["icon-maskable-512.png", 512, 0.22],
  ["apple-touch-icon.png", 180, 0.08],
];
for (const [name, size, pad] of jobs) {
  await sharp(Buffer.from(svg(pad))).resize(size, size).png().toFile(`public/icons/${name}`);
  console.log("wrote", name);
}
