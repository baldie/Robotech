// The Invid the Regis speaks through, as they are drawn (#3916): the sign over the one, and each kind's gesture, no piece through another.
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { enforcerAt } from '../../core/earth/enforcer';
import type { RegisLine } from '../../core/earth/regis';
import { scoutAt, type Scout } from '../../core/earth/scout';
import { townOf } from '../../core/earth/scout.checks';
import { soldierAt } from '../../core/earth/soldier';
import { trooperAt } from '../../core/earth/trooper';
import { auditShadows } from '../shadowPolicy';
import { amiss, enforcer } from './enforcer.checks';
import { createEnforcerRig, strike as strikeEnforcer } from './enforcerMoves';
import { liveAt as enforcerLive } from './enforcerLive';
import { armsOf, followSays, GESTURE, saysNothing } from './regisGesture';
import { createRegisView } from './regisView';
import { createScoutLegs } from './scoutLegs';
import { createScoutModel, loadScout, SCOUT_URL } from './scoutModel';
import { followScout, moveScout, settledOn } from './scoutMoves';
import { clashes as scoutClashes, gaps as scoutGaps } from './scoutParts.checks';
import { clashes, gaps } from './modelParts.checks';
import { trooper, trooperFile } from './shockTrooper.checks';
import { trooperMeetings, trooperPiece } from './shockTrooperParts.checks';
import { liveAt as trooperLive } from './shockTrooperLive';
import { strike as strikeTrooper } from './shockTrooperMoves';
import { follow as followSoldier, settledOn as settledSoldier } from './soldierView';

const { world } = townOf(5);
const spot = { x: 60, z: 0 };
const line = (who: number, ms: number): RegisLine => ({
	...{ who, moment: 'spotted', line: 0, at: { x: 0, y: 0, z: 0 } },
	...{ ms, lastsMs: 3000 }
});
/** One arm out, the other, and both between: every way she has them. */
const WAYS = Array.from({ length: 13 }, (_, n) =>
	armsOf({ k: Math.min(1, n / 3), ms: (n / 12) * 2 * GESTURE.beatMs })
);

