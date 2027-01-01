// A Shock Trooper as the game draws it (#3425): out of the ground as core has it, whole at every moment, its balls where its discs leave from.
import { readFileSync } from 'node:fs';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { discsFrom } from '../../core/earth/invidDiscs';
import { scoutAt, TROOPER_SCALE, type Scout } from '../../core/earth/scout';
import { townOf } from '../../core/earth/scout.checks';
import { barrelsAt, TROOPER, trooperAt, type TrooperMind } from '../../core/earth/trooper';
import { holdAt } from '../../core/earth/trooperGrab';
import { trooperCount } from '../../core/earth/waveCounts';
import { STEP_MS } from '../../core/loop';
import { auditShadows } from '../shadowPolicy';
import { barrelsOf } from './barrels';
import { clashes, gaps } from './modelParts.checks';
import { createRidgeView, RIDGE } from './ridgeView';
import { trooper, trooperFile, type Trooper } from './shockTrooper.checks';
import { liveAt, type TrooperLiving } from './shockTrooperLive';
import { loadShockTrooper, SHOCK_TROOPER_URL } from './shockTrooperModel';
import { strike } from './shockTrooperMoves';
import { trooperMeetings, trooperPiece } from './shockTrooperParts.checks';
import { createShockTrooperView } from './shockTrooperView';
import { feetUnder, footPlaces, tread } from './trooperFeet';

const { world } = townOf(5);
const SITS: TrooperLiving = {
	out: 1,
	climbs: true,
	aim: 0,
	kick: 0,
	lit: 0,
	struck: 0,
	fallen: 0,
	look: 0
};
const one = (mind: Partial<TrooperMind> = {}): Scout => {
	const s = trooperAt(world, { x: 0, z: 420 }, 0, 3);
	return { ...s, trooper: { ...s.trooper!, ...mind } };
};

/** Its feet, `steps` strides into a walk straight ahead at a chase. */
function walked(steps: number) {
	const { stride, walk } = TROOPER;
	const by = (walk.chase * STEP_MS) / 1000;
	const at = (z: number) => ({ x: 0, z, heading: 0 });
	const feet = feetUnder(at(0));
	let z = 0;
	for (; z < steps * stride; z += by)
		tread(feet, at(z - by), at(z), { steps: z / stride, stride, speed: walk.chase }, STEP_MS);
	return footPlaces(feet, at(z - by), TROOPER_SCALE);
}

