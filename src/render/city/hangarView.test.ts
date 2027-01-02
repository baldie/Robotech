// The Alpha Fighter's hangar as it is drawn (#4362): where core has it solid, and its two
// cloths: the Alpha's that comes off, and the Beta's that stays.
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, describe, expect, it, vi } from 'vitest';
import {
	ALPHA_BODY,
	ALPHA_HANGAR,
	BETA_BODY,
	hangarPlan,
	hangarSolids,
	type HangarBox
} from '../../core/earth/alphaHangar';
import { spotFrom } from '../../core/earth/garage';
import { auditShadows } from '../shadowPolicy';
import { clothAt, layCloth } from './clothShape';
import { ALPHA_PARTS } from '../../core/earth/alphaPile';
import { HANGAR_BENCH } from '../../core/earth/alphaHangar';
import { createAlphaUpgrades } from './alphaUpgrades';
import { coplanarOverlaps } from './coplanar';
import { PILE, pileSpot } from './hangarPile';
import { createHangarView } from './hangarView';
import { CELL_SIZE } from './cellView';
import { CITY_LOOK } from './looks';
import type { Geometry } from './supplyView';

const place = { x: 120, z: -90, yaw: Math.PI / 2 };
const engine = new NullEngine();
afterAll(() => engine.dispose());

function view() {
	const scene = new Scene(engine);
	const v = createHangarView(scene, place, CITY_LOOK)!;
	// As it is left by the view: out of its own place by its bounds, the eye would skip it.
	const named = (n: string) => v.meshes.find((q) => q.name === n)!;
	return { scene, v, named };
}
/** Too far off to fetch the jet, near enough to be drawn. */
const EYE = { x: place.x + 200, y: 2, z: place.z };
const COVERED = { stage: 0, paid: 0 };

