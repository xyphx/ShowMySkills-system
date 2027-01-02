import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("about contributors CSV references valid local photos for every configured image", async () => {
  const csvPath = path.join(rootDir, "web/data/contributors.csv");
  const raw = await readFile(csvPath, "utf8");
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  assert.ok(lines.length > 1, "contributors.csv should contain contributor rows");

  const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const nameIdx = headers.indexOf("full_name");
  const usernameIdx = headers.indexOf("showmyskills_username");
  const imageIdx = headers.indexOf("image_url");

  assert.notEqual(nameIdx, -1);
  assert.notEqual(usernameIdx, -1);
  assert.notEqual(imageIdx, -1);

  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split(",").map((c) => c.trim());
    const name = cols[nameIdx] || "";
    const username = cols[usernameIdx] || "";
    const imageUrl = cols[imageIdx] || "";

    assert.ok(name.length > 0, `Row ${i + 1} must have full_name`);
    assert.ok(username.length > 0, `Row ${i + 1} (${name}) must have showmyskills_username`);

    if (imageUrl) {
      assert.ok(
        imageUrl.startsWith("/contributors/"),
        `${name} image_url (${imageUrl}) should use a local /contributors/ asset`
      );
      const assetPath = path.join(rootDir, "web/public", imageUrl.replace(/^\/+/, ""));
      assert.equal(existsSync(assetPath), true, `Missing contributor image file: ${assetPath}`);
    }
  }
});

test("contributors README active filenames exist in web/public/contributors", async () => {
  const readmePath = path.join(rootDir, "web/public/contributors/README.md");
  const readme = await readFile(readmePath, "utf8");
  const rows = readme.split(/\r?\n/).filter((line) => line.startsWith("|") && line.includes("| Active |"));

  assert.ok(rows.length >= 8, "README should list active contributor photos");

  for (const row of rows) {
    const match = row.match(/`([^`]+)`/);
    assert.ok(match, `Active contributor row should include filename in backticks: ${row}`);
    const assetPath = path.join(rootDir, "web/public/contributors", match[1]);
    assert.equal(existsSync(assetPath), true, `README lists active photo not found on disk: ${assetPath}`);
  }
});

test("About page styles footer XyphX purple, guards mobile single-section swipe, and hides top header on final section", async () => {
  const aboutClient = await readFile(
    path.join(rootDir, "web/src/app/about/AboutClient.jsx"),
    "utf8"
  );

  assert.match(aboutClient, /A product of\s*\{" "\}[\s\S]*text-\[#9810FA\][\s\S]*>[\s\S]*XyphX/);
  assert.match(aboutClient, /addEventListener\("touchstart",\s*onTouchStart/);
  assert.match(aboutClient, /addEventListener\("touchmove",\s*onTouchMove,\s*\{\s*passive:\s*false\s*\}/);
  assert.match(aboutClient, /id="about-final-section"/);
  assert.match(aboutClient, /isFinalSectionReached[\s\S]*opacity-0 -translate-y-4 pointer-events-none/);
});
