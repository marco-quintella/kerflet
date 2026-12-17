import { buildSite } from "./site/build-site.ts";

const result = buildSite();
const pages = result.htmlFiles.length;
console.log(`site: built ${pages} pages and ${result.errorCount} error entries into ${result.outDir}`);
