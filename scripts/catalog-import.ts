/** Imports catalog/data/*.json into the catalog tables (idempotent). Usage: npm run catalog:import [-- <dir>] */
import { getDbHandle } from "../src/db/client";
import { formatImportReport, importCatalog } from "../src/server/services/catalog-import";

async function main() {
  const report = await importCatalog({ dir: process.argv[2] });
  console.log(formatImportReport(report));
  await getDbHandle().close();
  process.exit(report.errors.length > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
