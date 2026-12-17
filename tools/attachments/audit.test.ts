// The attachment audit (#1762): a new private "goes with its building" rule is
// named; the kinds moved onto the record keep none of their own.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ATTACHED } from '../../src/core/city/attachments';
import { auditReport, auditSources, gameSources, ruleHits } from './audit';

const root = resolve(import.meta.dirname, '../..');

describe('attachment audit (#1762)', () => {
	it('finds a private fall rule: a fell handler, an onBuilding test, a fallen read', () => {
		const src = [
			'const kit = {',
			'\tfell(id) {',
			'\t\tgone.add(id);',
			'\t},',
			'};',
			'// a comment naming onBuilding( is no rule',
			'if (onBuilding(layout, id, at)) drop();',
			'export function onBuilding(layout, id, at) {}',
			'const down = ruins.fallenIds();',
			'frame((id) => ruins.fallen(id));'
		].join('\n');
		expect(ruleHits('x.ts', src).map((h) => h.line)).toEqual([2, 7, 9, 10]);
	});

	it('sorts files: on the record, still to move, opted out, and new ones warned about', () => {
		const rule = '\tfell(id: number): void {\n\t}\n';
		const sources = new Map([
			['a.ts', `import { attachmentsOf } from '../../core/city/attachments';\n${rule}`],
			['b.ts', rule],
			['c.ts', rule],
			['d.ts', rule],
			['e.ts', 'const nothing = 1;\n']
		]);
		const audit = auditSources(
			sources,
			{ 'b.ts': 'the b kind', 'gone.ts': 'stale' },
			{ 'the-building': ['c.ts'] }
		);
		expect(audit.onRecord).toEqual(['a.ts']);
		expect(audit.toMove.map((m) => m.file)).toEqual(['b.ts']);
		expect(audit.optedOut).toEqual([{ file: 'c.ts', reason: 'the-building' }]);
		expect(audit.unlisted.map((h) => `${h.file}:${h.line}`)).toEqual(['d.ts:1']);
		expect(audit.stale).toEqual(['gone.ts']);
		expect(auditReport(audit)).toHaveLength(2);
	});

	it('the game: no listed file has gone stale, and the moved kinds read the record', () => {
		const audit = auditSources(gameSources(root));
		expect(audit.stale).toEqual([]);
		for (const file of Object.values(ATTACHED)) {
			const source = readFileSync(resolve(root, file), 'utf8');
			expect(source, file).toMatch(/attachments/);
			// No private test of what lies on a building, and no private list of the fallen.
			expect(source, file).not.toMatch(/(?<!function )\bonBuilding\(|fallen = new Set/);
		}
		for (const file of ['src/core/city/acUnits.ts', 'src/core/city/glass.ts'])
			expect(audit.onRecord, file).toContain(file);
	});
});
