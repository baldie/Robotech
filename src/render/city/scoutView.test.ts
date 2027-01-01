// The Scouts that hunt you, drawn from their core records with the baked model (#2909).
import { readFileSync } from 'node:fs';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { SCOUT, scoutAt, scoutShapes, stepScout, type Scout } from '../../core/earth/scout';
import { townOf } from '../../core/earth/scout.checks';
import { DISCS } from '../../core/earth/invidDiscs';
import { notchesAt } from '../../core/earth/scoutDiscs';
import { FLY } from '../../core/earth/scoutFly';
import { invidCount } from '../../core/earth/waveCounts';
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
import { DOWN, FALL, footAt, MOODS, moodOf, moveScout, stand } from './scoutMoves';
import { harmOf, harmOn } from './scoutHarm';
import { clashes, gaps, highestOf, lowestOf, seated, solesOf } from './scoutParts.checks';
import { ACTS, BODIES, poseAt, scoutIn, strike, type Act, type BodyState } from './scoutShow';
import { createScoutView } from './scoutView';

const FILE = `public${SCOUT_URL}`;
const data = `data:;base64,${readFileSync(FILE).toString('base64')}`;
/** Past this share of its step behind it, a foot is pushing off: its heel may be up. */
const PUSH = -0.4;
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
	let sole: ReturnType<typeof solesOf>;
	const rest: Partial<Record<ScoutJoint, Vector3>> = {};
	const FEET = ['L', 'R'] as const;
	/** Whether a foot is meant to be carrying weight, `k` of the way round a stride. */
	const carries = (state: BodyState, k: number, side: 'L' | 'R') => {
		const { speed } = scoutIn(state, k).scout;
		return speed === 0 || footAt(k + (side === 'R' ? 0.5 : 0), 1, 1).up === 0;
	};

	beforeAll(async () => {
		await loadInBabylon(FILE);
		file = await loadScout(scene, data);
		model = createScoutModel(scene, file);
		for (const j of ['Foot.L', 'Foot.R', 'Claw.L', 'Claw.R', 'Thumb.L', 'Body'] as const)
			rest[j] = at(j);
		sole = solesOf(model);
	});

	it('has the two notches its discs leave by on the top of its shell, stood after you (#3895)', () => {
		pose('chase', 0);
		at('Body');
		const body = model.root.getChildTransformNodes(false).find((n) => n.name === 'Body')!;
		const { at: seat, turned } = model.rest('Body');
		const right = notchesAt({ position: { x: 0, y: 0, z: 0 }, heading: 0 });
		// Where the print’s own guns are pegged on, in the file’s own frame (its x the other way).
		[-0.665, 0.665].forEach((x, k) => {
			const held = new Vector3(-x, 2.49, -0.45)
				.subtract(seat)
				.rotateByQuaternionToRef(Quaternion.Inverse(turned), new Vector3());
			const p = Vector3.TransformCoordinates(held, body.getWorldMatrix());
			const { x: nx, y: ny, z: nz } = right[k]!;
			expect(Vector3.Distance(p, new Vector3(nx, ny, nz))).toBeLessThan(0.15);
		});
	});

	it('stands with toe and heel both on the ground (#3186)', () => {
		strike(model, poseAt('stand', 0));
		for (const side of FEET) {
			const { toe, heel, toeOff, heelOff } = sole(side);
			expect(toeOff).toBeCloseTo(0, 2);
			expect(heelOff).toBeCloseTo(0, 2);
			// A long foot, the toe ahead of the heel and a little further out.
			expect(toe.z - heel.z).toBeGreaterThan(1.2);
			expect(Math.abs(toe.x)).toBeGreaterThan(Math.abs(heel.x) + 0.1);
		}
	});

	it('keeps its feet flat where they stand while its body moves over them', () => {
		const legs = createScoutLegs(model);
		strike(model, poseAt('stand', 0));
		const stood = { L: sole('L'), R: sole('R') };
		const moves: BodyMove[] = [
			{ up: -0.3, ahead: 0, pitch: 0.25, yaw: 0, roll: 0 },
			{ up: 0.05, ahead: -0.2, pitch: -0.4, yaw: 0.2, roll: 0.1 }
		];
		for (const move of moves) {
			model.shift(0, move.up, move.ahead);
			model.turn('Body', move.pitch, move.yaw, move.roll);
			for (const side of FEET) {
				stand(model, side, legs.reach(side, move, { ahead: 0.2, up: 0 }));
				const now = sole(side);
				for (const end of ['toe', 'heel'] as const) {
					const want = stood[side][end].add(new Vector3(0, 0, 0.2));
					expect(Vector3.Distance(now[end], want), `${end} ${JSON.stringify(move)}`).toBeLessThan(
						0.01
					);
				}
			}
		}
	});

	it('has whichever foot carries it flat on the ground, whatever it is doing (#3186)', () => {
		const off: string[] = [];
		for (const state of BODIES.filter((b) => b !== 'down' && b !== 'fly'))
			for (let k = 0; k < 1; k += 0.05)
				for (const side of FEET) {
					if (!carries(state, k, side)) continue;
					pose(state, k);
					const { toeOff, heelOff } = sole(side);
					// The heel peels as the foot pushes off.
					const end = footAt(k + (side === 'R' ? 0.5 : 0), 1, 1).ahead < PUSH;
					const most = scoutIn(state, k).scout.speed > 0 && end ? 0.3 : 0.02;
					if (Math.abs(toeOff) > 0.02 || Math.abs(heelOff) > most)
						off.push(
							`${state} ${k.toFixed(2)} ${side}: ${toeOff.toFixed(3)} ${heelOff.toFixed(3)}`
						);
				}
		expect(off).toEqual([]);
	});

	it('holds a planted foot still on the ground as it walks over it (#3186)', () => {
		for (const state of ['rounds', 'search', 'chase', 'hurt', 'limp'] as const) {
			const toes: number[] = [];
			for (let k = 0.001; k < DOWN; k += 0.02) {
				pose(state, k);
				toes.push(sole('L').toe.z + k * 2 * SCOUT.stride);
			}
			expect(toes.length).toBeGreaterThan(8);
			expect(Math.max(...toes) - Math.min(...toes), state).toBeLessThan(0.02);
		}
	});

	it('puts a foot down each time core says one falls, the left and right in turn', () => {
		expect(footAt(0, 0.5, 0.3)).toEqual({ ahead: 0.5, up: 0 });
		expect(footAt(DOWN / 2, 0.5, 0.3).ahead).toBeCloseTo(0, 6);
		expect(footAt(DOWN / 2, 0.5, 0.3).up).toBe(0);
		expect(footAt((1 + DOWN) / 2, 0.5, 0.3).up).toBeCloseTo(0.3, 2);
		expect(footAt(0.9999, 0.5, 0.3).ahead).toBeCloseTo(0.5, 2);
		// A stride and a half of core's own: one is down as it lands, then the other.
		pose('chase', 0);
		expect(sole('L').toeOff).toBeCloseTo(0, 1);
		pose('chase', 0.5);
		expect(sole('R').toeOff).toBeCloseTo(0, 1);
		// ...and while the left carries it, the right is well up.
		pose('chase', DOWN / 2);
		expect(sole('R').toeOff).toBeGreaterThan(sole('L').toeOff + 0.12);
	});

	it('never puts a foot into the ground, whatever it is doing', () => {
		for (const state of BODIES)
			for (let k = 0; k <= 1; k += 0.1) {
				pose(state, k);
				// In the air its legs are only so far out as it is up (core/earth/scoutFly).
				const clear = state === 'fly' ? Math.min(FLY.clear, k * FLY.feet) : 0;
				for (const side of FEET) {
					const { toeOff, heelOff } = sole(side);
					expect(Math.min(toeOff, heelOff), `${state} ${k}`).toBeGreaterThan(-0.02 - clear);
				}
			}
	});

	it('never passes one piece through another or comes apart, in any state or between two (#3176, #3226)', () => {
		const legs = createScoutLegs(model);
		const seen: string[] = [];
		const note = (what: string) => {
			for (const pair of clashes(model)) seen.push(`${what}: ${pair} pass through`);
			for (const pair of gaps(model)) seen.push(`${what}: ${pair} come apart`);
		};
		for (const state of BODIES)
			for (const k of [0, 0.25, 0.5, 0.75, 1]) {
				pose(state, k);
				note(`${state} ${k}`);
			}
		// The whole of its fall: the shell comes down after the knees are out from under it.
		for (let k = 0.05; k < 1; k += 0.1) {
			pose('down', k);
			note(`down ${k.toFixed(2)}`);
		}
		for (const a of MOODS)
			for (const b of MOODS.slice(MOODS.indexOf(a) + 1)) {
				const { scout, motion } = scoutIn(a, 0.25);
				Object.assign(motion.mood, { [a]: 0.5, [b]: 0.5 });
				moveScout(model, legs, scout, motion, 1);
				note(`${a} to ${b}`);
			}
		for (const mood of ['search', 'chase'] as const)
			for (const share of [0.25, 0.75]) {
				const { scout, motion } = scoutIn(mood, 0.5);
				const claw = { phase: 'rest', ms: share * SCOUT.claw.restMs } as const;
				moveScout(model, legs, { ...scout, claw }, motion, 1);
				note(`${mood}, its claw coming back ${share}`);
			}
		// A blow struck on the run.
		for (const mood of ['search', 'chase'] as const)
			for (const k of [0, 0.25, 0.5, 0.75])
				for (const claw of [
					{ phase: 'raise', ms: SCOUT.claw.raiseMs / 2 },
					{ phase: 'raise', ms: SCOUT.claw.raiseMs },
					{ phase: 'swipe', ms: SCOUT.claw.swipeMs / 2 }
				] as const) {
					const { scout, motion } = scoutIn(mood, k);
					moveScout(model, legs, { ...scout, claw }, motion, 1);
					note(`${mood} ${k}, its claw in a ${claw.phase} ${claw.ms}`);
				}
		for (const act of Object.keys(ACTS) as Act[])
			for (const k of [0.1, 0.4, 0.5]) {
				strike(model, poseAt(act, k));
				note(`${act} ${k}`);
			}
		expect(seen).toEqual([]);
	});

	it('flies level, its legs straight out behind it and its claws under its nose (#3301)', () => {
		pose('fly', 1);
		for (const side of FEET) {
			const { toe } = sole(side);
			const [hip, ankle] = [at(`Thigh.${side}`), at(`Foot.${side}`)];
			// Long, straight and level: none hanging.
			expect(hip.z - toe.z, side).toBeGreaterThan(2);
			expect(Math.abs(toe.y - ankle.y), side).toBeLessThan(0.35);
			expect(toe.y, side).toBeGreaterThan(1);
			expect(Math.abs(toe.x), side).toBeGreaterThan(0.3);
			// Low and close before it, not reaching.
			const thumb = at(`Thumb.${side}`);
			expect(thumb.y, side).toBeLessThan(1.6);
			expect(Math.abs(thumb.x), side).toBeLessThan(0.6);
		}
		const body = model.root.getChildTransformNodes(false).find((n) => n.name === 'Body')!;
		const ahead = Vector3.TransformNormal(new Vector3(0, 0, 1), body.getWorldMatrix());
		expect(Math.abs(ahead.y)).toBeLessThan(0.05);
	});

	it('is hit where it is drawn, flying: every bit of its legs is in its shapes (#3301)', () => {
		pose('fly', 1);
		const { scout } = scoutIn('fly', 1);
		const shapes = scoutShapes(scout);
		const mesh = model.meshes.find((m) => m !== model.eye)!;
		mesh.skeleton!.prepare(true);
		const p = mesh.getPositionData(true)!;
		const to = mesh.getWorldMatrix();
		let out = 0;
		const least = new Vector3(9, 9, 9);
		const most = least.negate();
		for (let i = 0; i < p.length / 3; i++) {
			const v = Vector3.TransformCoordinates(Vector3.FromArray(p, i * 3), to);
			least.minimizeInPlace(v);
			most.maximizeInPlace(v);
			const held = shapes.some(
				({ center: c, half: h }) =>
					Math.abs(v.x - c.x) <= h.x + 0.05 &&
					Math.abs(v.y - c.y) <= h.y + 0.05 &&
					Math.abs(v.z - c.z) <= h.z + 0.05
			);
			// Its claws' tips are out ahead of its body's box, as they are on the ground.
			if (!held && v.z < SCOUT.size.z / 2) out++;
		}
		expect(out / (p.length / 3), `${least} ${most}`).toBeLessThan(0.02);
		// And not much more than it: nobody hits the air behind it.
		const back = Math.min(...shapes.map(({ center: c, half: h }) => c.z - h.z));
		expect(least.z - back).toBeLessThan(0.25);
	});

	it('has its shell lying on its body from side to side and front to back, not tipped up (#3226)', () => {
		for (const state of BODIES) {
			pose(state, 0.5);
			const { across, along } = seated(model, 'Shell', 'Body');
			expect(across, state).toBeGreaterThan(0.9);
			expect(along, state).toBeGreaterThan(0.8);
		}
	});

	it('says so when a piece comes off another (#3226)', () => {
		strike(model, poseAt('stand', 0));
		expect(gaps(model)).toEqual([]);
		const thumb = model.root.getChildTransformNodes(false).find((n) => n.name === 'Thumb.L')!;
		const { x } = thumb.position;
		thumb.position.x = x + 3;
		thumb.computeWorldMatrix(true);
		expect(gaps(model)).toEqual(['Thumb.L Claw']);
		thumb.position.x = x;
		thumb.computeWorldMatrix(true);
	});

	it('keeps its pincers curved in, whatever it is at (#3176)', () => {
		for (const state of MOODS) {
			pose(state, 0);
			for (const side of ['L', 'R'] as const)
				expect(Math.abs(at(`Thumb.${side}`).x), state).toBeLessThan(
					Math.abs(at(`Claw.${side}`).x) - 0.2
				);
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

	it('goes low over a Flower of Life, its claws down and out ahead among the vines (#3228)', () => {
		pose('rounds', 0);
		const [body, claw] = [at('Body'), at('Claw.L')];
		pose('tend', 0);
		expect(at('Body').y).toBeLessThan(body.y - 0.06);
		expect(lowestOf(model, 'Claw.L')).toBeLessThan(0.75);
		expect(at('Claw.L').z).toBeGreaterThan(claw.z);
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

	it('limps where the Invid bleed: it sinks onto one leg, and hardly lifts that one (#3236)', () => {
		/** Its body's height through each half of a stride, and how high each foot gets. */
		const stride = (state: BodyState) => {
			const low = [Infinity, Infinity];
			const high = { L: 0, R: 0 };
			for (let k = 0; k < 1; k += 0.025) {
				pose(state, k);
				const half = k < 0.5 ? 0 : 1;
				low[half] = Math.min(low[half]!, at('Body').y);
				for (const side of FEET) high[side] = Math.max(high[side], sole(side).toeOff);
			}
			return { uneven: Math.abs(low[0]! - low[1]!), high };
		};
		const [limp, hurt] = [stride('limp'), stride('hurt')];
		expect(limp.uneven).toBeGreaterThan(0.06);
		expect(limp.high.R).toBeLessThan(limp.high.L - 0.015);
		// As badly hurt where they do not: both legs alike, as it always was.
		expect(hurt.uneven).toBeLessThan(0.01);
		expect(hurt.high.R).toBeCloseTo(hurt.high.L, 2);
	});

	it('is thrown back by a hit, hangs once it is hurt, and ends on the ground', () => {
		pose('rounds', 0);
		const well = at('Body');
		pose('hurt', 0);
		expect(at('Body').y).toBeLessThan(well.y - 0.05);
		pose('flinch');
		expect(at('Body').z).toBeLessThan(well.z - 0.1);
		expect(pose('down', 1)).toBe(true);
		expect(at('Body').y).toBeLessThan(well.y - 0.9);
		// Slumped on its claws and its folded legs, all on the ground: no lower, or they are through its shell (#3226).
		expect(lowestOf(model, 'Body')).toBeLessThan(0.7);
		expect(lowestOf(model, 'Claw.L')).toBeLessThan(0.05);
		expect(lowestOf(model, 'Shin.L')).toBeLessThan(0.15);
		for (const side of ['L', 'R'] as const) expect(at(`Foot.${side}`).y).toBeGreaterThan(0);
	});

	it('ends up under half as high as it stood, still in one piece (#4097)', () => {
		const top = () => highestOf(model, 'Shell');
		pose('rounds', 0);
		const well = top();
		pose('hurt', 0);
		expect(top()).toBeGreaterThan(well * 0.8);
		pose('down', 1);
		expect(top()).toBeLessThan(well * 0.45);
		expect(gaps(model)).toEqual([]);
		// The next to use this body stands as tall as ever.
		pose('rounds', 0);
		expect(top()).toBeCloseTo(well, 5);
	});
});

describe('its mood (#2909)', () => {
	it('is tending while core has it bent over a Flower of Life (#3228)', () => {
		const at: Scout = { ...stood, mind: { ...stood.mind, tends: true } };
		expect(moodOf(at)).toBe('tend');
		expect(moodOf({ ...at, alert: { ...at.alert, state: 'spotted' } })).toBe('chase');
		expect(BODIES).toContain('tend');
	});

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

	it('has a body waiting for each of a wave, so none is made as one first lands (#4134)', async () => {
		const { scene, view, shown } = await setup();
		const made = scene.meshes.length;
		expect(shown()).toEqual([]);
		const most = Math.max(...Array.from({ length: 60 }, (_, wave) => invidCount(wave)));
		view.frame(
			Array.from({ length: most }, (_, k) => ({ ...stood, id: k + 1 })),
			1,
			0
		);
		expect(shown()).toHaveLength(2 * most);
		expect(scene.meshes.length).toBe(made);
		view.dispose();
		expect(scene.meshes).toEqual([]);
	});

	it('is the model where core has it, between its steps, casting', async () => {
		const { scene, view, shown } = await setup();
		const moved: Scout = {
			...stood,
			position: { x: 2, y: 0, z: 4 },
			before: { position: { x: 0, y: 0, z: 0 }, heading: 0 }
		};
		view.frame([moved], 0.5, 0);
		expect(shown()).toHaveLength(2);
		const root = scene.transformNodes.find((n) => n.name === 'Invid Scout' && n.isEnabled(false))!;
		expect([root.position.x, root.position.z]).toEqual([1, 2]);
		expect(auditShadows(scene)).toEqual([]);
		view.dispose();
	});

	it('wears the damage core says it has, each its own, and is dull only once dead (#4097)', async () => {
		const { scene, view } = await setup();
		const hit = (id: number, left: number): Scout => ({ ...stood, id, health: { max: 6, left } });
		const shells = () =>
			scene.meshes.filter((m) => m.isEnabled() && m.name.endsWith('shell') && m.skeleton);
		const frame = (scouts: Scout[], clock: number) => view.frame(scouts, 1, clock);
		frame([hit(1, 6), hit(2, 5.5), hit(3, 2)], 0);
		const all = shells();
		expect(all).toHaveLength(3);
		// One paint between them, so no more is compiled or bound than before.
		expect(new Set(all.map((m) => m.material)).size).toBe(1);
		const worn = all.map((m) => harmOn(m)).sort((a, b) => a.worn - b.worn);
		expect(worn[0]!.worn).toBe(0);
		expect(worn[1]!.worn).toBeGreaterThan(0.2);
		expect(worn[2]!.worn).toBeGreaterThan(worn[1]!.worn + 0.3);
		expect(worn.map((w) => w.dull)).toEqual([0, 0, 0]);
		// Killed, it keeps it all as it lies there; a new one in its body is clean.
		for (let clock = 0; clock <= 2000; clock += 100) frame([dead(hit(3, 0))], clock);
		expect(harmOn(shells()[0]!)).toEqual(harmOf({ max: 6, left: 0 }, 3, 1));
		frame([hit(4, 6)], 2100);
		expect(harmOn(shells()[0]!)).toMatchObject({ worn: 0, dull: 0 });
		view.dispose();
	});

	it('hands on a growing ball at each notch while it is about to fire (#3895)', async () => {
		const { view } = await setup();
		view.frame([stood], 1, 0);
		expect(view.balls()).toEqual([]);
		const charging = (heldMs: number): Scout => ({
			...stood,
			discs: { gun: { heldMs, gone: 0 }, restMs: 0 }
		});
		view.frame([charging(DISCS.warnMs / 2)], 1, 16);
		expect(view.balls()).toEqual(notchesAt(stood).map((at) => ({ at, swell: 0.5 })));
		view.frame([dead(charging(DISCS.warnMs / 2))], 1, 32);
		expect(view.balls()).toEqual([]);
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
