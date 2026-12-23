import { writeFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { SCRIPTS, play } from './golden.checks';
import { GOLDEN } from './golden.pins';

/**
 * The golden (#1811; multiplayer spec §4.2, phase 4a item 1): every scripted
 * run whole, its hashes at every pinned tick, and proof it reached what it is
 * for. Every PR of the `stepRun` split keeps these hashes.
 *
 * Re-pinning, only on purpose and in a commit of its own that says why:
 * `GOLDEN_PIN=1 npx vitest run src/core/golden.sweep.test.ts` rewrites
 * `golden.pins.ts` from this run (then format it).
 */
const PIN = !!process.env['GOLDEN_PIN'];
const seen: Record<string, Record<number, string>> = {};

describe('the golden (#1811)', () => {
	for (const script of SCRIPTS)
		it(`${script.name}: the same hashes for ${script.ticks} ticks`, { timeout: 120_000 }, () => {
			const run = play(script);
			expect(script.did(run.seen)).toBe(true);
			seen[script.name] = run.hashes;
			// Every pane the run holds broken was said to break, once (#2581).
			expect([...(run.run.broken ?? [])].sort()).toEqual([...run.panes].sort());
			if (!PIN) expect(run.hashes).toEqual(GOLDEN[script.name]);
		});
	afterAll(() => {
		if (!PIN || Object.keys(seen).length !== SCRIPTS.length) return;
		const table = Object.entries(seen)
			.map(
				([name, hashes]) =>
					`\t${JSON.stringify(name)}: {\n${Object.entries(hashes)
						.map(([t, h]) => `\t\t${t}: ${JSON.stringify(h)}`)
						.join(',\n')}\n\t}`
			)
			.join(',\n');
		writeFileSync(
			new URL('./golden.pins.ts', import.meta.url),
			`/**\n * The golden's pins (#1811, core/golden.checks): each script's projection hash\n * at each hashed tick. Re-pinned only on purpose, in a commit of its own that\n * says why (multiplayer spec §4.2): see golden.sweep.test.ts.\n */\nexport const GOLDEN: Readonly<Record<string, Readonly<Record<number, string>>>> = {\n${table}\n};\n`
		);
	});
});
