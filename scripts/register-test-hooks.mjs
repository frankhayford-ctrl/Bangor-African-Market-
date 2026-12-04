import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

function isProjectSource(parentURL) {
  if (!parentURL?.startsWith("file:")) return false;
  const parent = fileURLToPath(parentURL);
  return (
    parent.startsWith(path.join(root, "src") + path.sep) ||
    parent.startsWith(path.join(root, "scripts") + path.sep)
  );
}

function fileIfExists(path) {
  return existsSync(path) ? path : null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const base = `${root}src/${specifier.slice(2)}`;
      const file =
        fileIfExists(`${base}.ts`) ||
        fileIfExists(`${base}.tsx`) ||
        fileIfExists(base);
      if (file) return nextResolve(pathToFileURL(file).href, context);
    }

    const bareRelative =
      isProjectSource(context.parentURL) &&
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !/\.[a-zA-Z0-9]+$/.test(specifier);
    if (bareRelative && context.parentURL) {
      for (const ext of [".ts", ".tsx", ".js", ".mjs"]) {
        const url = new URL(specifier + ext, context.parentURL);
        if (existsSync(fileURLToPath(url))) {
          return nextResolve(url.href, context);
        }
      }
    }

    return nextResolve(specifier, context);
  },
});
