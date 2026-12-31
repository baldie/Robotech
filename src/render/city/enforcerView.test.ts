// An Enforcer as the game draws it (#3426): whole at every moment of a fight, its feet where core counts them, its beam where core has it.
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	ENFORCER,
	enforcerAt,
	FRESH,
	muzzleOf,
	stepEnforcer,
	type EnforcerMind
} from '../../core/earth/enforcer';
import { beamLine } from '../../core/earth/enforcerBeam';
import { ENFORCER_FALL } from '../../core/earth/enforcerBody';
import { scoutAt, type Scout } from '../../core/earth/scout';
import { townOf } from '../../core/earth/scout.checks';
import { STEP_MS } from '../../core/loop';
import { auditShadows } from '../shadowPolicy';
import { amiss, enforcer, type Enforcer } from './enforcer.checks';
import { liveAt, type EnforcerLiving } from './enforcerLive';
import { ENFORCER_URL, loadEnforcer } from './enforcerModel';
import { ACTS, createEnforcerRig, poseAt, strike, type EnforcerRig } from './enforcerMoves';
import { createEnforcerView, type EnforcerView } from './enforcerView';

const { world } = townOf(5);
const STANDS: EnforcerLiving = {
	tread: 0,
	ahead: 0,
	round: 0,
	aim: 0,
	point: { up: 6.5, ahead: 10 },
	shove: 0,
	ports: [0, 0, 0],
	chin: 0,
	bows: 0,
	struck: 0,
	look: 0
};
const one = (mind: Partial<EnforcerMind> = {}): Scout => ({
	...enforcerAt(world, { x: 60, z: 0 }, -Math.PI / 2, 7),
	enforcer: { ...FRESH, ...mind }
});

describe('the Enforcer’s body in a fight (#3426)', () => {
	let it1: Enforcer;
	let rig: EnforcerRig;
	beforeAll(async () => {
		it1 = await enforcer();
		rig = createEnforcerRig(it1.model);
	});
	afterAll(() => it1.scene.getEngine().dispose());
	const hold = (now: Partial<EnforcerLiving>) => {
		strike(it1.model, liveAt({ ...STANDS, ...now }), rig);
		it1.settle();
	};

	it.each([
		['walks', (k: number) => ({ tread: 2 * k, ahead: 1 })],
		['turns on the spot', (k: number) => ({ tread: 2 * k, round: 1 })],
		['sets off', (k: number) => ({ tread: 0.6 + k, ahead: k })],
		['brings its guns to bear', (k: number) => ({ aim: k })],
		['fires up close', (k: number) => ({ aim: 1, shove: 1 - k, point: { up: 4.5, ahead: 10 } })],
		['fires far off', (k: number) => ({ aim: 1, shove: k, point: { up: 7.2, ahead: 10 } })],
		['bows to fire its chin guns, hurt', (k: number) => ({ bows: k, chin: k, struck: 1 - k })]
	] as const)('%s with no piece through another, off it or in the ground', (_, at) => {
		for (let n = 0; n <= 8; n++) {
			hold(at(n / 8));
			expect(amiss(it1), `${n}/8`).toEqual([]);
		}
	});

	it('keeps a foot where it came down while the rest goes over it', () => {
		const heel = (tread: number) => {
			hold({ tread, ahead: 1 });
			const { box } = it1.parts().get('Heel.L')!;
			// Where it is on the road: the body has gone `tread` strides.
			return tread * ENFORCER.stride + (box[2]! + box[5]!) / 2;
		};
		const down = [0.1, 0.4, 0.7, 1, 1.2].map(heel);
		expect(Math.max(...down) - Math.min(...down)).toBeLessThan(0.2);
		expect(heel(2.1) - down[0]!).toBeGreaterThan(ENFORCER.stride * 1.9);
	});
});

