import { describe, expect, it } from 'vitest';
import { macrossCity } from '../city/levels';
import { createCityGraze } from '../city/biome';
import { mouthFootprints, overTunnel, TUNNEL, type Tunnel } from '../city/tunnel';
import { FIGHTER_SHAPE } from '../collision/fighterShape';
import { defaultGrazeTuning } from '../collision/graze';
import type { FlightState } from '../flight/model';
import { FOE_BODIES } from '../foes/bodies';
import type { FoeModelId } from '../foes/pods';
import { settleFoe, type Walker } from '../guide/lead';
import { defaultBattloidTuning, defaultGuardianTuning } from '../guardian/guardian';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { cityWorld } from './city';
import {
	BODY_KINDS,
	bodyAt,
	floorUnder,
	heightOf,
	keptOutOfTunnel,
	resolve,
	shapeOf,
	type BodyKind
} from './contact';
import { occluders } from './occlusion';

/**
 * Nothing in the tunnel shows through the street over it (#1037). David saw
 * a Regult's body and guns poke up through the boulevard over the tunnel.
 * Two holes let it: the contact step stood a walker on the street over the
 * covered stretch on the tunnel's road 18 m below (the world's floor there
 * was read for a thing at any height), and nothing kept a pod from walking
 * down a mouth. Every foe kind is taller than the 16 m clear, so the contact
 * step now keeps them all out; the player's forms fit, or are held at the
 * portal by their own graze (#671).
 */
const city = macrossCity(2, { tunnel: true });
const t: Tunnel = city.tunnel!;
const world = occluders(cityWorld(city));
const CEILING = -TUNNEL.roof;
const [W, E] = t.mouths;

/** Every enemy kind, by its body (core/foes/bodies): a compile error to add one without a row there. */
const FOES = Object.keys(FOE_BODIES) as FoeModelId[];
const STAND: Record<FoeModelId, number> = {
	regult: 13,
	glaug: 10.5,
	queadluun: 0,
	miriya: 0,
	torrak: 11.1,
	battlesuit: 10.5
};

/** Where a foe is put down: the covered stretch, both ramps, wall to wall. */
const SPOTS: { x: number; z: number }[] = [];
for (const x of [
	W.x0 + 4,
	(W.x0 + W.portal) / 2,
	W.portal - 2,
	W.portal + 3,
	(W.portal + E.portal) / 2,
	E.portal - 3,
	E.portal + 2,
	(E.x1 + E.portal) / 2,
	E.x1 - 4
])
	for (const z of [t.z0 + 2, t.z, t.z1 - 2]) SPOTS.push({ x, z });

/** Its soles (or, flying, its bottom) at these heights: the road, mid-tunnel, just under the roof. */
const LEVELS = [t.road, (t.road + CEILING) / 2, CEILING - 3];

/** The modes a foe can be in when the contact step meets it. */
type Mode = 'walking' | 'airborne' | 'flying' | 'knocked';
const modesOf = (kind: FoeModelId): Mode[] =>
	BODY_KINDS[kind].base === 'soles' ? ['walking', 'airborne', 'knocked'] : ['flying', 'knocked'];

interface Foe {
	readonly position: Vec3;
	readonly walker: Walker | undefined;
	readonly before: Vec3;
}

function foeAt(kind: FoeModelId, x: number, bottom: number, z: number, mode: Mode): Foe {
	const walks = BODY_KINDS[kind].base === 'soles';
	const lift = walks
		? STAND[kind]
		: -Math.min(...FOE_BODIES[kind].map((p) => p.center.y - p.half.y));
	const position = { x, y: bottom + lift, z };
	const walker: Walker | undefined = walks
		? { stand: STAND[kind], grounded: mode !== 'airborne', stride: 0, hopMs: 1000 }
		: undefined;
	// Knocked back: moving fast, sideways and down, as a ram or a blast leaves it.
	const before = mode === 'knocked' ? { x: x - 4, y: position.y + 2, z: z - 3 } : position;
	return { position, walker, before };
}

/** One contact step for `foe`, applied as the run applies it (core/run, guide/lead settleFoe). */
function step(kind: FoeModelId, foe: Foe): Foe {
	const base = foe.position.y - (foe.walker?.stand ?? 0);
	const body = bodyAt(kind, foe.position, 0, foe.before, {
		boxes: shapeOf(kind, foe.position, 0, base),
		base,
		grounded: !!foe.walker?.grounded
	});
	const out = resolve([body], world);
	const { position, walker } = settleFoe(
		foe.position,
		foe.walker,
		out.push[0]!,
		out.floor[0] ?? null
	);
	return { position, walker: walker ?? undefined, before: foe.position };
}

/** Its bounds' lowest and highest points. */
function span(kind: FoeModelId, foe: Foe): { bottom: number; top: number } {
	const base = foe.position.y - (foe.walker?.stand ?? 0);
	const boxes = shapeOf(kind, foe.position, 0, base);
	return {
		bottom: Math.min(...boxes.map((b) => b.center.y - b.half.y)),
		top: Math.max(...boxes.map((b) => b.center.y + b.half.y))
	};
}

/** Whether any of it is in the tunnel under the street and above its ceiling: what shows through. */
function showsThrough(kind: FoeModelId, foe: Foe): boolean {
	const { bottom, top } = span(kind, foe);
	const r = BODY_KINDS[kind].wall.radius;
	return overTunnel(t, foe.position.x, foe.position.z, r) && bottom < CEILING && top > CEILING;
}

