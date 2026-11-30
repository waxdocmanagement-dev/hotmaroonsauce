import { cp, mkdir, readdir, rm, writeFile } from "node:fs/promises";

const assets = new URL("../public/", import.meta.url);
const output = new URL("../dist/", import.meta.url);
const worker = new URL("_worker.js/", output);

await rm(output, { recursive: true, force: true });
await cp(assets, output, { recursive: true });
await mkdir(worker);
await cp(new URL("../src/", import.meta.url), worker, { recursive: true });
await writeFile(new URL("index.js", worker), `import storefront from "./worker.mjs";

export default { fetch: storefront.fetch };
`);

const staticEntries = await readdir(assets, { withFileTypes: true });
const routes = {
  version: 1,
  include: ["/*"],
  exclude: staticEntries.map(entry => `/${entry.name}${entry.isDirectory() ? "/*" : ""}`),
};
await writeFile(new URL("_routes.json", output), JSON.stringify(routes, null, 2) + "\n");
