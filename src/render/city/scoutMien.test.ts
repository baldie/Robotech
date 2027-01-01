// What a Scout shows of what is on its mind (#4061), on the baked model.
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import type { Expression } from '../../core/earth/colony/expression';
import type { Told } from '../../core/earth/invidOrders';
import { scoutBody, scoutShapes, type Scout } from '../../core/earth/scout';
import { townOf } from '../../core/earth/scout.checks';
import { STEP_MS } from '../../core/loop';
import { clipOf } from '../invidPoses/clips';
import { mindsOf } from '../invidPoses/poseStage';
import { clipTape, type PoseTape } from '../invidPoses/poseTape';
import { createScoutLegs, type ScoutLegs } from './scoutLegs';
import {
	EYE_MOST,
	eyeTo,
	followMien,
	GROOM,
	HOLDS,
	ONSET,
	plainMien,
	PROBE,
	ROOM,
	roomIn,
	TURN_MOST,
	type Mien,
	type Minds
} from './scoutMien';
import {
	createScoutModel,
	loadScout,
	SCOUT_JOINTS,
	SCOUT_URL,
	type ScoutJoint,
	type ScoutModel
} from './scoutModel';
import { followScout, moveScout, settledOn, type Motion } from './scoutMoves';
import { clashes, foremostOf, gaps, solesOf } from './scoutParts.checks';

const FILE = `public${SCOUT_URL}`;
const data = `data:;base64,${readFileSync(FILE).toString('base64')}`;
const engine = new NullEngine();
afterAll(() => engine.dispose());

const CURIOUS = [
	...['idle', 'curious', 'blocked', 'curiousroof', 'curiouslimp'],
	...['startle', 'wary', 'torn', 'lost', 'curiousclaw']
];
/** `word` played by `count` Scouts at the origin, facing +z; the first has id `ids` + 1. */
function tapeOf(word: string, { count = 1, ids = 0 } = {}): PoseTape {
	const { caste, clip } = clipOf(`scout:${word}`)!;
	const place = { x: 0, y: 0, z: 0, heading: 0, ids, count, walks: false };
	return clipTape(caste, clip, place);
}

let model: ScoutModel;
let legs: ScoutLegs;
let sole: ReturnType<typeof solesOf>;
beforeAll(async () => {
	await loadInBabylon(FILE);
	const scene = new Scene(engine);
	model = createScoutModel(scene, await loadScout(scene, data));
	legs = createScoutLegs(model);
	sole = solesOf(model);
});

interface Frame {
	readonly t: number;
	readonly s: Scout;
	readonly m: Motion;
	readonly e: Expression | null;
}
/** Plays `tape`'s first body as the view does, tick by tick. `minded` false: as a game that keeps no evidence. */
function play(tape: PoseTape, each: (f: Frame) => void, minded = true): void {
	let m: Motion | null = null;
	for (let t = 0; t <= tape.ticks; t++) {
		const now = tape.at(t);
		const s = now.invid[0]!;
		m ??= settledOn(s);
		followScout(m, s, STEP_MS, null, minded ? mindsOf(now) : null);
		each({ t, s, m, e: now.scoutMinds?.get(s.id)?.expression ?? null });
	}
}
/** `model` as it is for `f`, its feet over the origin. */
const put = ({ s, m }: Pick<Frame, 's' | 'm'>) => {
	model.root.position.setAll(0);
	moveScout(model, legs, s, m, 1);
};
const at = (joint: ScoutJoint): Vector3 => {
	model.root.computeWorldMatrix(true);
	for (const n of model.root.getChildTransformNodes(false)) n.computeWorldMatrix(true);
	return model.root
		.getChildTransformNodes(false)
		.find((n) => n.name === joint)!
		.getAbsolutePosition()
		.clone();
};
const shape = () =>
	SCOUT_JOINTS.map((j) => {
		const node = model.root.getChildTransformNodes(false).find((n) => n.name === j)!;
		const { x, y, z, w } = node.rotationQuaternion!;
		return [x, y, z, w, ...node.position.asArray()];
	});
/** The way its eye points on the map (radians, as a heading). */
const gaze = () => {
	at('Eye');
	const eye = model.root.getChildTransformNodes(false).find((n) => n.name === 'Eye')!;
	const { x, z } = Vector3.TransformNormal(new Vector3(0, 0, 1), eye.getWorldMatrix());
	return Math.atan2(x, z);
};
/** The largest `of` is over `word`, and the tick it is first past `least`. */
const most = (word: string, of: (m: Mien, f: Frame) => number) => {
	let top = 0;
	play(tapeOf(word), (f) => (top = Math.max(top, f.m.mien ? of(f.m.mien, f) : 0)));
	return top;
};

