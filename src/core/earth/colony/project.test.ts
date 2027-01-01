// What one Invid makes of a cue (#4052): how little of it, and nothing of who did it.
import { describe, expect, it } from 'vitest';
import { seeded } from '../../breach/random';
import { CHANNELS, type Channel, type Cue, type Payload } from './evidence';
import { project, type Refusal } from './project';
import type { Acuity, Place } from './senses';

const ALL: Acuity = {
	up: 0,
	eyes: { range: 70, cone: 60, near: 3 },
	pulse: { gain: 1, not: [], leave: [] },
	sound: { shots: null },
	shake: { range: Infinity, least: 0 },
	blind: 0
};
const BLIND: Acuity = { ...ALL, eyes: null };
const HERE = { x: 0, y: 0, z: 0 };
const placed = (clear: Place['clear']): Place => ({ clear, ground: () => 0 });
const yes = placed(() => true);
const no = placed(() => false);
const cue = (more: Partial<Cue> = {}): Cue => ({
	at: { x: 1, y: 0, z: 21 },
	...{ radius: 0, life: 0, echo: [] },
	channels: { flash: { strength: 1, reach: 60 }, sound: { strength: 0.5, reach: 60 } },
	...more
});

describe('what one Invid makes of it (#4052)', () => {
	it('is one thing however many ways it came, seen to a rough spot and heard to a rough direction', () => {
		const seen = project(cue(), HERE, 0, ALL, yes)!;
		expect(seen).toMatchObject({
			by: ['flash', 'sound'],
			where: { kind: 'patch', x: 0, z: 20, radius: 4 },
			age: 0
		});
		expect(seen.salience).toBeCloseTo(1 - Math.hypot(1, 21) / 60);
		const heard = project(cue(), HERE, 0, ALL, no)!;
		expect(heard).toMatchObject({ by: ['sound'], where: { kind: 'way', sector: 0 } });
		const moved = project(cue({ at: { x: 1.8, y: 0, z: 19.5 } }), HERE, 0, ALL, yes)!;
		expect(moved.where).toEqual(seen.where);
	});

	it('asks for no line to what is out of range, behind it, or not to be seen', () => {
		let asked = 0;
		const count = placed(() => ++asked > 0);
		const far = { at: { x: 0, y: 0, z: 71 }, channels: { sight: { strength: 1, reach: 200 } } };
		expect(project(cue(far), HERE, 0, ALL, count)).toBeNull();
		expect(project(cue(), HERE, Math.PI, ALL, count)!.by).toEqual(['sound']);
		expect(project(cue(), HERE, 0, BLIND, count)!.by).toEqual(['sound']);
		expect(asked).toBe(0);
		project(
			cue({ channels: { ...cue().channels, sight: { strength: 1, reach: 60 } } }),
			HERE,
			0,
			ALL,
			count
		);
		expect(asked).toBe(1);
	});

	it('once it is over is only what is left to see, however loud it was', () => {
		const smoke = cue({
			life: 9,
			channels: { ...cue().channels, sight: { strength: 0.6, reach: 60 } }
		});
		const late = project(smoke, HERE, 0, ALL, yes, 5, 0.5)!;
		expect(late).toMatchObject({ by: ['sight'], age: 5 });
		expect(late.salience).toBeCloseTo(0.3 * (1 - Math.hypot(1, 21) / 60));
		expect(project(smoke, HERE, 0, ALL, no, 5, 0.5)).toBeNull();
	});

	it('says when an older path has answered it, only by a way it came', () => {
		const told = cue({ echo: ['sound'] });
		expect(project(told, HERE, 0, ALL, yes)!.echo).toBe(true);
		expect(project(told, HERE, 0, { ...ALL, sound: null }, yes)).not.toHaveProperty('echo');
	});

	it('is plain through JSON, west and south of nothing too', () => {
		const at = { x: -1, y: 0, z: -1 };
		const got = project(cue({ at }), HERE, 0, ALL, yes);
		expect(JSON.parse(JSON.stringify(got))).toEqual(got);
	});

	it('says why each way came to nothing, and comes to the same whether or not it is asked (#4062)', () => {
		const p = { strength: 1, reach: 60 };
		const every = { sight: p, flash: p, pulse: p, sound: p, shake: p };
		const all = cue({ channels: every });
		type Said = Partial<Record<string, Refusal>>;
		const ask = (c: Cue, who: Acuity = ALL, place = yes, heading = 0, age = 0): Said => {
			const said: Said = {};
			const asked = project(c, HERE, heading, who, place, age, 1, (way, why) => (said[way] = why));
			expect(asked).toEqual(project(c, HERE, heading, who, place, age, 1));
			// Told or refused, and never both or neither.
			expect([...(asked?.by ?? []), ...Object.keys(said)].sort()).toEqual(
				Object.keys(c.channels).sort()
			);
			return said;
		};
		const none = 'no such sense';
		expect(ask(all)).toEqual({});
		expect(ask(all, { ...BLIND, pulse: null, sound: null, shake: null })).toEqual({
			...{ sight: none, flash: none, pulse: none, sound: none, shake: none }
		});
		expect(ask(all, ALL, no)).toEqual({ sight: 'hidden', flash: 'hidden' });
		expect(ask(all, ALL, yes, Math.PI)).toEqual({ sight: 'not in front', flash: 'not in front' });
		expect(ask(all, ALL, yes, 0, 3)).toEqual({
			...{ flash: 'over', pulse: 'over', sound: 'over', shake: 'over' }
		});
		expect(ask(all, { ...ALL, blind: 30 }).sound).toBe('too near');
		expect(ask(cue({ at: { x: 0, y: 5, z: 21 }, channels: every })).shake).toBe('in the air');
		const far = { ...ALL, eyes: { range: 9, cone: 60, near: 3 }, shake: { range: 9, least: 0 } };
		expect(ask(all, far)).toMatchObject({ sight: 'out of range', shake: 'out of range' });
		const faint = { ...p, reach: 9 };
		expect(ask(cue({ channels: { sight: faint, sound: faint, shake: faint } }))).toEqual({
			...{ sight: 'too faint', sound: 'too faint', shake: 'too faint' }
		});
		// Less than half a hundredth of it left.
		expect(ask(cue({ channels: { sound: { strength: 0.005, reach: 60 } } }))).toEqual({
			sound: 'too faint'
		});
		const cell = cue({ channels: { pulse: { ...p, of: 'cell' }, sound: p } });
		const royal: Acuity = {
			...ALL,
			sound: { shots: 90 },
			pulse: { gain: 1, not: ['cell'], leave: [] }
		};
		expect(ask(cell, royal)).toEqual({ pulse: 'not for it', sound: 'not for it' });
		const told: Acuity = { ...ALL, pulse: { gain: 1, not: [], leave: [cell.at] } };
		expect(ask(cell, told)).toEqual({ pulse: 'left alone' });
	});

	it('passes over what cannot reach one and nothing else: the same as weighing every way (#4066)', () => {
		const rnd = seeded(4066);
		const some = <T>(...of: readonly T[]): T => of[Math.floor(rnd() * of.length)]!;
		let [told, not] = [0, 0];
		for (let n = 0; n < 4000; n++) {
			const ways = CHANNELS.filter(() => rnd() < 0.5);
			const channels = Object.fromEntries(
				ways.map((c): [Channel, Payload] => {
					const of = c === 'pulse' || c === 'sound' ? some(undefined, 'shot', 'cell') : undefined;
					return [c, { strength: rnd(), reach: some(20, 60, 90), ...(of ? { of } : {}) }];
				})
			);
			// On whole metres straight ahead too, where a reach ends to the last bit.
			const at = { x: some(0, 60, rnd() * 120), y: some(0, 0, 8), z: some(0, 20, 90, rnd() * 120) };
			const c = cue({ at, channels, life: 9, radius: some(0, 3) });
			const who: Acuity = {
				up: some(0, 1.6),
				eyes: some(null, { range: some(60, 70), cone: some(60, 180), near: 3 }),
				pulse: some(null, { gain: some(1, 1.5), not: some([], ['cell']), leave: some([], [at]) }),
				sound: some(null, { shots: some(null, 45, 90) }),
				shake: some(null, { range: some(25, Infinity), least: some(0, 0.5) }),
				blind: some(0, 5)
			};
			const [age, left] = some([0, 1] as const, [4, 0.5] as const);
			// Asked why, it goes the long way round.
			const fixed = rnd() < 0.7 ? yes : no;
			const long = project(c, HERE, 0.5, who, fixed, age, left, () => undefined);
			expect(project(c, HERE, 0.5, who, fixed, age, left)).toEqual(long);
			if (long) told++;
			else not++;
		}
		expect(Math.min(told, not)).toBeGreaterThan(300);
	});
});
