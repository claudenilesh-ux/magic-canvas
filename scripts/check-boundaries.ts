// Monorepo boundaries: what each lib may import. core and react are shared with a future React Native app,
// so they must never reach the DOM UI, the server (it holds the LLM key) or a web/Node-only package.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";

const allowed: Record<string, RegExp> = {
  core: /^\.\//,                                       // platform-free: only its own files
  react: /^(react$|@tutor\/core\/)/,                    // shared hooks: React + core, no react-dom / react-native
  server: /^(\.\/|@tutor\/core\/|node:)/,              // never the UI
  "ui-web": /^(\.\/|react|@tutor\/(core|react)\/|mediabunny|pdfjs-dist)/, // never the server
  // the Expo app (and a future libs/ui-native): React Native, Expo and Skia, plus the shared core and hooks; never the
  // DOM UI or the server
  "../apps/mobile": /^(\.\/|react$|react-native($|-)|@react-native-async-storage\/|@shopify\/react-native-skia$|expo($|-|\/)|@tutor\/(core|react)\/)/,
  "ui-native": /^(\.\/|react$|react-native($|-)|@shopify\/react-native-skia$|expo($|-|\/)|@tutor\/(core|react)\/)/,
};
const bad: string[] = [];
for (const [lib, ok] of Object.entries(allowed)) {
  const dir = `libs/${lib}/src`;
  if (!existsSync(dir)) continue; // ui-native: not written yet
  for (const f of readdirSync(dir).filter((f) => /\.tsx?$/.test(f))) {
    for (const m of readFileSync(`${dir}/${f}`, "utf8").matchAll(/^\s*(?:import|export)\b[^"\n]*\bfrom\s*"([^"]+)"|\bimport\(\s*"([^"]+)"\)/gm))
      if (!ok.test(m[1] ?? m[2])) bad.push(`${dir}/${f} imports "${m[1] ?? m[2]}"`);
  }
}
assert.deepEqual(bad, [], "lib boundary broken:\n" + bad.join("\n"));
console.log("boundary checks passed");
