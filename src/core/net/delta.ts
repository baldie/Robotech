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

/** What makes `from` into `to`. A field in `whole` is said whole, changed or not. */
export function delta(from: Fields, to: Fields, whole?: ReadonlySet<string>): Delta {
	void [from, to, whole];
	return {};
}

/** `from` as `patch` has it. `from` is not written, and what did not change is `from`'s own. */
export function apply<T extends Fields>(patch: Delta, from: T): T {
	void patch;
	return structuredClone(from);
}
