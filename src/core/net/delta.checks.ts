/** Generated records, for the delta's tests (#2433): a seeded one, and one some edits away from it. */
import { seeded } from '../breach/random';
import { apply, delta, type Fields } from './delta';
import { throughJson } from './json.checks';

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

const FIELDS = ['x', 'y', 'length', 'id', 'at', 'left', '0', '1'];

function made(r: () => number, deep: number): Json {
	const pick = Math.floor(r() * (deep > 0 ? 8 : 5));
	if (pick === 0) return null;
	if (pick === 1) return r() < 0.5;
	if (pick === 2) return ['', 'fighter', 'guardian'][Math.floor(r() * 3)]!;
	if (pick <= 4) return r() < 0.3 ? 0 : (r() - 0.5) * 1000;
	if (pick === 5) return Array.from({ length: Math.floor(r() * 4) }, () => made(r, deep - 1));
	return record(r, deep - 1);
}

function record(r: () => number, deep: number): { [k: string]: Json } {
	const out: { [k: string]: Json } = {};
	for (const k of FIELDS) if (r() < 0.5) out[k] = made(r, deep);
	return out;
}

/** `v` with some of it changed: values, kinds, fields gone and new, lists longer and shorter. */
function edited(r: () => number, v: Json, deep: number): Json {
	if (r() < 0.15) return made(r, deep);
	if (Array.isArray(v)) {
		const out = v.map((e) => (r() < 0.4 ? edited(r, e, deep - 1) : e));
		if (r() < 0.3) out.splice(Math.floor(r() * out.length), 1);
		if (r() < 0.3) out.push(made(r, deep - 1));
		return out;
	}
	if (v === null || typeof v !== 'object') return r() < 0.5 ? made(r, 0) : v;
	const out: { [k: string]: Json } = {};
	for (const [k, e] of Object.entries(v))
		if (r() > 0.1) out[k] = r() < 0.4 ? edited(r, e, deep - 1) : e;
	if (r() < 0.3) out[FIELDS[Math.floor(r() * FIELDS.length)]!] = made(r, deep - 1);
	return out;
}

/** A record, and the `steps` after it, each some edits from the last. */
export function generated(seed: number, steps: number): Record<string, unknown>[] {
	const r = seeded(seed);
	const out = [record(r, 4)];
	for (let i = 0; i < steps; i++) {
		const next = edited(r, out.at(-1)!, 4);
		out.push(next && typeof next === 'object' && !Array.isArray(next) ? next : record(r, 4));
	}
	return out;
}

/**
 * What changed between two records, and nothing else (#2433; multiplayer spec
 * section 4.5). `delta.sweep.test.ts` goes over whole golden runs.
 */
export const crossed = (from: Fields, to: Fields) => apply(throughJson(delta(from, to)), from);
