import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHECKED_ELSEWHERE, NOT_PLACERS, PLACERS } from './placers';

// Every placer registers (#971 S6, #967 §3B), the way EXPERIMENTS is held:
// a scan of src/core for exported functions that place things, by what they
// return or what they are called, and each one found must be covered by a
// PLACERS entry, left to its own checker (CHECKED_ELSEWHERE) or said not to
// place anything (NOT_PLACERS). A new placer fails here until it is one of those.

const CORE = join(__dirname, '..');

/** Return types that are placed things. */
const PLACED_TYPES =
	/\b(Placement|Supply|Pickup|StreetDoor|WallBoard|MissMacross|ShopBoard|StoreSign|TramStairParts|BeaconSite|Depot|HoldDress|EndDoor|BridgeDoor|ButtonPanel|CassetteSites|Prop)\b/;
/** Names that place things. */
const PLACER_NAMES =
	/^(place[A-Z]\w*|dress[A-Z]\w*|furnish\w*|carried\w*|\w*(Spots?|Bays?|Landing|Sites?|Placements?))$/;

function files(dir: string): string[] {
	return readdirSync(dir).flatMap((f) => {
		const p = join(dir, f);
		if (statSync(p).isDirectory()) return files(p);
		return p.endsWith('.ts') && !/\.(test|checks)\.ts$/.test(p) ? [p] : [];
	});
}

/** `path#name` of every export the scan takes for a placer. */
function scan(): string[] {
	const out: string[] = [];
	for (const path of files(CORE)) {
		const src = readFileSync(path, 'utf8');
		const re = /export function\*?\s+(\w+)\s*(?:<[^>]*>)?\(/g;
		for (let m = re.exec(src); m; m = re.exec(src)) {
			// Past the arguments' closing bracket, the return type up to the body.
			let i = m.index + m[0].length;
			for (let depth = 1; depth && i < src.length; i++)
				depth += src[i] === '(' ? 1 : src[i] === ')' ? -1 : 0;
			const body = src.indexOf(' {\n', i);
			const ret = src.slice(i, body === -1 ? i : body).trim();
			const returns = ret.startsWith(':') ? ret.slice(1) : '';
			if (PLACED_TYPES.test(returns) || PLACER_NAMES.test(m[1]!))
				out.push(`${relative(CORE, path).replace(/\\/g, '/')}#${m[1]}`);
		}
	}
	return out;
}

const covered = new Set(Object.values(PLACERS).flatMap((p) => p.covers as readonly string[]));

describe('every placer registers with the placement validator (#971 S6)', () => {
	const found = scan();

	it('finds placers at all', () => {
		expect(found.length).toBeGreaterThan(30);
	});

	it('every placer export is a PLACERS entry, checked elsewhere, or no placer', () => {
		const loose = found.filter(
			(e) => !covered.has(e) && !(e in CHECKED_ELSEWHERE) && !(e in NOT_PLACERS)
		);
		expect(loose).toEqual([]);
	});

	it('every name in the registry is a real export, in one list only', () => {
		const all = [...covered, ...Object.keys(CHECKED_ELSEWHERE), ...Object.keys(NOT_PLACERS)];
		expect(new Set(all).size).toBe(all.length);
		for (const e of all) {
			const [file, name] = e.split('#') as [string, string];
			const src = readFileSync(join(CORE, file), 'utf8');
			expect(new RegExp(`export function\\*?\\s+${name}\\b`).test(src), e).toBe(true);
		}
	});

	it('every checker it defers to exists', () => {
		for (const file of new Set(Object.values(CHECKED_ELSEWHERE)))
			expect(existsSync(join(CORE, file)), file).toBe(true);
	});
});
