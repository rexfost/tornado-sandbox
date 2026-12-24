import { packager } from "@electron/packager";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const ignore = [
  /^[\\/]?dist([\\/]|$)/,
  /^[\\/]?\.git([\\/]|$)/,
  /^[\\/]?node_modules([\\/]|$)/,
  /^[\\/]?scripts([\\/]|$)/,
  /^[\\/]?\.gitattributes$/,
  /^[\\/]?\.gitignore$/,
  /^[\\/]?README\.md$/,
  /^[\\/]?package-lock\.json$/,
];

const [outPath] = await packager({
  dir: root,
  out: path.join(root, "dist"),
  name: "TornadoSandbox",
  executableName: "TornadoSandbox",
  platform: "win32",
  arch: "x64",
  overwrite: true,
  appVersion: "1.1.0",
  icon: path.join(root, "build", "icon.ico"),
  asar: true,
  prune: true,
  ignore,
});

console.log(`Built: ${outPath}`);
