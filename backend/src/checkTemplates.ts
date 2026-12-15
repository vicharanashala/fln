// Prints a report of every template that is broken or that a person should look at.
// Run: npm run check:templates --workspace @fln/backend   (uses MONGODB_URI if set, else the local file store)
// Exits 1 when any template has an error, so it can gate a release.

import { connectDB, dbStore } from './db';
import { auditAllTemplates } from './services/templateChecker';

await connectDB();
await dbStore.init();
const audit = await auditAllTemplates();
const { summary } = audit;
console.log(`Checked ${summary.checked} templates: ${summary.withErrors} with errors, ${summary.needReview} to review, ${summary.clean} clean.\n`);
for (const t of audit.templates) {
  if (t.findings.length === 0) continue;
  console.log(`${t.kind === 'layout' ? 'LAYOUT  ' : 'QUESTION'} L${t.levelNumber} ${t.levelName} - ${t.name} [${t.status}]`);
  for (const f of t.findings) console.log(`   ${f.severity === 'error' ? 'ERROR ' : 'REVIEW'} (${f.samples}/${t.sampled}) ${f.message}`);
}
process.exit(summary.withErrors > 0 ? 1 : 0);
