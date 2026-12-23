/**
 * What changed between two records (#2433; multiplayer spec section 4.5, phase
 * 4b item 3): `apply(delta(a, b), a)` is `b`. Plain JSON data in and out: a
 * field that is undefined is one left out, as JSON has it.
 */

export type Fields = Readonly<Record<string, unknown>>;

/** A record's changed fields, each a patch: see `Patch`. */
export type Delta = { readonly [field: string]: Patch };

/**
 * One changed value: itself when it is a number, a string, a boolean or null;
 * `[value]` for a whole object or list; `[]` for a field that is gone; else the
 * fields of an object, or a list's places and new `length`, that changed.
 */
export type Patch = string | number | boolean | null | readonly unknown[] | Delta;

const isGroup = (x: unknown): x is Fields => typeof x === 'object' && x !== null;

/** What is new in `to`, one place; undefined for nothing. */
function patch(from: unknown, to: unknown): Patch | undefined {
	if (from === to) return undefined;
	if (!isGroup(to)) return to as Patch;
	if (!isGroup(from) || Array.isArray(from) !== Array.isArray(to)) return [to];
	const out = changes(from, to);
	if (Array.isArray(to) && to.length !== from['length']) out['length'] = to.length;
	for (const _ in out) return out;
	return undefined;
}

function changes(from: Fields, to: Fields, whole?: ReadonlySet<string>): Record<string, Patch> {
	const out: Record<string, Patch> = {};
	for (const k of Object.keys(to)) {
		const v = to[k];
		if (v === undefined) continue;
		const p = whole?.has(k) ? patch(undefined, v) : patch(from[k], v);
		if (p !== undefined) out[k] = p;
	}
	// A list's `length` says what it lost.
	if (!Array.isArray(to))
		for (const k of Object.keys(from))
			if (from[k] !== undefined && to[k] === undefined) out[k] = [];
	return out;
}

/** What makes `from` into `to`. A field in `whole` is said whole, changed or not. */
export function delta(from: Fields, to: Fields, whole?: ReadonlySet<string>): Delta {
	return changes(from, to, whole);
}

/** `from` as `changed` has it. `from` is not written, and what did not change is `from`'s own. */
export function apply<T extends Fields>(changed: Delta, from: T): T {
	const out = (Array.isArray(from) ? [...from] : { ...from }) as Record<string, unknown>;
	for (const [k, p] of Object.entries(changed)) {
		if (Array.isArray(p)) {
			if (p.length) out[k] = p[0];
			else delete out[k];
		} else out[k] = isGroup(p) ? apply(p as Delta, out[k] as Fields) : p;
	}
	return out as T;
}
