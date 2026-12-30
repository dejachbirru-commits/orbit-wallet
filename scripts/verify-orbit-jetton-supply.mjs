import { readFile } from "node:fs/promises";

const config = JSON.parse(await readFile(new URL("../docs/orbit-ton-jetton/launch.json", import.meta.url), "utf8"));
const decimals = BigInt(config.decimals);
const wholeSupply = BigInt(config.wholeTokenSupply);
const atomicSupply = wholeSupply * (10n ** decimals);

if (config.symbol !== "ORB") throw new Error("Unexpected token symbol");
if (config.standard !== "TEP-74") throw new Error("Unexpected token standard");
if (atomicSupply.toString() !== config.atomicSupply) throw new Error("Atomic supply mismatch");
if (wholeSupply !== 6000000000000n) throw new Error("Whole-token supply must remain exactly 6 trillion ORB");

console.log("ORBIT Jetton supply configuration: PASS");
console.log("Whole ORB:", wholeSupply.toString());
console.log("Decimals:", decimals.toString());
console.log("Atomic units:", atomicSupply.toString());
console.log("Arithmetic verification is not deployment or reserve verification.");
