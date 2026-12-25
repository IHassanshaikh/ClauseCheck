import { ensureDbReady, seedRuleSetsFromDisk } from "./client";

async function main() {
  await ensureDbReady();
  await seedRuleSetsFromDisk();
  console.log("Seeded rule sets successfully.");
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
