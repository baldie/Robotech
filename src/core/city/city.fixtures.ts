// The cities the tests share (#530). Dozens of test files build the same city
// for the same seed: a flat layout costs ~0.2-0.3 s, Macross City ~0.4 s, and
// every file paid it again because Vitest runs each file in its own module
// graph. Here each one is built once per checkout and kept on disk as a V8
// snapshot (~1 MB, ~20-60 ms to read back), then held in memory for the file.
//
// Same names as the builders, so a test swaps its import and nothing else:
//
//   import { macrossCity } from './city.fixtures';
//
// What a test gets is shared and frozen: a test that writes to a city, an
// inside or a placement throws instead of leaking into the next test. A test
// that checks a builder is deterministic, or that something leaves a city
// unchanged, must still call the real builder for its fresh copy.
//
// The snapshot's key is the source of every file the builders import (found by
// the CI gate's own `importClosure`), the V8 version and FORMAT, so an edit to
// the city's code is a fresh build, never a stale city. city.fixtures.test.ts
// checks a snapshot against a fresh build. They live in
// node_modules/.cache/city-fixtures, per checkout; deleting it is always safe.
//
// Not a test file itself, and no part of the game (tools/ci/scope.ts).
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deserialize, serialize } from 'node:v8';
import { importClosure } from '../../../tools/ci/scope.ts';
import { dressCity as buildDressing, type DressingOptions, type Placement } from './dressing';
import { interiorFor as buildInterior, type Interior } from './interior';
import { cityLayout as buildLayout, type CityLayout } from './layout';
import { macrossCity as buildMacross } from './levels';

/** Bump to drop every snapshot, e.g. when what is stored changes shape. */
const FORMAT = 1;

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const DIR = join(ROOT, 'node_modules', '.cache', 'city-fixtures');
/** The builders the snapshots come from; the key covers all they import. */
const BUILDERS = ['src/core/city/layout.ts', 'src/core/city/levels.ts'];

let key: string | undefined;

/** The snapshots' key: the builders' source, the V8 that wrote them, FORMAT. */
export function snapshotKey(): string {
	if (key !== undefined) return key;
	const read = (path: string): string | null => {
		try {
			const full = join(ROOT, path);
			return statSync(full).isFile() ? readFileSync(full, 'utf8') : null;
		} catch {
			return null;
		}
	};
	const hash = createHash('sha256').update(`${FORMAT}\0${process.versions.v8}\0`);
	for (const file of [...importClosure(BUILDERS, read)].sort())
		hash.update(`${file}\0${read(file)}\0`);
	return (key = hash.digest('hex').slice(0, 16));
}

/** Freezes `value` and everything it holds, so a shared fixture cannot be written to. */
export function deepFreeze<T>(value: T): T {
	const stack: unknown[] = [value];
	while (stack.length > 0) {
		const v = stack.pop();
		if (typeof v !== 'object' || v === null || Object.isFrozen(v)) continue;
		Object.freeze(v);
		if (v instanceof Map) for (const [k, e] of v) stack.push(k, e);
		else if (v instanceof Set) for (const e of v) stack.push(e);
		else for (const e of Object.values(v)) stack.push(e);
	}
	return value;
}

/**
 * A copy of `value` made the way the game makes its objects, one shared object
 * still one. What `deserialize` hands back has V8's slow object shapes:
 * building every inside of a city on one ran 3-5x slower than on the city
 * built fresh, more than the snapshot saved. This copy runs as fast as fresh.
 */
export function reshape<T>(value: T, seen = new Map<object, unknown>()): T {
	if (typeof value !== 'object' || value === null) return value;
	const done = seen.get(value);
	if (done !== undefined) return done as T;
	let out: unknown;
	if (Array.isArray(value)) {
		const a: unknown[] = new Array(value.length);
		seen.set(value, a);
		for (let i = 0; i < value.length; i++) a[i] = reshape(value[i], seen);
		out = a;
	} else if (value instanceof Map) {
		const m = new Map();
		seen.set(value, m);
		for (const [k, e] of value) m.set(reshape(k, seen), reshape(e, seen));
		out = m;
	} else if (value instanceof Set) {
		const s = new Set();
		seen.set(value, s);
		for (const e of value) s.add(reshape(e, seen));
		out = s;
	} else {
		const o: Record<string, unknown> = {};
		seen.set(value, o);
		for (const [k, e] of Object.entries(value)) o[k] = reshape(e, seen);
		out = o;
	}
	return out as T;
}

/** `build()`, read from its snapshot when one was written for this source. */
function snapshot<T>(name: string, build: () => T): T {
	const file = join(DIR, snapshotKey(), `${name}.v8`);
	try {
		return reshape(deserialize(readFileSync(file)) as T);
	} catch {
		// No snapshot yet, or one cut short: build it, and keep it for the next file.
	}
	const value = build();
	try {
		mkdirSync(join(DIR, snapshotKey()), { recursive: true });
		// Written aside and renamed in, so a file running beside this one reads
		// a whole snapshot or none.
		const part = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}`;
		writeFileSync(part, serialize(value));
		try {
			renameSync(part, file);
		} catch {
			rmSync(part, { force: true });
		}
	} catch {
		// A cache that cannot be written only costs the next file a build.
	}
	return value;
}

const flat = new Map<number, CityLayout>();
const macross = new Map<number, CityLayout>();

/** `cityLayout(seed)` from ./layout, shared and frozen. */
export function cityLayout(seed: number): CityLayout {
	let c = flat.get(seed);
	if (!c) flat.set(seed, (c = deepFreeze(snapshot(`flat-${seed}`, () => buildLayout(seed)))));
	return c;
}

/** `macrossCity(seed)` from ./levels, shared and frozen. */
export function macrossCity(seed: number): CityLayout {
	let c = macross.get(seed);
	if (!c)
		macross.set(seed, (c = deepFreeze(snapshot(`macross-${seed}`, () => buildMacross(seed)))));
	return c;
}

const insides = new WeakMap<CityLayout, Map<number, Interior>>();

/**
 * `interiorFor(layout, id)` from ./interior, built once a file and frozen. Not
 * kept on disk: an inside reads back slower than it builds.
 */
export function interiorFor(layout: CityLayout, id: number): Interior {
	let m = insides.get(layout);
	if (!m) insides.set(layout, (m = new Map()));
	let inside = m.get(id);
	if (!inside) m.set(id, (inside = deepFreeze(buildInterior(layout, id))));
	return inside;
}

const dressings = new WeakMap<CityLayout, Map<boolean, readonly Placement[]>>();

/** `dressCity(layout, options)` from ./dressing, built once a file and frozen. */
export function dressCity(layout: CityLayout, { lowPower }: DressingOptions): Placement[] {
	let m = dressings.get(layout);
	if (!m) dressings.set(layout, (m = new Map()));
	let placements = m.get(lowPower);
	if (!placements) m.set(lowPower, (placements = deepFreeze(buildDressing(layout, { lowPower }))));
	return placements as Placement[];
}
