// The Scouts that hunt you, drawn from their core records with the baked model (#2909).
import { readFileSync } from 'node:fs';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { SCOUT, scoutAt, stepScout, type Scout } from '../../core/earth/scout';
import { townOf } from '../../core/earth/scout.checks';
import { STEP_MS } from '../../core/loop';
import { auditShadows } from '../shadowPolicy';
import { createScoutLegs, type BodyMove } from './scoutLegs';
import {
	createScoutModel,
	loadScout,
	SCOUT_URL,
	type ScoutJoint,
	type ScoutModel
} from './scoutModel';
import { FALL, footAt, MOODS, moodOf, moveScout } from './scoutMoves';
import { scoutIn, type BodyState } from './scoutShow';
import { createScoutView } from './scoutView';

const FILE = `public${SCOUT_URL}`;
const data = `data:;base64,${readFileSync(FILE).toString('base64')}`;
const { world } = townOf(5);
const stood = scoutAt(world, { x: 0, z: 0 }, 0);

const engine = new NullEngine();
afterAll(() => engine.dispose());

describe('an Invid Scout’s body (#2909)', () => {
	const scene = new Scene(engine);
	let file: AssetContainer;
	let model: ScoutModel;
	const at = (joint: ScoutJoint): Vector3 => {
		const node = model.root.getChildTransformNodes(false).find((n) => n.name === joint)!;
		model.root.computeWorldMatrix(true);
		for (const n of model.root.getChildTransformNodes(false)) n.computeWorldMatrix(true);
		return node.getAbsolutePosition().clone();
	};
	const pose = (state: BodyState, k = 0.5) => {
		const { scout, motion } = scoutIn(state, k);
		model.root.position.setAll(0);
		return moveScout(model, createScoutLegs(model), scout, motion, 1);
	};
	const rest: Partial<Record<ScoutJoint, Vector3>> = {};

	beforeAll(async () => {
		await loadInBabylon(FILE);
		file = await loadScout(scene, data);
		model = createScoutModel(scene, file);
		for (const j of ['Foot.L', 'Foot.R', 'Claw.L', 'Claw.R', 'Thumb.L', 'Body'] as const)
			rest[j] = at(j);
	});

	it('keeps its feet where they stand while its body moves over them', () => {
		const legs = createScoutLegs(model);
		const moves: BodyMove[] = [
			{ up: -0.3, ahead: 0, pitch: 0.25, yaw: 0, roll: 0 },
			{ up: 0.1, ahead: -0.2, pitch: -0.4, yaw: 0.2, roll: 0.1 }
		];
		for (const move of moves) {
			model.shift(0, move.up, move.ahead);
			model.turn('Body', move.pitch, move.yaw, move.roll);
			for (const side of ['L', 'R'] as const) {
				const t = legs.reach(side, move, 0.2, 0);
				model.turn(`Thigh.${side}`, t.thigh, 0, t.out);
				model.turn(`Knee.${side}`, 0);
				model.turn(`Shin.${side}`, t.shin);
				const want = rest[`Foot.${side}`]!.add(new Vector3(0, 0, 0.2));
				const foot = at(`Foot.${side}`);
				expect(Math.hypot(foot.y - want.y, foot.z - want.z), JSON.stringify(move)).toBeLessThan(
					0.04
				);
				// Out to its side as it crouches, never in under it.
				const out = (foot.x - want.x) * (side === 'L' ? -1 : 1);
				expect(out).toBeGreaterThan(-0.05);
				expect(out).toBeLessThan(0.35);
			}
		}
	});

	it('puts a foot down each time core says one falls, the left and right in turn', () => {
		expect(footAt(0, 0.5, 0.3)).toEqual({ ahead: 0.5, up: 0 });
		expect(footAt(0.18, 0.5, 0.3).ahead).toBeCloseTo(0, 6);
		expect(footAt(0.18, 0.5, 0.3).up).toBe(0);
		expect(footAt(0.68, 0.5, 0.3).up).toBeCloseTo(0.3, 2);
		expect(footAt(0.9999, 0.5, 0.3).ahead).toBeCloseTo(0.5, 2);
		// A stride and a half of core's own: one is down as it lands, the other well up.
		pose('chase', 0);
		const [l, r] = [at('Foot.L').y, at('Foot.R').y];
		pose('chase', 0.5);
		expect(at('Foot.R').y).toBeCloseTo(l, 1);
		expect(r).toBeGreaterThan(l + 0.1);
	});

	it('never puts a foot through the ground, whatever it is doing', () => {
		const stands = rest['Foot.L']!.y;
		for (const state of ['rounds', 'notice', 'search', 'chase', 'raise', 'strike', 'hurt'] as const)
			for (let k = 0; k <= 1; k += 0.1) {
				pose(state, k);
				for (const side of ['L', 'R'] as const)
					expect(at(`Foot.${side}`).y, `${state} ${k}`).toBeGreaterThan(stands - 0.06);
			}
	});

	it('stands, looks, hunts and comes each in its own shape', () => {
		const shape = (state: BodyState) => {
			pose(state, 0);
			return (['Body', 'Claw.L', 'Claw.R', 'Thumb.L'] as const).map(at);
		};
		const shapes = MOODS.map(shape);
		shapes.forEach((a, i) =>
			shapes.slice(i + 1).forEach((b, j) => {
				const most = Math.max(...a.map((p, k) => Vector3.Distance(p, b[k]!)));
				expect(most, `${MOODS[i]} and ${MOODS[i + 1 + j]}`).toBeGreaterThan(0.25);
			})
		);
	});

	it('lifts a claw high to strike and brings it down out in front', () => {
		pose('raise', 1);
		const up = at('Thumb.L');
		expect(up.y).toBeGreaterThan(rest['Thumb.L']!.y + 0.8);
		pose('strike', 1);
		const down = at('Thumb.L');
		expect(down.y).toBeLessThan(up.y - 0.8);
		expect(down.z).toBeGreaterThan(rest['Thumb.L']!.z + 0.3);
	});

	it('is thrown back by a hit, hangs once it is hurt, and ends on the ground', () => {
		pose('rounds', 0);
		const well = at('Body');
		pose('hurt', 0);
		expect(at('Body').y).toBeLessThan(well.y - 0.05);
		pose('flinch');
		expect(at('Body').z).toBeLessThan(well.z - 0.1);
		expect(pose('down', 1)).toBe(true);
		expect(at('Body').y).toBeLessThan(well.y - 1);
		for (const side of ['L', 'R'] as const) expect(at(`Foot.${side}`).y).toBeGreaterThan(0);
	});
});