describe('the Shock Trooper’s body in a fight (#3425)', () => {
	let scene: Scene;
	let file: AssetContainer;
	let t: Trooper;
	beforeAll(async () => {
		({ scene, file } = await trooperFile());
		t = trooper(scene, file, true);
	});
	afterAll(() => scene.getEngine().dispose());
	const hold = (now: Partial<TrooperLiving>) => {
		strike(t.model, liveAt({ ...SITS, ...now }), t.legs);
		t.model.root.computeWorldMatrix(true);
		for (const n of t.model.root.getChildTransformNodes(false)) n.computeWorldMatrix(true);
	};

	it.each([
		['breaks out', (k: number) => ({ out: k })],
		['digs in', (k: number) => ({ out: 1 - k, climbs: false })],
		['walks', (k: number) => ({ walk: 1, steps: 40 + k * 2, feet: walked(40 + k * 2) })],
		['flies', (k: number) => ({ air: k })],
		['brings its guns down', (k: number) => ({ aim: k, look: 0.4 * k })],
		['fires', (k: number) => ({ aim: 1, kick: 1 - k, lit: k })],
		['is hurt', (k: number) => ({ struck: 1 - k, aim: k })],
		['slumps over', (k: number) => ({ fallen: k, aim: 1 - k })]
	] as const)('%s with no piece through another, or off it', (_, at) => {
		const meetings = trooperMeetings(true);
		for (let n = 0; n <= 12; n++) {
			hold(at(n / 12));
			const wrong = [
				...clashes(t.model.meshes, meetings, trooperPiece).map((p) => `${p} through`),
				...gaps(t.model.meshes, meetings, trooperPiece).map((p) => `${p} apart`)
			];
			expect(wrong, `${n}/12`).toEqual([]);
		}
	});

	it('holds somebody in its left claw where core has them, no piece through another (#4073)', () => {
		const meetings = trooperMeetings(true);
		for (let n = 0; n <= 12; n++) {
			hold({ grip: n / 12, aim: 1 - n / 12 });
			expect(clashes(t.model.meshes, meetings, trooperPiece)).toEqual([]);
			expect(gaps(t.model.meshes, meetings, trooperPiece)).toEqual([]);
		}
		// By the ends of its three claws, not at their roots in the shell, their chest, whichever way it faces: as drawn, not as the file has it.
		for (const heading of [0, 0.7, Math.PI]) {
			t.model.root.rotation.y = heading;
			hold({ grip: 1 });
			const claws = scene.transformNodes.filter((n) => /^Claw\d\.L$/.test(n.name) && n.isEnabled());
			const at = claws.map((n) => n.getAbsolutePosition());
			expect(at.length).toBeGreaterThan(2);
			const mid = (k: 'x' | 'y' | 'z') => at.reduce((sum, v) => sum + v[k], 0) / at.length;
			const soles = holdAt({ position: { x: 0, y: 0, z: 0 }, heading });
			expect(Math.hypot(mid('x') - soles.x, mid('z') - soles.z), `${heading}`).toBeLessThan(0.65);
			expect(mid('y') - soles.y).toBeGreaterThan(1.1);
			expect(mid('y') - soles.y).toBeLessThan(1.6);
		}
		t.model.root.rotation.y = 0;
	});

	it('has its barrels where core lets its discs go from', () => {
		hold({ aim: 1 });
		const drawn = barrelsOf(t.model, 'muzzles', ['Gun.L', 'Gun.R'])();
		const cores = barrelsAt({ ...one({ sunk: 0 }), position: { x: 0, y: 0, z: 0 } });
		drawn.forEach((b, k) => {
			const c = cores[k]!;
			expect(Math.hypot(b.x - c.x, b.y - c.y, b.z - c.z)).toBeLessThan(0.08);
		});
	});
});

describe('the Shock Troopers drawn (#3425)', () => {
	it('draws nothing under the ground, the body out of it as deep as it is, and the ball and discs', async () => {
		const scene = new Scene(new NullEngine());
		const url = `data:;base64,${readFileSync(`public${SHOCK_TROOPER_URL}`).toString('base64')}`;
		const view = createShockTrooperView(scene, { lowPower: false }, loadShockTrooper(scene, url));
		await view.ready;
		let clock = 0;
		const on = (s: Scout, ms = 100, discs?: Parameters<typeof view.frame>[1]) => {
			for (let n = 0; n < ms; n += 100)
				view.frame([scoutAt(world, { x: 9, z: 0 }, 0, 1), s], discs, 1, (clock += 100));
		};
		const bodies = () =>
			scene.transformNodes.filter((n) => n.name === 'Invid Shock Trooper' && n.isEnabled(false));
		const shots = () => scene.meshes.find((m) => m.name === 'Invid discs')!;
		on(one());
		expect(bodies()).toHaveLength(0);
		const up = { phase: 'up' as const, sunk: 0, sunkBefore: 0 };
		on(one(up), 600);
		expect(bodies()).toHaveLength(1);
		expect(bodies()[0]!.position.y).toBeCloseTo(one().position.y);
		expect(shots().isEnabled(false)).toBe(false);
		on(one({ ...up, gun: { heldMs: 800, gone: 0 } }));
		expect(shots().isEnabled(false)).toBe(true);
		on(one(up));
		expect(shots().isEnabled(false)).toBe(false);
		on(one(up), 100, discsFrom('a', barrelsAt(one(up)), { x: 0, y: 1, z: 400 }));
		expect(shots().isEnabled(false)).toBe(true);
		expect(auditShadows(scene)).toEqual([]);
		const dead = one(up);
		on({ ...dead, health: { ...dead.health, left: 0 } }, 8300);
		expect(bodies()).toHaveLength(0);
		view.dispose();
		scene.getEngine().dispose();
	});
});