describe('a Scout with something on its mind (#4061)', () => {
	it('is drawn just as it was where no evidence is kept', () => {
		for (const word of ['patrol', 'windup', 'limp', 'curious']) {
			play(
				tapeOf(word),
				({ m }) => {
					expect(m.mien).toBeNull();
				},
				false
			);
		}
	});

	it('looks first, then cocks its shell, then loosens the claw it does not strike with', () => {
		const first: Partial<Record<keyof Mien, number>> = {};
		let onset = 0;
		play(tapeOf('curious'), ({ t, m, e }) => {
			if (e?.mood === 'quiet' && !onset) return;
			onset ||= t;
			for (const part of ['lit', 'cock', 'loose'] as const)
				if (first[part] === undefined && m.mien![part] > 0.3) first[part] = t - onset;
		});
		expect(first.lit!).toBeLessThan(ONSET.cock);
		expect(first.cock!).toBeGreaterThan(first.lit!);
		expect(first.loose!).toBeGreaterThan(first.cock!);
		// Which claw: id 1 strikes with its left, so its right.
		for (const [ids, spare, strikes] of [
			[0, 'Thumb.R', 'Thumb.L'],
			[1, 'Thumb.L', 'Thumb.R']
		] as const) {
			let up = 0;
			play(tapeOf('torn', { ids }), (f) => {
				if (f.t < 95 || f.t > 100) return;
				put(f);
				up = at(spare).y - at(strikes).y;
			});
			expect(up, spare).toBeGreaterThan(0.12);
		}
	});

	it('turns its eye to where the thing is, and no further than an eye goes', () => {
		for (const [bearing, sign] of [
			[0.5, 1],
			[-0.5, -1]
		] as const) {
			const s = tapeOf('patrol').at(0).invid[0]!;
			const e: Expression = { mood: 'uncertain', bearing, since: 40, confidence: 1 };
			const m = settledOn(s);
			for (let k = 0; k < 60; k++)
				followScout(m, s, STEP_MS, null, { expression: () => e, tick: () => 40 });
			put({ s, m });
			expect(gaze() * sign).toBeGreaterThan(0.45);
			expect(gaze() * sign).toBeLessThan(0.95);
		}
		let was = eyeTo(-Math.PI);
		expect(eyeTo(Math.PI)).toBeCloseTo(was, 6);
		for (let a = -Math.PI; a <= Math.PI; a += 0.02) {
			expect(Math.abs(eyeTo(a))).toBeLessThanOrEqual(EYE_MOST);
			expect(Math.abs(eyeTo(a) - was)).toBeLessThan(0.05);
			was = eyeTo(a);
		}
	});

	it('keeps every part inside its limits, and never jumps from one tick to the next', () => {
		for (const word of CURIOUS) {
			let was: Mien | null = null;
			play(tapeOf(word), ({ t, m }) => {
				const now = { ...m.mien! };
				for (const [part, v] of Object.entries(now) as [keyof Mien, number][]) {
					const [low, high] =
						part === 'eye'
							? [-EYE_MOST, EYE_MOST]
							: part === 'turn'
								? [-TURN_MOST, TURN_MOST]
								: [0, 1];
					expect(v, `${word} ${t} ${part}`).toBeGreaterThanOrEqual(low);
					expect(v, `${word} ${t} ${part}`).toBeLessThanOrEqual(high);
					if (was) expect(Math.abs(v - was[part]), `${word} ${t} ${part}`).toBeLessThan(0.4);
				}
				was = now;
			});
		}
	});

	it.each(CURIOUS)('%s: no piece passes through another or comes off it', (word) => {
		const seen: string[] = [];
		for (const ids of [0, 1]) {
			const faults = (minded: boolean) => {
				const all = new Map<number, string[]>();
				play(
					tapeOf(word, { ids }),
					(f) => {
						if (f.t % 6 || (!minded && !seenAt.has(f.t))) return;
						put(f);
						const found = [...clashes(model), ...gaps(model)];
						if (found.length) all.set(f.t, found);
					},
					minded
				);
				return all;
			};
			const seenAt = new Map<number, string[]>();
			for (const [t, found] of faults(true)) seenAt.set(t, found);
			// A limp alone grazes a thigh on its shell for a frame here and there: only what this adds is its own.
			const plain = seenAt.size ? faults(false) : seenAt;
			for (const [t, found] of seenAt)
				for (const pair of found)
					if (!plain.get(t)?.includes(pair)) seen.push(`${word} ${ids} ${t}: ${pair}`);
		}
		expect(seen).toEqual([]);
	});

	it('stands on both feet, flat and where they were, while its body moves over them', () => {
		for (const word of [
			'curious',
			'curiousroof',
			'curiouslimp',
			'startle',
			'torn',
			'lost',
			'idle'
		]) {
			let stood: Vector3[] | null = null;
			play(tapeOf(word), (f) => {
				const still = f.s.speed === 0 && f.m.run < 0.0005 && f.m.pivot < 0.0005;
				if (!still) return void (stood = null);
				put(f);
				const feet = (['L', 'R'] as const).map((side) => sole(side));
				for (const { toeOff, heelOff } of feet) {
					expect(Math.abs(toeOff), `${word} ${f.t}`).toBeLessThan(0.02);
					// Stood on its rounds with nothing on its mind, a heel is up 2.7 cm at the end of its eye's sweep.
					expect(Math.abs(heelOff), `${word} ${f.t}`).toBeLessThan(0.03);
				}
				const now = feet.flatMap(({ toe, heel }) => [toe, heel]);
				stood ??= now;
				now.forEach((p, k) =>
					expect(Vector3.Distance(p, stood![k]!), `${word} ${f.t}`).toBeLessThan(0.03)
				);
			});
		}
	});

	it('puts a claw out only once it is there, and takes it back before it goes', () => {
		play(tapeOf('curious'), ({ s, m, t }) => {
			const there = s.attention?.doing?.there;
			if (there === undefined) expect(m.mien!.probe, `${t}`).toBeLessThan(0.02);
		});
		expect(most('curious', (m) => m.probe)).toBeGreaterThan(0.8);
		expect(PROBE.up).toBeLessThan(90);
	});

	it('keeps its claw to itself with something solid before it, in a real town too', () => {
		expect(most('blocked', (m) => m.probe)).toBe(0);
		/** The furthest ahead either claw is drawn (m). */
		const reach = (word: string) => {
			let far = 0;
			play(tapeOf(word), (f) => {
				if (f.s.attention?.doing?.there === undefined) return;
				put(f);
				far = Math.max(far, foremostOf(model, 'Claw.R'));
			});
			return far;
		};
		expect(reach('blocked')).toBeLessThan(1.95);
		expect(reach('curious')).toBeGreaterThan(reach('blocked') + 0.2);
		expect(reach('curious')).toBeLessThan(ROOM.all);

		const { world } = townOf(5);
		const { parts } = world.layout.buildings.find((b) => !b.prefab && b.parts.length)!;
		const [{ x0, z0, z1 }] = parts as [(typeof parts)[number]];
		const s = tapeOf('patrol').at(0).invid[0]!;
		const by = (off: number) => ({
			...s,
			position: { x: x0 - off, y: 0, z: (z0 + z1) / 2 }
		});
		const room = roomIn(world);
		expect(room(by(1.8), Math.PI / 2)).toBeLessThan(ROOM.least);
		expect(room(by(1.8), Math.PI / 2)).toBeGreaterThan(1.5);
		expect(room(by(4), Math.PI / 2)).toBe(Infinity);
	});

	it('leans one way when curious and the other when hurt, and its limp still shows', () => {
		const lean = (word: string) => {
			const all: number[] = [];
			play(tapeOf(word), (f) => {
				if (f.t < 80 || f.t > 110) return;
				put(f);
				all.push(at('Arm.R').y - at('Arm.L').y);
			});
			return all.reduce((a, b) => a + b, 0) / all.length;
		};
		expect(lean('curious')).toBeGreaterThan(0.03);
		expect(lean('limp')).toBeLessThan(-0.03);
		expect(lean('curiouslimp')).toBeLessThan(-0.02);
		expect(HOLDS.cock * 0.3).toBeLessThan(0.14);
	});

	it('is a plain wind-up again well before the claw is up', () => {
		const minded: number[][][] = [];
		const plain: number[][][] = [];
		let raised = -1;
		const keep = (into: number[][][]) => (f: Frame) => {
			if (f.s.claw && raised < 0) raised = f.t;
			put(f);
			into.push(shape());
		};
		play(tapeOf('curiousclaw'), keep(minded));
		play(tapeOf('curiousclaw'), keep(plain), false);
		const apart = (t: number) =>
			Math.max(...minded[t]!.flatMap((j, k) => j.map((v, n) => Math.abs(v - plain[t]![k]![n]!))));
		expect(apart(raised - 20)).toBeGreaterThan(0.05);
		for (let t = raised; t < minded.length - 25; t++) expect(apart(t), `${t}`).toBeLessThan(0.01);
	});

	it('goes back to its rounds and leaves nothing behind', () => {
		for (const word of ['curious', 'startle', 'wary', 'torn', 'lost']) {
			let last: Mien | null = null;
			play(tapeOf(word), ({ m }) => (last = m.mien));
			const { eye: _eye, fix: _fix, ...rest } = last!;
			void [_eye, _fix];
			for (const [part, v] of Object.entries(rest))
				expect(Math.abs(v), `${word} ${part}`).toBeLessThan(0.03);
		}
	});

	it('looks to whoever calls it, then to the place, and about it with nobody to lead it (#4065)', () => {
		const s = tapeOf('patrol').at(0).invid[0]!;
		const minds: Minds = { expression: () => null, tick: () => 0 };
		const far = (x: number) => ({ x: s.position.x + x, y: 0, z: s.position.z + 10 });
		/** Its eye each tick of `phase`, told of `at`. */
		const eyes = (m: Motion, phase: Told['phase'], at: Told['at'], ticks: number, more = {}) =>
			Array.from({ length: ticks }, (_, t) => {
				const told: Told = { by: 9, rank: 1, phase, ms: t * STEP_MS, at, leave: [] };
				followScout(m, { ...s, told, ...more }, STEP_MS, null, minds);
				return { ...m.mien! };
			});
		const m = settledOn(s);
		const called = eyes(m, 'call', far(8), 60);
		expect(called.at(-1)!.eye).toBeCloseTo(EYE_MOST, 1);
		expect(called.at(-1)!.lit).toBeGreaterThan(0.9);
		const sent = eyes(m, 'go', far(-8), 120);
		expect(sent[45]!.eye).toBeCloseTo(-EYE_MOST, 1);
		// ...and it is on its way: its eye is the search's own again.
		expect(sent.at(-1)!.fix).toBeLessThan(0.05);
		const lost = eyes(m, 'lost', s.position, 78);
		const swept = lost.map((v) => v.eye);
		expect(Math.min(...swept)).toBeLessThan(-0.2);
		expect(Math.max(...swept)).toBeGreaterThan(0.2);
		expect(lost.at(-1)!.lit).toBeLessThan(0.4);

		// Its claw up, or somebody in sight, an order shows on it no more than it did.
		const sees = { alert: { ...s.alert, state: 'spotted', sees: true, at: far(0) } };
		for (const more of [sees, { claw: { phase: 'raise', ms: 10 } }])
			expect(eyes(settledOn(s), 'call', far(8), 60, more).at(-1)!.fix).toBeLessThan(0.05);
	});

	it('has sixteen each look about and wipe an eye in its own time', () => {
		const tape = tapeOf('idle', { count: 16, ids: 1000 });
		const miens = tape.at(0).invid.map(() => plainMien());
		const eyes: number[][] = [];
		const wiped = new Set<number>();
		for (let t = 0; t <= tape.ticks; t++) {
			const now = tape.at(t);
			now.invid.forEach((s, k) => {
				followMien(miens[k]!, s, STEP_MS, mindsOf(now));
				if (miens[k]!.groom > 0.5) wiped.add(k);
			});
			eyes.push(miens.map((m) => m.eye));
		}
		for (const t of [40, 80, 120]) {
			const sorted = [...eyes[t]!].sort((a, b) => a - b);
			expect(sorted.at(-1)! - sorted[0]!).toBeGreaterThan(0.2);
			expect(new Set(sorted.map((v) => v.toFixed(3))).size).toBeGreaterThan(12);
		}
		expect(wiped.size).toBeGreaterThan(4);
		expect(wiped.size).toBeLessThan(16);
		expect(GROOM.from + GROOM.ms).toBeLessThan(900);
	});

	it('is hit where it always was: no pose is any of core’s', () => {
		const boxes = (s: Scout) => JSON.stringify([scoutBody(s), scoutShapes(s)]);
		const tape = tapeOf('startle');
		play(tape, ({ s }) => {
			const { attention: _, ...bare } = s;
			void _;
			expect(boxes(s)).toBe(boxes(bare));
		});
	});
});
