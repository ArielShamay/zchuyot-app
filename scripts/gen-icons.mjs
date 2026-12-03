// Generates the logo and PWA icons from the brand artwork (uses sharp, which ships with Next.js).
// Source: public/brand/pastrama-original.jpg (portrait illustration). Run: npm run icons
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const SRC = "public/brand/pastrama-original.jpg";
mkdirSync("public/icons", { recursive: true });
mkdirSync("public/brand", { recursive: true });

// Square crop around the face and the sandwich (the artwork is 1080x1446).
const CROP = { left: 60, top: 120, width: 1020, height: 1020 };
const square = () => sharp(SRC).extract(CROP);

/** The crop on a white square; `pad` is the share of the canvas left empty around it (maskable / apple icons). */
async function icon(file, size, pad) {
  const inner = Math.round(size * (1 - pad));
  const art = await square().resize(inner, inner).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: "#ffffff" } })
    .composite([{ input: art, gravity: "center" }])
    .png()
    .toFile(file);
  console.log("wrote", file);
}

await icon("public/brand/logo-square.png", 256, 0);
await icon("public/icons/icon-192.png", 192, 0);
await icon("public/icons/icon-512.png", 512, 0);
await icon("public/icons/icon-maskable-512.png", 512, 0.2);
await icon("public/icons/apple-touch-icon.png", 180, 0.06);
await icon("public/icons/favicon-48.png", 48, 0);
