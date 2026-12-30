import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const launch = JSON.parse(readFileSync(new URL("../docs/orbit-ton-jetton/launch.json", import.meta.url)));
const metadata = JSON.parse(readFileSync(new URL("../docs/orbit-ton-jetton/metadata/orbit-jetton.json", import.meta.url)));

assert.equal(launch.name, metadata.name, "Token name mismatch");
assert.equal(launch.symbol, metadata.symbol, "Token symbol mismatch");
assert.equal(launch.decimals, Number(metadata.decimals), "Token decimals mismatch");
assert.equal(launch.standard, "TEP-74", "Unexpected token standard");
assert.equal(launch.wholeTokenSupply, "6000000000000", "Unexpected whole-token supply");
assert.equal(
  BigInt(launch.wholeTokenSupply) * (10n ** BigInt(launch.decimals)),
  BigInt(launch.atomicSupply),
  "Atomic supply does not match whole-token supply and decimals"
);
assert.equal(metadata.amount_style, "n");
assert.equal(metadata.render_type, "currency");

console.log("ORB launch configuration and TEP-64 metadata: valid");
console.log(`Whole-token supply: ${launch.wholeTokenSupply} ORB`);
console.log(`Atomic supply: ${launch.atomicSupply}`);
console.log("Admin and mint recipient remain intentionally unset until wallet control and allocation are verified.");
