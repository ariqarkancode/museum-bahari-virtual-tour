// Generates print-ready QR codes for the 30 canonical final collections —
// the physical objects that will actually get a QR sticker in the museum.
//
// Deliberately derives that list from the real data (`collections` from
// `src/data/mock-tour.ts`, filtered to `primarySceneId !== undefined`)
// instead of maintaining a second, hand-typed id list here: `primarySceneId`
// IS the curated "this collection is part of the 31-final QR set" marker
// (see `Collection.primarySceneId`'s own doc comment in
// `types/virtual-tour.ts`) — a second list would just be a second place for
// that decision to drift out of sync.
//
// Run with: npx tsx scripts/generate-qr.ts

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import { collections } from "../src/data/mock-tour";

const rootDir = dirname(dirname(fileURLToPath(import.meta.url)));
const outDir = join(rootDir, "qr-output");

const BASE_URL = "https://museum-bahari-virtual-tour.vercel.app";
// COL-01 dropped out of the canonical set (audit pass, client-confirmed):
// its S01 placement was on a wall/electrical panel, not a physical
// collection object, and no replacement object was found — primarySceneId
// removed from its record rather than left pointing at nothing. 31 -> 30.
const EXPECTED_COUNT = 30;

// Print-safe QR settings: level H (30% error correction — tolerates print
// smudging/dust/minor damage, the standard recommendation for anything
// printed and stuck to a physical surface), a real quiet zone (4 modules,
// the zxing-recommended minimum — not 0/1, which real scanners can fail to
// lock onto), high-contrast pure black-on-white (no embedded logo/tint),
// and a large enough raster for the PNG to print cleanly at several
// centimeters without visible pixelation.
const QR_OPTIONS = {
  errorCorrectionLevel: "H" as const,
  margin: 4,
  color: { dark: "#000000", light: "#FFFFFF" },
};
const PNG_WIDTH_PX = 1024;

// Wrapped in an async main() (rather than top-level await) so this file
// runs the same way whether the project's module format is ESM or CJS —
// package.json here has no `"type": "module"`, so tsx transpiles this to
// CJS, which doesn't support top-level await.
async function main() {
  const canonical = collections
    .filter((c): c is typeof c & { primarySceneId: string } => c.primarySceneId !== undefined)
    .map((c) => ({
      collectionId: c.id,
      title: c.title,
      primarySceneId: c.primarySceneId,
      url: `${BASE_URL}/c/${c.id}`,
    }));

  console.log(`[generate-qr] canonical final collections detected: ${canonical.length}`);

  if (canonical.length !== EXPECTED_COUNT) {
    console.error(
      `[generate-qr] MISMATCH: expected exactly ${EXPECTED_COUNT} collections with a ` +
        `primarySceneId set, found ${canonical.length}. Not generating anything — ` +
        `fix the data (or this expectation) before re-running.`,
    );
    console.error("[generate-qr] ids found:", canonical.map((c) => c.collectionId).join(", ") || "(none)");
    process.exit(1);
  }

  mkdirSync(outDir, { recursive: true });

  for (const entry of canonical) {
    const pngPath = join(outDir, `${entry.collectionId}.png`);
    const svgPath = join(outDir, `${entry.collectionId}.svg`);

    await QRCode.toFile(pngPath, entry.url, {
      ...QR_OPTIONS,
      type: "png",
      width: PNG_WIDTH_PX,
    });
    await QRCode.toFile(svgPath, entry.url, {
      ...QR_OPTIONS,
      type: "svg",
    });
  }

  const csvHeader = "collectionId,title,primarySceneId,url";
  const csvRows = canonical.map((c) => {
    // Minimal CSV quoting: titles here are plain text with no commas/quotes
    // today, but quote-and-escape defensively anyway rather than assume
    // that stays true forever.
    const title = `"${c.title.replace(/"/g, '""')}"`;
    return [c.collectionId, title, c.primarySceneId, c.url].join(",");
  });
  writeFileSync(join(outDir, "qr-mapping.csv"), [csvHeader, ...csvRows].join("\n") + "\n", "utf8");

  console.log(`[generate-qr] wrote ${canonical.length * 2} QR files (PNG + SVG) + qr-mapping.csv to ${outDir}`);
  console.log("[generate-qr] sample urls:");
  console.log(`  first:  ${canonical[0].collectionId} -> ${canonical[0].url}`);
  console.log(
    `  middle: ${canonical[Math.floor(canonical.length / 2)].collectionId} -> ${canonical[Math.floor(canonical.length / 2)].url}`,
  );
  console.log(`  last:   ${canonical[canonical.length - 1].collectionId} -> ${canonical[canonical.length - 1].url}`);
}

main().catch((err) => {
  console.error("[generate-qr] failed:", err);
  process.exit(1);
});
