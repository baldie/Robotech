import { describe, expect, it } from 'vitest';
import { SCRIPTS, play, type Script } from '../golden.checks';
import { jsonUnsafe } from './json.checks';

/**
 * The run survives JSON (#1979), the whole golden runs: every script, and the
 * city waves with the economy (its dolls), checked every tenth tick for a
 * number JSON cannot carry. The foes' minds and tactics fill in only deep in a
 * run; `json.test.ts` holds the short, scripted case in the edit loop.
 */
const WITH_ECONOMY: Script = {
	...SCRIPTS.find((s) => s.name === 'city waves')!,
	name: 'city waves, economy',
	search: '&death=off&economy=on'
};

describe('the run survives JSON, whole golden runs (#1979)', () => {
	for (const script of [...SCRIPTS, WITH_ECONOMY])
		it(`${script.name}: no ±Infinity or NaN on the run`, () => {
			const { seen } = play(script);
			const bad = new Set<string>();
			for (let t = 0; t < seen.length; t += 10)
				for (const p of jsonUnsafe(seen[t], 'run')) bad.add(p.replace(/\[\d+\]/g, '[]'));
			expect([...bad]).toEqual([]);
		}, 300_000);
});