it('has a body waiting for each of a wave, so none is made as one first climbs out (#3627)', async () => {
	const scene = new Scene(new NullEngine());
	const url = `data:;base64,${readFileSync(`public${SHOCK_TROOPER_URL}`).toString('base64')}`;
	const view = createShockTrooperView(scene, { lowPower: true }, loadShockTrooper(scene, url));
	await view.ready;
	const made = scene.meshes.length;
	const shown = () => scene.meshes.filter((mesh) => mesh.isEnabled()).length;
	expect(shown()).toBe(0);
	const most = Math.max(...Array.from({ length: 60 }, (_, wave) => trooperCount(wave)));
	expect(most).toBeGreaterThan(1);
	const wave = Array.from({ length: most }, (_, k) => ({
		...one({ phase: 'climb', sunk: 3, sunkBefore: 3 }),
		id: k + 1
	}));
	view.frame(wave, undefined, 1, 0);
	expect(shown()).toBeGreaterThan(0);
	expect(scene.meshes.length).toBe(made);
	view.dispose();
	expect(scene.meshes).toEqual([]);
	scene.getEngine().dispose();
});

describe('the ground over one (#3425)', () => {
	const start = (lowPower = false) => {
		const scene = new Scene(new NullEngine());
		const view = createRidgeView(scene, { lowPower });
		return { scene, view };
	};
	/** One dug along for `ms`, at its hunting pace. */
	const along = (
		view: ReturnType<typeof start>['view'],
		ms: number,
		mind: Partial<TrooperMind>
	) => {
		let most = 0;
		for (let t = 0; t <= ms; t += 16) {
			const s = one(mind);
			const position = { ...s.position, x: (t / 1000) * TROOPER.speed.hunt };
			view.frame([{ ...s, position, before: { position, heading: 0 } }], 1, t);
			most = Math.max(most, view.drawn);
		}
		return most;
	};

	it('pushes up a line of mounds behind it, that sink back once it has gone', () => {
		const { scene, view } = start();
		expect(along(view, 2000, { ridge: true })).toBeGreaterThan(20);
		view.frame([], 1, 2000 + RIDGE.standMs + RIDGE.sinkMs + 100);
		expect(view.drawn).toBe(0);
		expect(view.mesh.isEnabled(false)).toBe(false);
		scene.getEngine().dispose();
	});

	it('is lit from above: every face of a lump looks up or out', () => {
		const { scene, view } = start();
		const at = view.mesh.getVerticesData('position')!;
		const n = view.mesh.getVerticesData('normal')!;
		for (let i = 0; i < at.length; i += 3) {
			const out = n[i]! * at[i]! + n[i + 1]! * (at[i + 1]! + 0.5) + n[i + 2]! * at[i + 2]!;
			expect(out, `corner ${i / 3}`).toBeGreaterThan(0);
		}
		scene.getEngine().dispose();
	});

	it('shows nothing where it runs deep, and never more than its pool', () => {
		const { scene, view } = start(true);
		expect(along(view, 1000, { ridge: false })).toBe(0);
		view.frame([], 1, 0);
		expect(along(view, 20_000, { ridge: true })).toBeLessThanOrEqual(RIDGE.slots.lowPower);
		expect(auditShadows(scene)).toEqual([]);
		scene.getEngine().dispose();
	});

	it('swells, and throws dirt', () => {
		const { scene, view } = start();
		for (let t = 0; t < 1000; t += 16) {
			const s = one({ phase: 'swell', ridge: true, ms: t });
			view.frame([s], 1, t);
		}
		expect(view.drawn).toBeGreaterThan(6);
		// Clear over the heap it comes off.
		const at = view.mesh.thinInstanceGetWorldMatrices().map((m) => m.getTranslation().y);
		const heap = RIDGE.tall * RIDGE.swell;
		expect(at.filter((y) => y > one().position.y + heap + 0.2).length).toBeGreaterThan(3);
		scene.getEngine().dispose();
	});
});