describe('the Alpha Fighter’s hangar, drawn (#4362)', () => {
	it('is nothing in a town without one', () => {
		expect(createHangarView(new Scene(engine), undefined, CITY_LOOK)).toBeNull();
	});

	it('stands on the ground core has it on, and casts its shadow', () => {
		const { scene, named } = view();
		const { minimumWorld: lo, maximumWorld: hi } = named('Hangar').getBoundingInfo().boundingBox;
		const plan = hangarPlan(place);
		for (const [a, b] of [
			[lo.x, plan.x0],
			[lo.z, plan.z0],
			[hi.z, plan.z1]
		] as const)
			expect(Math.abs(a - b)).toBeLessThan(0.6);
		expect(auditShadows(scene)).toEqual([]);
	});

	it('has no two faces fighting over one plane', () => {
		const { v } = view();
		for (const state of [
			{ ...COVERED, uncoveredAt: -9000, stage: 3 },
			{ ...COVERED, stage: 0 },
			{ ...COVERED, uncoveredAt: -9000, stage: 3, doorSmashedAt: -1000 }
		]) {
			v.frame(state, undefined, 0, EYE);
			const at: number[] = [];
			for (const m of v.meshes) {
				if (!m.isEnabled() || m.name.endsWith('cloth')) continue;
				const p = m.getVerticesData(VertexBuffer.PositionKind)!;
				for (const i of m.getIndices()!)
					at.push(
						...Vector3.TransformCoordinates(
							Vector3.FromArray(p, i * 3),
							m.computeWorldMatrix(true)
						).asArray()
					);
			}
			const every = at.slice(0, at.length / 3).map((_, i) => i);
			const found = coplanarOverlaps(at, every, { limit: 1000 }).map(
				({ normal, at: p, area, apart }) =>
					`${normal.map((n) => n.toFixed(1))} at ${p.map((q) => q.toFixed(2))}: ${area.toFixed(2)} m², ${apart.toFixed(3)} m`
			);
			expect(found).toEqual([]);
		}
	});

	it('slides the doors shut when uncovered and left behind, and knocks them off the rail when smashed (#4369)', () => {
		const { v, named } = view();
		const leaf = () => named('Hangar: door L inner');
		// Covered: open beside the jambs.
		v.frame(COVERED, undefined, 0, EYE);
		const openPos = leaf().position.clone();
		// Uncovered & eye far away: shut across the opening.
		v.frame({ ...COVERED, uncoveredAt: -9000, stage: 3 }, undefined, 0, EYE);
		const shutPos = leaf().position.clone();
		expect(Math.abs(shutPos.x)).toBeLessThan(Math.abs(openPos.x) - 2);
		// Smashed: knocked outward onto the apron and tilted off the rail.
		v.frame({ ...COVERED, uncoveredAt: -9000, stage: 3, doorSmashedAt: -1000 }, undefined, 0, EYE);
		expect(leaf().position.z).toBeGreaterThan(shutPos.z + 0.5);
		expect(Math.abs(leaf().rotation.x)).toBeGreaterThan(1);
	});

	it('has a shape under each cloth, the one behind much the bigger', () => {
		const { v, named } = view();
		v.frame(COVERED, undefined, 0, EYE);
		const box = (n: string) => named(n).getBoundingInfo().boundingBox;
		const [alpha, beta] = [box('Hangar: Alpha cloth'), box('Hangar: Beta cloth')];
		expect(alpha.maximumWorld.y).toBeGreaterThan(3.7);
		expect(beta.maximumWorld.y).toBeGreaterThan(alpha.maximumWorld.y * 2);
		for (const [b, out] of [
			[alpha, ALPHA_HANGAR.alpha],
			[beta, ALPHA_HANGAR.beta]
		] as const) {
			const at = spotFrom(place, 0, out);
			expect(Math.hypot(b.centerWorld.x - at.x, b.centerWorld.z - at.z)).toBeLessThan(0.8);
		}
		for (const n of ['Hangar: Alpha cloth', 'Hangar: Beta cloth'])
			expect(named(n).isEnabled(true), n).toBe(true);
	});

	it('drops the Alpha’s cloth on the floor, and never the Beta’s', () => {
		const { v, named } = view();
		const top = (n: string) => named(n).getBoundingInfo().boundingBox.maximumWorld.y;
		v.frame({ ...COVERED, uncoveredAt: 1000, stirredAt: 1000 }, undefined, 1000 + 850, EYE);
		const [half, beta] = [top('Hangar: Alpha cloth'), top('Hangar: Beta cloth')];
		expect(half).toBeGreaterThan(1);
		v.frame({ ...COVERED, uncoveredAt: 1000 }, undefined, 9000, EYE);
		expect(top('Hangar: Alpha cloth')).toBeLessThan(0.5);
		expect(beta).toBeGreaterThan(8);
		expect(top('Hangar: Beta cloth')).toBeGreaterThan(8);
	});
});

