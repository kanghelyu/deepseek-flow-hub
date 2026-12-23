// Tooling tests for the counted download pipeline (release assets + stats.json).
// The pure planning/aggregation logic is imported by scripts/test.mjs; this file
// can also be run on its own: `node scripts/test-release-stats.mjs`.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  RELEASE_TAG,
  buildStats,
  parseReleaseAssetName,
  planReleaseAssets,
  releaseAssetName,
  statsText
} from "./lib/release-stats.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, "release-assets.mjs");
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

export default function registerReleaseStatsTests(test) {
  test("release asset plan derives <id>_<version>.json names and verifies bundle bytes", () => {
    const good = Buffer.from(JSON.stringify({ id: "research-brief", version: "1.1.0" }), "utf8");
    const other = Buffer.from(JSON.stringify({ id: "data-cleanup", version: "2.0.0" }), "utf8");
    assert.equal(releaseAssetName("research-brief", "1.1.0"), "research-brief_1.1.0.json");
    assert.equal(releaseAssetName("research-brief", "1.1"), null);
    assert.equal(releaseAssetName("Bad ID", "1.1.0"), null);

    const index = {
      schema: 1,
      workflows: [
        {
          id: "research-brief",
          versions: [
            { version: "1.0.0", path: "workflows/research-brief/1.0.0.json", checksum: "0".repeat(64), size: good.length },
            { version: "1.1.0", path: "workflows/research-brief/1.1.0.json", checksum: sha256(good), size: good.length }
          ]
        },
        {
          id: "data-cleanup",
          versions: [
            { version: "2.0.0", path: "workflows/data-cleanup/2.0.0.json", checksum: sha256(other), size: other.length },
            { version: "2.1.0", path: "workflows/data-cleanup/2.1.0.json", checksum: sha256(other), size: other.length + 1 }
          ]
        },
        {
          id: "unsafe-flow",
          versions: [{ version: "1.0.0", path: "workflows/../escape.json", checksum: sha256(other), size: other.length }]
        }
      ]
    };
    const plan = planReleaseAssets(index, new Map([
      ["workflows/research-brief/1.1.0.json", good],
      ["workflows/data-cleanup/2.0.0.json", other],
      ["workflows/data-cleanup/2.1.0.json", other]
    ]));
    assert.deepEqual(plan.assets.map((asset) => asset.name), ["research-brief_1.1.0.json", "data-cleanup_2.0.0.json"]);
    assert.equal(plan.assets[0].bytes, good);
    assert.equal(plan.assets[0].id, "research-brief");
    assert.equal(plan.assets[0].version, "1.1.0");
    assert.equal(plan.assets[0].checksum, sha256(good));
    assert.equal(plan.issues.length, 3);
    assert.match(plan.issues[0], /research-brief_1\.0\.0\.json: missing bundle workflows\/research-brief\/1\.0\.0\.json/);
    assert.match(plan.issues[1], /data-cleanup_2\.1\.0\.json: bundle size \d+ does not match index size \d+/);
    assert.match(plan.issues[2], /unsafe-flow_1\.0\.0\.json: unsafe bundle path/);

    // Checksum mismatch is caught even when the size happens to match.
    const tampered = planReleaseAssets(
      { workflows: [{ id: "research-brief", versions: [{ version: "1.1.0", path: "workflows/research-brief/1.1.0.json", checksum: "f".repeat(64), size: good.length }] }] },
      new Map([["workflows/research-brief/1.1.0.json", good]])
    );
    assert.equal(tampered.assets.length, 0);
    assert.match(tampered.issues[0], /bundle SHA-256 does not match index checksum/);
  });

  test("release asset names round-trip and reject probes or malformed names", () => {
    assert.deepEqual(parseReleaseAssetName("research-brief_1.2.3.json"), { id: "research-brief", version: "1.2.3" });
    assert.deepEqual(parseReleaseAssetName("dsf-3_1.0.0.json"), { id: "dsf-3", version: "1.0.0" });
    assert.equal(parseReleaseAssetName("hub-probe.txt"), null);
    assert.equal(parseReleaseAssetName("research-brief_1.2.3.txt"), null);
    assert.equal(parseReleaseAssetName("research-brief.json"), null);
    assert.equal(parseReleaseAssetName("Bad ID_1.2.3.json"), null);
    assert.equal(parseReleaseAssetName("research-brief_1.2.json"), null);
    assert.equal(parseReleaseAssetName("a_b_1.2.3.json"), null);
    assert.equal(parseReleaseAssetName(null), null);
  });

  test("stats fold release counters per version, ignore untracked assets and report missing ones", () => {
    const index = {
      schema: 1,
      workflows: [
        { id: "research-brief", versions: [{ version: "1.1.0" }, { version: "1.0.0" }] },
        { id: "data-cleanup", versions: [{ version: "2.0.0" }] },
        { id: "unmeasured-flow", versions: [{ version: "1.0.0" }] }
      ]
    };
    const assets = [
      { name: "research-brief_1.0.0.json", downloadCount: 1200 },
      { name: "research-brief_1.1.0.json", downloadCount: 50 },
      { name: "hub-probe.txt", downloadCount: 999 },
      { name: "data-cleanup_2.0.0.json", download_count: 0 },
      { name: "old-flow_0.9.0.json", downloadCount: 1000 }
    ];
    const stats = buildStats(index, assets, {
      generatedAt: "2026-12-23T08:00:00.000Z",
      repository: "kanghelyu/deepseek-flow-hub",
      tag: RELEASE_TAG
    });
    assert.equal(stats.schema, 1);
    assert.equal(stats.generatedAt, "2026-12-23T08:00:00.000Z");
    assert.equal(stats.source, "github-release-assets");
    assert.equal(stats.repository, "kanghelyu/deepseek-flow-hub");
    assert.equal(stats.assetTag, RELEASE_TAG);
    assert.deepEqual(stats.workflows["research-brief"], { downloads: 1250, versions: { "1.0.0": 1200, "1.1.0": 50 } });
    assert.deepEqual(Object.keys(stats.workflows["research-brief"].versions), ["1.0.0", "1.1.0"], "versions are ordered by semver");
    assert.deepEqual(stats.workflows["data-cleanup"], { downloads: 0, versions: { "2.0.0": 0 } }, "a measured zero is kept");
    assert.equal(stats.workflows["unmeasured-flow"], undefined, "a missing asset is unknown, not zero");
    assert.deepEqual(stats.missingAssets, ["unmeasured-flow_1.0.0.json"]);
    assert.deepEqual(stats.totals, { workflows: 2, assets: 3, downloads: 1250, missingAssets: 1 });

    const text = statsText(stats);
    assert.ok(text.endsWith("\n"));
    assert.deepEqual(JSON.parse(text), stats);
    assert.equal(statsText(stats), text, "stats text is deterministic");
    assert.equal(statsText(buildStats(index, assets, { generatedAt: "2026-12-23T08:00:00.000Z", repository: "kanghelyu/deepseek-flow-hub" })), text);

    assert.throws(() => buildStats(index, [{ name: "research-brief_1.0.0.json", downloadCount: -1 }]), /invalid download count/);
    assert.throws(() => buildStats(index, [{ name: "research-brief_1.0.0.json", downloadCount: 1.5 }]), /invalid download count/);
    assert.throws(() => buildStats(index, "not-an-array"), /must be an array/);
  });

  test("release-assets CLI documents flags and rejects unknown arguments", () => {
    const help = spawnSync(process.execPath, [CLI, "--help"], { encoding: "utf8" });
    assert.equal(help.status, 0);
    assert.match(help.stdout, /--sync/);
    assert.match(help.stdout, /--stats <path>/);
    assert.match(help.stdout, /--dry-run/);
    const bad = spawnSync(process.execPath, [CLI, "--bogus"], { encoding: "utf8" });
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /Unknown argument: --bogus/);
    const missingValue = spawnSync(process.execPath, [CLI, "--stats"], { encoding: "utf8" });
    assert.equal(missingValue.status, 2);
    assert.match(missingValue.stderr, /--stats requires a value/);
  });
}

// Standalone mode: `node scripts/test-release-stats.mjs`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const tests = [];
  registerReleaseStatsTests((name, fn) => tests.push({ name, fn }));
  let failed = 0;
  for (const [index, entry] of tests.entries()) {
    try {
      await entry.fn();
      console.log(`ok ${String(index + 1).padStart(2, "0")} - ${entry.name}`);
    } catch (error) {
      failed += 1;
      console.error(`not ok ${String(index + 1).padStart(2, "0")} - ${entry.name}`);
      console.error(error?.stack ?? String(error));
    }
  }
  if (failed > 0) {
    console.error(`\nFAIL: ${failed} of ${tests.length} release-stats tests failed`);
    process.exitCode = 1;
  } else {
    console.log(`\nPASS: ${tests.length} release-stats tests passed`);
  }
}