describe('no foe in the tunnel pokes through the street (#1037)', () => {
	it('every foe kind is too tall for the 16 m clear, so every one is kept out', () => {
		for (const kind of FOES) {
			expect(heightOf(kind), kind).toBeGreaterThan(TUNNEL.clear);
			expect(keptOutOfTunnel(kind), kind).toBe(true);
		}
	});

	it("the player's forms and the cars are not kept out", () => {
		for (const kind of ['fighter', 'guardian', 'battloid', 'parked', 'pilot', 'car'] as BodyKind[])
			expect(keptOutOfTunnel(kind), kind).toBe(false);
	});

	it('the floor over the covered stretch is the street for soles on it, the road for soles in it', () => {
		const x = (W.portal + E.portal) / 2;
		const z = t.z0 + 6;
		expect(floorUnder(world, x, z, 0)).toBeGreaterThanOrEqual(0);
		expect(floorUnder(world, x, z, t.road)).toBeCloseTo(t.road, 6);
	});

	for (const kind of FOES)
		for (const mode of modesOf(kind))
			it(`${kind}, ${mode}: put anywhere in the tunnel, it ends on the street, never through it`, () => {
				for (const s of SPOTS)
					for (const y of LEVELS) {
						let foe = foeAt(kind, s.x, y, s.z, mode);
						// A few steps: the push out, and a walker in the air coming down.
						for (let k = 0; k < 3; k++) {
							foe = step(kind, foe);
							const where = `${kind} ${mode} at ${s.x.toFixed(0)}, ${y}, ${s.z.toFixed(0)}`;
							expect(showsThrough(kind, foe), where).toBe(false);
							// Out of the tunnel altogether: nothing of it under the street over it.
							const { bottom } = span(kind, foe);
							const r = BODY_KINDS[kind].wall.radius;
							expect(
								overTunnel(t, foe.position.x, foe.position.z, r) && bottom < -0.06,
								where
							).toBe(false);
						}
					}
			});

	for (const kind of FOES.filter((k) => BODY_KINDS[k].base === 'soles'))
		it(`${kind} walks the boulevard over the tunnel on the street, and round a mouth, never down it`, () => {
			// Along a lane, from west of the west mouth to east of the east one: through the mouths' trenches.
			for (const z of [t.z0 + 6, t.z, t.z1 - 6]) {
				let foe = foeAt(kind, W.x0 - 30, 0, z, 'walking');
				const v = 30; // m/s, a charge
				for (let x = W.x0 - 30; x < E.x1 + 30; x += (v * STEP_MS) / 1000) {
					const at = { ...foe.position, x: foe.position.x + (v * STEP_MS) / 1000 };
					foe = step(kind, { ...foe, position: at, before: foe.position });
					const where = `${kind} at ${foe.position.x.toFixed(1)}, ${foe.position.z.toFixed(1)}`;
					const { bottom } = span(kind, foe);
					expect(bottom, where).toBeGreaterThan(-0.06);
					expect(showsThrough(kind, foe), where).toBe(false);
					// Never over a mouth's trench: pushed round it.
					const r = BODY_KINDS[kind].wall.radius;
					for (const m of mouthFootprints(t))
						expect(
							foe.position.x > m.x0 - r + 0.5 &&
								foe.position.x < m.x1 + r - 0.5 &&
								foe.position.z > m.z0 - r + 0.5 &&
								foe.position.z < m.z1 + r - 0.5,
							where
						).toBe(false);
				}
			}
		});
});

describe("the player's machine in the tunnel stays under its ceiling (#1037)", () => {
	const graze = createCityGraze(city, defaultGrazeTuning);
	const x = (W.portal + E.portal) / 2;

	it('on its feet on the road, every form that walks in fits under the ceiling', () => {
		for (const kind of ['guardian', 'parked', 'pilot'] as BodyKind[])
			expect(t.road + heightOf(kind), kind).toBeLessThan(CEILING);
	});

	/** Flies straight up into the roof from the road: the highest its body's top gets. */
	function climb(reach: number, shape: typeof FIGHTER_SHAPE | null): number {
		let st: FlightState = {
			position: { x, y: t.road + 8, z: t.z },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			speed: 0
		};
		let worst = -Infinity;
		for (let k = 0; k < 60; k++) {
			const next = { ...st, position: { ...st.position, y: st.position.y + 1.5 } };
			st = graze(st, next, STEP_MS, shape).state;
			worst = Math.max(worst, st.position.y + reach);
		}
		return worst;
	}

	it('the Fighter flown up into the roof is stopped under it', () => {
		const top = Math.max(...FIGHTER_SHAPE.map((b) => b.at.y + b.radius));
		expect(climb(top, FIGHTER_SHAPE)).toBeLessThanOrEqual(CEILING + 1e-3);
	});

	it('the Guardian and the Battloid flown up into the roof: the graze sphere holds their heads under it', () => {
		for (const [kind, foot] of [
			['guardian', defaultGuardianTuning.footHeight],
			['battloid', defaultBattloidTuning.footHeight]
		] as const) {
			// The body's top over its pivot, inside the sphere the graze stops at the roof.
			const top = heightOf(kind) - foot;
			expect(top, kind).toBeLessThan(defaultGrazeTuning.radius);
			expect(climb(top, null), kind).toBeLessThanOrEqual(CEILING + 1e-3);
		}
	});
});
