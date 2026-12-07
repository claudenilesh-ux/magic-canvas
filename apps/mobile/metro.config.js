// Metro for an npm-workspaces monorepo: watch the repo root so libs/* (the @tutor/* workspace packages) resolve and
// hot-reload, and force one copy of react / react-native: the root keeps react 19.3.1 for the web app, while RN 0.88's
// renderer needs exactly the 19.3.0 that sits in apps/mobile/node_modules. Two Reacts = "invalid hook call".
const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const config = getDefaultConfig(__dirname);
config.watchFolders = [root];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, "node_modules"), path.resolve(root, "node_modules")];
config.resolver.assetExts.push("woff2");
const single = (name) => name === "react" || name.startsWith("react/");
const resolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (ctx, name, platform) =>
  (resolve ?? ctx.resolveRequest)(single(name) ? { ...ctx, originModulePath: path.join(__dirname, "index.ts") } : ctx, name, platform);
module.exports = config;
