// Regression tests for repairItineraryImages() in lib/booking-store.ts.
//
// The function is not exported (it is an internal store helper), so this
// harness extracts its exact current source, transpiles it with the
// project's TypeScript, and exercises that actual code — no copy of the
// logic lives here. Run with: node scripts/repair-itinerary-images.test.mjs

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const src = readFileSync(new URL("../lib/booking-store.ts", import.meta.url), "utf8");
const start = src.indexOf("function repairItineraryImages(");
const end = src.indexOf("\nexport async function listTravelPackages(", start);
if (start < 0 || end < 0) {
  throw new Error("repairItineraryImages() not found in lib/booking-store.ts");
}
const js = ts.transpileModule(src.slice(start, end), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const repair = eval(`${js};repairItineraryImages;`);

let passed = 0;
function check(label, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS ${label}`);
  } catch (err) {
    console.log(`FAIL ${label}: ${err && err.message ? err.message : err}`);
    process.exitCode = 1;
  }
}

const day = (title, image, extra = {}) => ({ day: 1, title, image, ...extra });
const place = (name, image) => ({ name, description: "", image });
const images = (itinerary) => itinerary.map((d) => d.image ?? "");
const placeImages = (itinerary) => itinerary.flatMap((d) => (d.places || []).map((p) => p.image ?? ""));

// --- Owner-edited unique images are never overwritten -----------------------

check("owner day image preserved even when title matches seed", () => {
  const out = repair([day("T", "/owner.jpg")], [day("T", "/seed.jpg")], ["/seed.jpg"], "/cover.jpg");
  assert.equal(out[0].image, "/owner.jpg");
});

check("owner place image preserved even when name matches seed place", () => {
  const out = repair(
    [{ ...day("A", "/d1.jpg"), places: [place("P1", "/owner-p.jpg")] }],
    [{ ...day("A", "/sd1.jpg"), places: [place("P1", "/seed-p1.jpg")] }],
    ["/seed-p1.jpg"],
    "/cover.jpg"
  );
  assert.equal(out[0].places[0].image, "/owner-p.jpg");
});

// --- Missing images are repaired from the seed ------------------------------

check("missing day image repaired from its seed day", () => {
  const out = repair([day("T", "")], [day("T", "/seed.jpg")], [], "/cover.jpg");
  assert.equal(out[0].image, "/seed.jpg");
});

check("missing place image repaired from its seed place", () => {
  const out = repair(
    [{ ...day("A", "/d1.jpg"), places: [place("P1", "")] }],
    [{ ...day("A", "/sd1.jpg"), places: [place("P1", "/seed-p1.jpg")] }],
    [],
    "/cover.jpg"
  );
  assert.equal(out[0].places[0].image, "/seed-p1.jpg");
});

// --- Scenario 1: earlier missing day vs later day also missing -------------

check("earlier missing day does not take later missing day's seed image (distinct seeds)", () => {
  const out = repair(
    [day("A", ""), day("B", "")],
    [day("A", "/seed1.jpg"), day("B", "/seed2.jpg")],
    ["/seed2.jpg", "/seed1.jpg", "/gal.jpg"],
    "/cover.jpg"
  );
  assert.equal(out[0].image, "/seed1.jpg");
  assert.equal(out[1].image, "/seed2.jpg");
  assert.equal(new Set(images(out)).size, 2);
});

check("earlier missing day does not take later missing day's seed image (shared seed value)", () => {
  // Adversarial seed data: day 1's seed image is the same file as day 2's.
  // Day 1 must fall back to the gallery instead of consuming day 2's image.
  const out = repair(
    [day("A", ""), day("B", "")],
    [day("A", "/seed2.jpg"), day("B", "/seed2.jpg")],
    ["/seed2.jpg", "/gal.jpg"],
    "/cover.jpg"
  );
  assert.equal(out[0].image, "/gal.jpg");
  assert.equal(out[1].image, "/seed2.jpg");
  assert.equal(new Set(images(out)).size, 2);
});

// --- Scenario 2: earlier missing place vs later day with no stored places --

check("earlier missing place does not take seed image of later day whose places are unstored", () => {
  const out = repair(
    [
      { ...day("A", "/d1.jpg"), places: [place("P1", "")] },
      { ...day("B", "/d2.jpg") }, // no stored places: seed places will be copied
    ],
    [
      { ...day("A", "/sd1.jpg"), places: [place("P1", "/seed-p2.jpg")] },
      { ...day("B", "/sd2.jpg"), places: [place("P9", "/seed-p2.jpg")] },
    ],
    ["/seed-p2.jpg", "/galp.jpg"],
    "/cover.jpg"
  );
  assert.equal(out[0].places[0].image, "/galp.jpg");
  assert.equal(out[1].places[0].image, "/seed-p2.jpg");
});

check("earlier missing place does not take later same-day place's seed image", () => {
  const out = repair(
    [{ ...day("A", "/d1.jpg"), places: [place("P1", ""), place("P2", "")] }],
    [{ ...day("A", "/sd1.jpg"), places: [place("P1", "/seed-p2.jpg"), place("P2", "/seed-p2.jpg")] }],
    ["/seed-p2.jpg", "/galp.jpg"],
    "/cover.jpg"
  );
  assert.equal(out[0].places[0].image, "/galp.jpg");
  assert.equal(out[0].places[1].image, "/seed-p2.jpg");
});

// --- Scenario 3: preserve later stored AND later seed images ---------------

check("later stored owner image and later seed image preserved", () => {
  const out = repair(
    [day("A", "/a.jpg"), day("B", "/owner.jpg"), day("C", "")],
    [day("A", "/seed3.jpg"), day("B", "/sb.jpg"), day("C", "/seed3.jpg")],
    ["/seed3.jpg", "/owner.jpg", "/gal.jpg"],
    "/cover.jpg"
  );
  assert.equal(out[1].image, "/owner.jpg");
  assert.equal(out[2].image, "/seed3.jpg");
  assert.equal(new Set(images(out)).size, 3);
});

check("duplicate day repair does not steal later stored or later seed image", () => {
  const out = repair(
    [day("A", "/a.jpg"), day("B", "/a.jpg"), day("C", "/owner.jpg"), day("D", "")],
    [day("A", "/sa.jpg"), day("B", "/seed4.jpg"), day("C", "/sc.jpg"), day("D", "/seed4.jpg")],
    ["/seed4.jpg", "/owner.jpg", "/gal.jpg"],
    "/cover.jpg"
  );
  assert.equal(out[1].image, "/gal.jpg"); // not /seed4.jpg (reserved for day D), not /owner.jpg (day C)
  assert.equal(out[2].image, "/owner.jpg");
  assert.equal(out[3].image, "/seed4.jpg");
  assert.equal(new Set(images(out)).size, 4);
});

check("duplicate place repair does not steal later stored or later seed place image", () => {
  const out = repair(
    [
      { ...day("A", "/d1.jpg"), places: [place("P1", "/x.jpg"), place("P2", "/x.jpg")] },
      { ...day("B", "/d2.jpg"), places: [place("P3", "/owner-p3.jpg")] },
      { ...day("C", "/d3.jpg"), places: [place("P4", "")] },
    ],
    [
      { ...day("A", "/sd1.jpg"), places: [place("P1", "/sp1.jpg"), place("P2", "/seed-p4.jpg")] },
      { ...day("B", "/sd2.jpg"), places: [place("P3", "/sp3.jpg")] },
      { ...day("C", "/sd3.jpg"), places: [place("P4", "/seed-p4.jpg")] },
    ],
    ["/seed-p4.jpg", "/owner-p3.jpg", "/galp.jpg"],
    "/cover.jpg"
  );
  assert.equal(out[0].places[1].image, "/galp.jpg");
  assert.equal(out[1].places[0].image, "/owner-p3.jpg");
  assert.equal(out[2].places[0].image, "/seed-p4.jpg");
  const all = placeImages(out);
  assert.equal(new Set(all).size, all.length);
});

// --- Scenario 4: no unique candidate -> preserve original, assign nothing --

check("no unique candidate (day): original duplicate value preserved, nothing assigned", () => {
  const out = repair(
    [day("A", "/cover.jpg"), day("B", "/cover.jpg")],
    [day("A", "/sa.jpg"), day("B", "/cover.jpg")],
    ["/cover.jpg"],
    "/cover.jpg"
  );
  // Limitation: with no spare image anywhere, the pre-existing duplicate
  // remains (display layer dedupes in BookNowJourney); repair must not
  // invent or silently assign another day's image.
  assert.equal(out[0].image, "/cover.jpg");
  assert.equal(out[1].image, "/cover.jpg");
});

check("no unique candidate (missing day): stays empty instead of taking used cover", () => {
  const out = repair(
    [day("A", "/cover.jpg"), day("B", "")],
    [day("A", "/sa.jpg"), day("B", "")],
    [],
    "/cover.jpg"
  );
  assert.equal(out[0].image, "/cover.jpg");
  assert.equal(out[1].image, "");
});

check("no unique candidate (place): original duplicate value preserved", () => {
  const out = repair(
    [{ ...day("A", "/d1.jpg"), places: [place("P1", "/x.jpg"), place("P2", "/x.jpg")] }],
    [{ ...day("A", "/sd1.jpg"), places: [place("P1", "/sp1.jpg"), place("P2", "/x.jpg")] }],
    ["/x.jpg"],
    "/cover.jpg"
  );
  assert.equal(out[0].places[0].image, "/x.jpg");
  assert.equal(out[0].places[1].image, "/x.jpg");
});

check("packageImage fallback cannot create a duplicate", () => {
  const out = repair(
    [day("A", "/cover.jpg"), day("B", "/cover.jpg")],
    [day("A", "/sa.jpg"), day("B", "/cover.jpg")],
    ["/g1.jpg"],
    "/cover.jpg"
  );
  assert.equal(out[1].image, "/g1.jpg");
});

console.log(`\n${passed} passed${process.exitCode ? " (with failures above)" : ""}`);
