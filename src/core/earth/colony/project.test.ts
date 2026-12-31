// What one Invid makes of a cue (#4052): how little of it, and nothing of who did it.
import { describe, expect, it } from 'vitest';
import type { Cue } from './evidence';
import { project } from './project';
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
});
