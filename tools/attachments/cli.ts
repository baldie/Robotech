// `npm run attachments` (#1762): every city thing goes with its building
// through the one record, or says why not (tools/attachments/audit.ts).
// Warning only until every kind is moved; `-- --strict` fails on anything
// unlisted or still to move.
//
//   npm run attachments [-- --strict]
import { resolve } from 'node:path';
import { auditReport, auditSources, gameSources } from './audit.ts';

const strict = process.argv.includes('--strict');
const audit = auditSources(gameSources(resolve(import.meta.dirname, '../..')));
console.log(`attachments: on the record: ${audit.onRecord.join(', ') || 'none'}`);
for (const o of audit.optedOut) console.log(`attachments: opted out (${o.reason}): ${o.file}`);
for (const m of audit.toMove)
	console.log(`attachments: still to move: ${m.file}: ${m.what} (${m.hits.length} rule lines)`);
const warnings = auditReport(audit);
for (const line of warnings) console.warn(line);
const failing = warnings.length + (strict ? audit.toMove.length : 0);
if (strict && failing) process.exit(1);
console.log(
	warnings.length
		? `attachments: ${warnings.length} warnings (warning only, #1762)`
		: `attachments: every fall rule reads the record or is listed`
);