describe('the gesture (#3916)', () => {
	it('comes on with her line and is over as the words are', () => {
		const says = saysNothing();
		const at = (ms: number) => {
			followSays(says, line(3, ms), 3, 50);
			return says.k;
		};
		for (let ms = 0; ms < 1000; ms += 50) at(ms);
		expect(says.k).toBe(1);
		for (let ms = 1000; ms < 3000; ms += 50) at(ms);
		expect(says.k).toBeLessThan(0.1);
		followSays(says, line(4, 1000), 3, 50);
		followSays(says, null, 3, 50);
		expect(says.k).toBe(0);
	});

	it('of a Soldier is its pointing arm, up and then down, again and again', () => {
		const s = soldierAt(world, spot, 0, 3);
		const m = settledSoldier(s);
		const seen = { up: 0, down: 0 };
		for (let ms = 0; ms < 2300; ms += 50) {
			followSoldier(m, s, 50, line(3, ms));
			seen.up = Math.max(seen.up, m.up);
			seen.down = Math.max(seen.down, m.down);
		}
		expect(seen).toEqual({ up: 1, down: 1 });
		for (let ms = 0; ms < 700; ms += 50) followSoldier(m, s, 50, null);
		expect([m.up, m.down]).toEqual([0, 0]);
	});

	it('of a Scout rears it up, its claws going out in turn, no piece through another', async () => {
		const scene = new Scene(new NullEngine());
		await loadInBabylon(`public${SCOUT_URL}`);
		const url = `data:;base64,${readFileSync(`public${SCOUT_URL}`).toString('base64')}`;
		const model = createScoutModel(scene, await loadScout(scene, url));
		const legs = createScoutLegs(model);
		const s = scoutAt(world, spot, 0, 3);
		const motion = settledOn(s);
		const wrong: string[] = [];
		for (let ms = 0; ms < 3000; ms += 100) {
			followScout(motion, s, 100, line(3, ms));
			moveScout(model, legs, s, motion, 1);
			for (const p of [...scoutClashes(model), ...scoutGaps(model)]) wrong.push(`${ms}: ${p}`);
			if (ms === 1000) expect(motion.mood.notice).toBeGreaterThan(0.95);
		}
		expect(wrong).toEqual([]);
		expect(WAYS.some((w) => w.L > 0.95) && WAYS.some((w) => w.R > 0.95)).toBe(true);
		scene.getEngine().dispose();
	});

	it('of a Shock Trooper holds an arm out, no piece through another', async () => {
		const { scene, file } = await trooperFile();
		const t = trooper(scene, file, true);
		const still = { out: 1, climbs: true, aim: 0, kick: 0, lit: 0, struck: 0, fallen: 0, look: 0 };
		const out = (says: { L: number; R: number }) =>
			trooperLive({ ...still, says }).arms.L.arm[0] - trooperLive(still).arms.L.arm[0];
		expect(out({ L: 1, R: 0 })).toBeLessThan(-0.4);
		for (const says of WAYS) {
			strikeTrooper(t.model, trooperLive({ ...still, says }), t.legs);
			t.model.root.computeWorldMatrix(true);
			for (const n of t.model.root.getChildTransformNodes(false)) n.computeWorldMatrix(true);
			const meetings = trooperMeetings(true);
			expect(clashes(t.model.meshes, meetings, trooperPiece)).toEqual([]);
			expect(gaps(t.model.meshes, meetings, trooperPiece)).toEqual([]);
		}
		scene.getEngine().dispose();
	});

	it('of an Enforcer lifts a forearm, no piece through another', async () => {
		const it1 = await enforcer();
		const rig = createEnforcerRig(it1.model);
		const still = {
			...{ tread: 0, ahead: 0, round: 0, aim: 0, point: { up: 6.5, ahead: 10 }, shove: 0 },
			...{ ports: [0, 0, 0] as const, chin: 0, bows: 0, struck: 0, look: 0 }
		};
		const fore = (says: { L: number; R: number }) =>
			enforcerLive({ ...still, says }).arms.L.fore[0] - enforcerLive(still).arms.L.fore[0];
		expect(fore({ L: 1, R: 0 })).toBeLessThan(-0.2);
		for (const says of WAYS) {
			strikeEnforcer(it1.model, enforcerLive({ ...still, says }), rig);
			it1.settle();
			expect(amiss(it1)).toEqual([]);
		}
		it1.scene.getEngine().dispose();
	});
});

it('one sign is over the Invid she is in, whichever it is, and none with her gone (#3916)', () => {
	const scene = new Scene(new NullEngine());
	const view = createRegisView(scene);
	const invid: Scout[] = [
		scoutAt(world, { x: 0, z: 0 }, 0, 1),
		soldierAt(world, { x: 40, z: 0 }, 0, 2),
		trooperAt(world, { x: 60, z: 0 }, 0, 3, true),
		enforcerAt(world, { x: 80, z: 0 }, 0, 4)
	];
	const signs = () => scene.meshes.filter((m) => m.name === 'Regis sign' && m.isEnabled(false));
	let clock = 0;
	const on = (said: RegisLine | null, ms: number) => {
		for (let t = 0; t < ms; t += 100) view.frame(invid, said, 1, (clock += 100));
	};
	on(null, 200);
	expect(signs()).toHaveLength(0);
	const heights = invid.map((s) => {
		on(line(s.id, 0), 500);
		const [sign, ...more] = signs();
		expect(more).toEqual([]);
		expect(sign).toBeDefined();
		expect(sign!.position.x).toBeCloseTo(s.position.x);
		return sign!.position.y - s.position.y;
	});
	const [scout, soldier, dug, giant] = heights as [number, number, number, number];
	expect(Math.min(scout, soldier)).toBeGreaterThan(2.3);
	expect(dug).toBeGreaterThan(4.8);
	expect(giant).toBeGreaterThan(9.7);
	expect(auditShadows(scene)).toEqual([]);
	on(null, 500);
	expect(signs()).toHaveLength(0);
	view.dispose();
	scene.getEngine().dispose();
});
