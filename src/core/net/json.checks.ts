/**
 * The run crosses a socket as JSON (#1979; multiplayer spec §3.2, §4.4).
 * `JSON.stringify` writes `±Infinity` and `NaN` as `null`, so a run holding
 * one does not come back the same: "never" read back as "at 0". Run state says
 * "never" with `null`, and these checks find what does not.
 */

/** Every path in `value` holding a number JSON cannot carry (±Infinity, NaN), or a Map or Set. */
export function jsonUnsafe(
	value: unknown,
	path = '',
	out: string[] = [],
	open = new Set<object>()
): string[] {
	if (typeof value === 'number') {
		if (!Number.isFinite(value)) out.push(`${path} = ${value}`);
		return out;
	}
	if (!value || typeof value !== 'object') return out;
	if (value instanceof Map || value instanceof Set) {
		out.push(`${path}: a ${value instanceof Map ? 'Map' : 'Set'}`);
		return out;
	}
	if (ArrayBuffer.isView(value)) {
		out.push(`${path}: a typed array`);
		return out;
	}
	if (open.has(value)) {
		out.push(`${path}: a cycle`);
		return out;
	}
	open.add(value);
	if (Array.isArray(value)) value.forEach((v, i) => jsonUnsafe(v, `${path}[${i}]`, out, open));
	else for (const [k, v] of Object.entries(value)) jsonUnsafe(v, `${path}.${k}`, out, open);
	open.delete(value);
	return out;
}

/** `value` after a JSON round trip, the wire's. */
export const throughJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