describe('its mood (#2909)', () => {
	it('is what core has it doing: on its rounds, stopped at what it sees, after it, then looking', () => {
		const spot = { x: 0, y: 0, z: 25 };
		const seen: string[] = [];
		let s: Scout = stood;
		const note = () => {
			const mood = moodOf(s);
			if (seen.at(-1) !== mood) seen.push(mood);
		};
		note();
		for (let t = 0; t < 1500; t += STEP_MS) {
			s = stepScout(s, { position: spot, afoot: true }, world, STEP_MS).scout;
			note();
		}
		for (let t = 0; t < 6000 && seen.at(-1) !== 'search'; t += STEP_MS) {
			s = stepScout(s, null, world, STEP_MS).scout;
			note();
		}
		expect(seen).toEqual(['rounds', 'notice', 'chase', 'search']);
	});
});

describe('the Scouts of the town, drawn (#2909)', () => {
	const setup = async () => {
		const scene = new Scene(engine);
		await loadInBabylon(FILE);
		const view = createScoutView(scene, loadScout(scene, data));
		await view.ready;
		const shown = () => scene.meshes.filter((m) => m.isEnabled() && m.getTotalVertices() > 0);
		return { scene, view, shown };
	};
	const dead = (s: Scout): Scout => ({ ...s, health: { max: 6, left: 0 }, fell: true });

	it('is the model where core has it, between its steps, casting', async () => {
		const { scene, view, shown } = await setup();
		const moved: Scout = {
			...stood,
			position: { x: 2, y: 0, z: 4 },
			before: { position: { x: 0, y: 0, z: 0 }, heading: 0 }
		};
		view.frame([moved], 0.5, 0);
		expect(shown()).toHaveLength(2);
		const root = scene.transformNodes.find((n) => n.name === 'Invid Scout')!;
		expect([root.position.x, root.position.z]).toEqual([1, 2]);
		expect(auditShadows(scene)).toEqual([]);
		view.dispose();
	});

	it('falls where it went down, lies there, and is gone; the next run’s is up again', async () => {
		const { view, shown } = await setup();
		view.frame([stood], 1, 0);
		let clock = 0;
		const until = (ms: number) => {
			for (; clock < ms; clock += 100) view.frame([dead(stood)], 1, clock);
		};
		until(FALL.lieMs);
		expect(shown()).toHaveLength(2);
		until(FALL.goneMs + 300);
		expect(shown()).toHaveLength(0);
		view.frame([stood], 1, clock);
		expect(shown()).toHaveLength(2);
		view.dispose();
	});

	it('holds a fall while the game is held, and uses a body again for the next wave', async () => {
		const { scene, view, shown } = await setup();
		view.frame([stood], 1, 0);
		for (let k = 0; k < 200; k++) view.frame([dead(stood)], 1, 100);
		expect(shown()).toHaveLength(2);
		const meshes = scene.meshes.length;
		view.frame([{ ...stood, id: 2 }], 1, 200);
		expect(scene.meshes).toHaveLength(meshes);
		expect(shown()).toHaveLength(2);
		view.frame(
			[
				{ ...stood, id: 2 },
				{ ...stood, id: 3 }
			],
			1,
			300
		);
		expect(shown()).toHaveLength(4);
		view.dispose();
	});

	it('is blocks at its true size if its model cannot be fetched, its claw still a warning', async () => {
		const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const scene = new Scene(engine);
		const view = createScoutView(scene, Promise.reject(new Error('no file')));
		await view.ready;
		expect(said).toHaveBeenCalled();
		said.mockRestore();
		const size = (s: Scout) => {
			view.frame([s], 1, 0);
			const up = scene.meshes.filter((m) => m.isEnabled());
			for (const m of up) m.computeWorldMatrix(true);
			const boxes = up.map((m) => m.getBoundingInfo().boundingBox);
			const span = (a: 'x' | 'y' | 'z') =>
				Math.max(...boxes.map((b) => b.maximumWorld[a])) -
				Math.min(...boxes.map((b) => b.minimumWorld[a]));
			return up.length ? { x: span('x'), y: span('y'), z: span('z') } : null;
		};
		const rest = size(stood)!;
		for (const a of ['x', 'y', 'z'] as const) expect(rest[a]).toBeCloseTo(SCOUT.size[a], 3);
		expect(auditShadows(scene)).toEqual([]);
		const raised = size({ ...stood, claw: { phase: 'raise', ms: SCOUT.claw.raiseMs } })!;
		expect(raised.z).toBeLessThan(rest.z - 0.3);
		expect(size(dead(stood))).toBeNull();
		view.dispose();
	});
});
