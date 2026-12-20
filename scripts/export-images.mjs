// Converts studio renders (PNG) to the WebP files the site serves.
// Usage: node scripts/export-images.mjs <stills dir> <day dir>
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const [stills, day] = process.argv.slice(2);
async function convert(from, to, quality) {
  if (!from || !fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  const files = fs.readdirSync(from).filter((f) => f.endsWith(".png"));
  let bytes = 0;
  for (const f of files) bytes += (await sharp(path.join(from, f)).webp({ quality, effort: 6, smartSubsample: true }).toFile(path.join(to, f.replace(".png", ".webp")))).size;
  console.log(`${to}: ${files.length} files, ${(bytes / 1024).toFixed(0)} KB`);
}
await convert(stills, "public/images/products", 86);
await convert(day, "public/images/day", 80);
