import test from "node:test";
import assert from "node:assert/strict";
import { validateAssets } from "../scripts/validate-assets.mjs";

test("all GLB assets in public/models and dist/models are valid, decoder-compatible, and in sync", () => {
  const result = validateAssets({ checkDist: true });
  assert.equal(result.ok, true, `Asset validation errors:\n${result.errors.join("\n")}`);
  assert.ok(result.glbCount >= 10);
  assert.ok(result.manifestUrlCount >= 10);
});