describe('a cloth over a jet (#4362)', () => {
	const over = (b: readonly HangarBox[], x: number, z: number, by: number) =>
		b.some(
			({ right, out }) =>
				x > right[0] - by && x < right[1] + by && z > out[0] - by && z < out[1] + by
		);
	it.each([
		['Alpha', ALPHA_BODY],
		['Beta', BETA_BODY]
	] as const)(
		'the %s’s lies on it and hangs to the floor round it, no further out than a step',
		(_, body) => {
			const c = layCloth(body, 1);
			for (const { right, up, out } of body)
				for (const r of [0.1, 0.5, 0.9])
					for (const o of [0.1, 0.5, 0.9]) {
						const [x, z] = [right[0] + (right[1] - right[0]) * r, out[0] + (out[1] - out[0]) * o];
						expect(c.top(x, z)).toBeGreaterThan(up[1] - 0.35);
					}
			const used = new Set(c.cells.flatMap((k) => [k, k + 1, k + c.nx, k + c.nx + 1]));
			const to = new Float32Array(3);
			for (const k of used) {
				clothAt(c, k, {}, to, 0);
				expect(over(body, to[0]!, to[2]!, 0.85)).toBe(true);
				expect(to[1]).toBeGreaterThanOrEqual(0);
			}
		}
	);

	it('has what is solid of each jet inside the hall, clear of its walls', () => {
		const { walls, alpha, beta } = hangarSolids(place);
		for (const b of [...alpha, ...beta])
			for (const w of walls) {
				const gap = Math.max(
					Math.abs(b.center.x - w.center.x) - b.half.x - w.half.x,
					Math.abs(b.center.y - w.center.y) - b.half.y - w.half.y,
					Math.abs(b.center.z - w.center.z) - b.half.z - w.half.z
				);
				expect(gap).toBeGreaterThan(0.3);
			}
	});

	it('draws the jet where it is flown, its cloth left on the floor, and back in its stall after (#4473)', () => {
		const { scene, v } = view();
		const stand = scene.getTransformNodeByName('Hangar: Alpha')!;
		const home = stand.position.clone();
		const out = { ...COVERED, uncoveredAt: -9000, stage: 3 };
		const far = { x: 900, y: 200, z: 900 };
		// Nothing to fetch in a test: the stand alone is looked at.
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const level = { x: 0, y: 0, z: 0, w: 1 };
		v.frame(out, undefined, 0, far, { position: far, orientation: level, gear: 1, burn: 1 });
		expect(stand.isEnabled()).toBe(true);
		expect([stand.position.x, stand.position.z]).toEqual([900, 900]);
		// On its wheels its floor is the ground's.
		expect(stand.position.y).toBeCloseTo(200 - 2.55);
		expect(scene.getTransformNodeByName('Hangar: Alpha cloth stand')!.position.x).toBeCloseTo(
			home.x
		);
		v.frame(out, undefined, 0, EYE);
		expect(stand.position.equalsWithEpsilon(home)).toBe(true);
	});
});

describe('what is brought home, drawn (#4368)', () => {
	it('stacks the canisters on the bench, none in another, the first ones on its top', () => {
		const spots = Array.from({ length: PILE.across * PILE.high * PILE.deep }, (_, k) =>
			pileSpot(place, k)
		);
		const { center, half } = hangarSolids(place).bench;
		const r = (CELL_SIZE.across * PILE.size) / 2;
		for (const [k, a] of spots.entries()) {
			expect(Math.abs(a.x - center.x)).toBeLessThan(half.x - r + 0.01);
			expect(Math.abs(a.z - center.z)).toBeLessThan(half.z - r + 0.01);
			expect(a.y).toBeGreaterThan(HANGAR_BENCH.up[1] - 1e-6);
			if (k < PILE.across) expect(a.y).toBeCloseTo(center.y + half.y);
			for (const b of spots.slice(0, k))
				expect(
					Math.hypot(a.x - b.x, a.z - b.z) > 2 * r || Math.abs(a.y - b.y) > CELL_SIZE.tall
				).toBe(true);
		}
	});

	it('hangs the one set each part has been taken to on the jet, and no two faces in one plane', () => {
		const scene = new Scene(engine);
		const faces = new Map<string, Geometry>();
		const ups = createAlphaUpgrades((name, g) => {
			faces.set(name, g);
			return new Mesh(name, scene);
		});
		const on = () => ups.meshes.filter((m) => m.isEnabled(false)).map((m) => m.name);
		ups.show({ guns: 1, missiles: 0, shields: 2 }, true);
		expect(on()).toEqual(['Hangar: Alpha guns 1', 'Hangar: Alpha shields 2']);
		ups.show({ guns: 1, missiles: 0, shields: 2 }, false);
		expect(on()).toEqual([]);
		ups.show(undefined, true);
		expect(on()).toEqual([]);
		expect(faces.size).toBe(ALPHA_PARTS.length * 2);
		for (const level of [1, 2]) {
			const at = ALPHA_PARTS.flatMap((p) => faces.get(`Hangar: Alpha ${p} ${level}`)!.positions);
			const every = at.slice(0, at.length / 3).map((_, i) => i);
			expect(coplanarOverlaps(at, every, { limit: 10 })).toEqual([]);
			// Clear of the ground it rolls on.
			expect(Math.min(...at.filter((_, i) => i % 3 === 1))).toBeGreaterThan(0.6);
		}
	});
});
