import { describe, expect, it } from 'vitest';
import { FIGHTER_SHAPE } from '../collision/fighterShape';
import { defaultGrazeTuning, type Contact } from '../collision/graze';
import type { Shape } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import { STEP_MS } from '../loop';
import type { Quat } from '../math';
import { cityCollider, FOOTBRIDGE_DECK } from './biome';
import { cityLayout, type Rect } from './layout';
import { levelsOf, OVERPASS, withLevels } from './levels';

/** The fighter model's fins over its centre, metres (core/collision/fighterShape). */
const FINS = 2.59;
const ALONG_Z: Quat = { x: 0, y: 0, z: 0, w: 1 };
const ALONG_X: Quat = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };

// With straight hold walls (#672): with the hull, seed 7's superblocks move and a building
// stands in the 60 m run-up to its highest footbridge.
const flat = cityLayout(7, { hull: false });
const levelled = withLevels(flat);
const flatGraze = cityCollider(flat, { ...defaultGrazeTuning }).graze;
const levelGraze = cityCollider(levelled, { ...defaultGrazeTuning }).graze;

interface Span extends Rect {
	readonly axis: 'x' | 'z';
	/** Its underside, as drawn. */
	readonly underside: number;
}

/**
 * Level at 200 m/s under the middle of `s`, square across it, 60 m either side,
 * with `clearance` metres between the model's fins and the underside.
 */
function under(graze: typeof flatGraze, s: Span, clearance: number, shape: Shape | null) {
	const y = s.underside - FINS - clearance;
	const cx = (s.x0 + s.x1) / 2;
	const cz = (s.z0 + s.z1) / 2;
	// A span along z is crossed along x, and the other way round.
	const alongX = s.axis === 'z';
	const from = alongX ? { x: cx - 60, y, z: cz } : { x: cx, y, z: cz - 60 };
	let state: FlightState = { position: from, orientation: alongX ? ALONG_X : ALONG_Z, speed: 200 };
	const d = 200 * (STEP_MS / 1000);
	const contacts: Contact[] = [];
	for (let i = 0; i < Math.ceil(120 / d); i++) {
		const p = state.position;
		const next = {
			...state,
			position: alongX ? { ...p, x: p.x + d } : { ...p, z: p.z + d }
		};
		const result = graze(state, next, STEP_MS, shape);
		if (result.contact) contacts.push(result.contact);
		state = result.state;
	}
	return contacts;
}

/** The highest of the spans: the most room under it for a fighter. */
const highest = <T extends Span>(spans: readonly T[]) =>
	[...spans].sort((a, b) => b.underside - a.underside)[0]!;

const footbridge = highest(flat.bridges.map((b) => ({ ...b, underside: b.y - FOOTBRIDGE_DECK })));
const overpass = highest(
	levelsOf(levelled).overpasses.map((o) => ({ ...o, underside: o.y - OVERPASS.depth }))
);

describe("a fighter flying level under the city's bridges (#721)", () => {
	const cases = [
		['a footbridge', flatGraze, footbridge],
		['a road bridge over a cut', levelGraze, overpass]
	] as const;
	for (const [name, graze, span] of cases) {
		it(`passes under ${name} with half a metre to spare, where the old sphere scraped`, () => {
			expect(under(graze, span, 0.5, FIGHTER_SHAPE)).toEqual([]);
			expect(under(graze, span, 1, FIGHTER_SHAPE)).toEqual([]);
			expect(under(graze, span, 1, null).length).toBeGreaterThan(0);
		});

		it(`still scrapes ${name} its fins reach`, () => {
			const contacts = under(graze, span, -0.3, FIGHTER_SHAPE);
			expect(contacts.length).toBeGreaterThan(0);
			expect(contacts[0]!.normal.y).toBeLessThan(0);
		});
	}
});