describe('the view (#3426)', () => {
	let scene: Scene;
	let view: EnforcerView;
	beforeAll(async () => {
		scene = new Scene(new NullEngine());
		const url = `data:;base64,${readFileSync(`public${ENFORCER_URL}`).toString('base64')}`;
		view = createEnforcerView(scene, loadEnforcer(scene, url));
		await view.ready;
	});
	afterAll(() => {
		view.dispose();
		scene.getEngine().dispose();
	});
	const bodies = () =>
		scene.transformNodes.filter((n) => n.name === 'Invid Enforcer' && n.isEnabled());
	const beams = () => scene.meshes.filter((m) => m.name === 'Invid Enforcer beam' && m.isEnabled());

	it('draws Enforcers and nobody else, and changes nothing', () => {
		const invid = [scoutAt(world, { x: 0, z: 0 }, 0, 1), one()];
		const before = structuredClone(invid.map((s) => s.enforcer ?? null));
		view.frame(invid, 0.5, 0);
		expect(bodies()).toHaveLength(1);
		expect(beams()).toHaveLength(0);
		expect(invid.map((s) => s.enforcer ?? null)).toEqual(before);
		expect(auditShadows(scene)).toEqual([]);
		view.frame([], 0.5, 16);
		expect(bodies()).toHaveLength(0);
	});

	it('waits with the shader its beam will show with, so none is built when it first fires (#3625)', () => {
		const rods = () => scene.meshes.filter((m) => m.name === 'Invid Enforcer beam');
		// Babylon's own word for a mesh whose shader is built for uneven scale.
		const stretched = () => rods().map((m) => m.nonUniformScaling);
		const waiting = stretched();
		const s = one();
		const line = beamLine(world, muzzleOf(s), { x: 20, y: 1.1, z: 0 });
		view.frame([one({ phase: 'beam', ms: 500, aim: { x: 20, y: 0, z: 0 }, line })], 1, 0);
		for (const m of rods()) m.computeWorldMatrix(true);
		expect(waiting).toEqual(rods().map(() => true));
		expect(stretched()).toEqual(waiting);
		view.frame([], 1, 16);
		expect(beams()).toHaveLength(0);
	});

	it('has its beam for as long as core has it on, where core has it, and then none', () => {
		const s = one();
		const line = beamLine(world, muzzleOf(s), { x: 20, y: 1.1, z: 0 });
		const on = one({ phase: 'beam', ms: 500, aim: { x: 20, y: 0, z: 0 }, line });
		view.frame([on], 1, 1000);
		view.frame([on], 1, 1016);
		expect(beams().length).toBeGreaterThanOrEqual(4);
		const ends = beams().map((m) => {
			const { x } = m.position;
			return x - m.scaling.y / 2;
		});
		expect(Math.min(...ends)).toBeCloseTo(line.to.x, 0);
		view.frame([one({ phase: 'cool' })], 1, 1250);
		view.frame([one({ phase: 'cool' })], 1, 1500);
		expect(beams()).toHaveLength(0);
	});

	it('follows a real one about, and lies down where it is killed', () => {
		let s = one();
		let clock = 2000;
		for (let t = 0; t < 60 * 12; t++) {
			s = stepEnforcer(s, { position: { x: 20, y: 0, z: 0 }, afoot: true }, world, STEP_MS).scout;
			clock += STEP_MS;
			if (t % 4 === 0) view.frame([s], 0.5, clock);
		}
		expect(bodies()).toHaveLength(1);
		s = { ...s, health: { ...s.health, left: 0 } };
		s = stepEnforcer(s, null, world, STEP_MS).scout;
		for (let t = 0; t < 40; t++) view.frame([s], 1, (clock += 100));
		expect(bodies()).toHaveLength(1);
		for (let t = 0; t < 100; t++) view.frame([s], 1, (clock += 100));
		expect(bodies()).toHaveLength(0);
	});

	it('is on its face just as core has it hit the ground, on its feet or out of the air (#4167)', () => {
		const hits = ENFORCER_FALL.hitMs / 1000 / ACTS.down;
		expect(poseAt('down', hits).fallen).toBeCloseTo(1, 5);
		expect(poseAt('down', hits - 0.05).fallen).toBeLessThan(0.95);
		const s = one({ fall: { ms: ENFORCER_FALL.hitMs, hit: true } });
		const dead: Scout = { ...s, id: 70, health: { ...s.health, left: 0 }, fell: true };
		/** How high its eye is over its feet. */
		const high = () => {
			const body = bodies()[0]!;
			const eye = body.getDescendants().find((n) => n.name === 'Eye') as TransformNode;
			return eye.computeWorldMatrix(true).getTranslation().y - body.position.y;
		};
		let clock = 40_000;
		view.frame([], 1, clock);
		view.frame([one()], 1, (clock += 16));
		const stood = high();
		view.frame([], 1, (clock += 16));
		// The first frame this page has of it: down already, by core's word, and never upright again.
		view.frame([{ ...dead, drop: 9 }], 1, (clock += 16));
		expect(high()).toBeLessThan(stood / 2);
		view.frame([dead], 1, (clock += 16));
		expect(high()).toBeLessThan(stood / 2);
		view.frame([], 1, (clock += 16));
	});

	it('holds off collapsing and sinking while falling out of the sky, then collapses on the ground (#3773)', () => {
		const s = one();
		let clock = 20_000;
		view.frame([s], 1, clock);
		expect(bodies()).toHaveLength(1);
		// Shot dead high in the sky: still dropping.
		const high = { ...s.position, y: 80 };
		const falling: Scout = {
			...s,
			position: high,
			before: { position: { ...high, y: 80.5 }, heading: s.heading },
			health: { ...s.health, left: 0 },
			fell: true,
			drop: 20
		};
		for (let t = 0; t < 150; t++) view.frame([falling], 1, (clock += 100));
		expect(bodies()).toHaveLength(1);
		expect(bodies()[0]!.position.y).toBeCloseTo(80, 3);
		// Hits the ground (`drop` cleared): now collapses and eventually sinks away.
		const landed: Scout = {
			...s,
			position: { ...s.position, y: 0 },
			before: { position: { ...s.position, y: 0 }, heading: s.heading },
			health: { ...s.health, left: 0 },
			fell: true
		};
		for (let t = 0; t < 30; t++) view.frame([landed], 1, (clock += 100));
		expect(bodies()).toHaveLength(1);
		for (let t = 0; t < 100; t++) view.frame([landed], 1, (clock += 100));
		expect(bodies()).toHaveLength(0);
		// Even first seen dead while falling (e.g. killed as a sky light), it is drawn falling.
		const unseen: Scout = { ...falling, id: 99 };
		view.frame([unseen], 1, (clock += 100));
		expect(bodies()).toHaveLength(1);
		view.frame([], 1, clock + 100);
		expect(bodies()).toHaveLength(0);
	});
});
