// Who can sense what (#4058): each caste on both sides of every line, by made-up things
// that happen, then its eyes in the real town. No player anywhere: none is an argument.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../math';
import { at, townOf } from '../scout.checks';
import { enforcerAt } from '../enforcer';
import { royalAt } from '../royal';
import { scoutAt, type Scout } from '../scout';
import { soldierAt } from '../soldier';
import { trooperAt } from '../trooper';
import type { Channel, Cue, Payload } from './evidence';
import { project } from './project';
import { acuityOf, mediumOf, type Place, type Trials } from './senses';
import { stormHides } from '../storm';
import { STORM } from '../stormRing';
import type { RunRules } from '../../run';

const { world } = townOf(5);
const HERE = { x: 0, y: 0, z: 0 };
/** `s` at the origin, facing +z. */
const put = (s: Scout, more: Partial<Scout> = {}): Scout => ({
	...{ ...s, position: HERE, heading: 0 },
	...more
});
const SPOT = { x: 0, z: 0 };
const scout = put(scoutAt(world, SPOT, 0));
const soldier = put(soldierAt(world, SPOT, 0));
const buried = put(trooperAt(world, SPOT, 0));
const phase = (p: 'under' | 'swell' | 'climb' | 'up' | 'dig', sunk = 0): Scout => ({
	...buried,
	trooper: { ...buried.trooper!, phase: p, sunk }
});
const trooper = phase('up');
const enforcer = put(enforcerAt(world, SPOT, 0));
const pink = put(royalAt(world, SPOT, 0, 1, 0, 'pink'));
const green = put(royalAt(world, SPOT, 0, 1, 0, 'green'));
const wise: Scout = { ...pink, royal: { ...pink.royal!, wise: true } };
const flight = (sky = false) =>
	({ phase: 'air', ms: 0, ...(sky ? { sky: { leftMs: 1 } } : {}) }) as unknown as NonNullable<
		Scout['flight']
	>;

const OPEN: Place = { clear: () => true, ground: () => 0 };
const SHUT: Place = { ...OPEN, clear: () => false };
const cue = (to: Vec3, channels: Cue['channels'], radius = 0): Cue => ({
	...{ at: to, radius, channels, life: 0, echo: [] }
});
const FAR = 1e6;
/** As strong as can be, and never fainter for being further, so only the caste's own line tells. */
const one = (c: Channel, more: Partial<Payload> = {}) => ({
	[c]: { strength: 1, reach: FAR, ...more }
});
/** The ways `s` has it. */
const ways = (s: Scout, c: Cue, place = OPEN, trials: Trials = {}): readonly Channel[] => {
	const acuity = acuityOf(s, trials);
	return (acuity && project(c, s.position, s.heading, acuity, place)?.by) ?? [];
};
const ahead = (z: number, y = 0) => at(0, z, y);
/** `deg` round to the right, `d` off. */
const round = (deg: number, d = 40, y = 0) =>
	at(Math.sin((deg * Math.PI) / 180) * d, Math.cos((deg * Math.PI) / 180) * d, y);

describe('eyes', () => {
	it.each([
		// who, eye (m up), range, cone, all round inside
		['Scout', scout, 1.7, 70, 60, 3.5],
		['Soldier', soldier, 2.05, 95, 60, 4],
		['Shock Trooper, up', trooper, 3.5, 60, 65, 5],
		['Enforcer', enforcer, 7.5, 100, 50, null],
		['pink Royal', pink, 7.4, 150, 75, 9],
		['green Royal', green, 7.4, 80, 55, 7]
	] as const)(
		'%s: so far, so wide, and round behind only close by',
		(_, s, up, range, cone, near) => {
			for (const c of ['sight', 'flash'] as const) {
				const sees = (to: Vec3, place = OPEN) => ways(s, cue(to, one(c)), place).length > 0;
				expect(sees(ahead(range - 0.1, up))).toBe(true);
				expect(sees(ahead(range + 0.1, up))).toBe(false);
				for (const side of [1, -1]) {
					expect(sees(round(side * (cone - 1), 40, up))).toBe(true);
					expect(sees(round(side * (cone + 1), 40, up))).toBe(false);
				}
				if (near !== null) {
					expect(sees(ahead(-(near - 0.1), up))).toBe(true);
					expect(sees(ahead(-(near + 0.1), up))).toBe(false);
				}
				expect(sees(ahead(20, up), SHUT)).toBe(false);
			}
		}
	);

	it('look from its own height', () => {
		const from: number[] = [];
		const place: Place = { ...OPEN, clear: (eye) => from.push(eye.y) > 0 };
		const climbing = phase('climb', 1);
		const ducks: Scout = { ...soldier, soldier: { ...soldier.soldier!, duck: 1 } };
		for (const s of [scout, soldier, ducks, trooper, climbing, enforcer, pink])
			ways(s, cue(ahead(20), one('sight')), place);
		expect(from.map((y) => Number(y.toFixed(3)))).toEqual([1.7, 2.05, 1.75, 3.5, 2.5, 7.5, 7.4]);
		// Range is by the line of sight, height and all.
		expect(ways(scout, cue(ahead(60, 40), one('sight')))).toEqual([]);
	});

	it('are on the plant while a Scout tends one', () => {
		const tends: Scout = { ...scout, mind: { ...scout.mind, tends: true as never } };
		const sees = (s: Scout, deg: number, d?: number) =>
			ways(s, cue(round(deg, d, 1.7), one('sight'))).length > 0;
		expect([sees(tends, 31), sees(tends, 33), sees(scout, 33)]).toEqual([true, false, true]);
		expect([sees(tends, 180, 3), sees(scout, 180, 3)]).toEqual([false, true]);
	});
});

describe('a bang, and Protoculture (#4058)', () => {
	const noise = one('sound');
	const gun = one('sound', { of: 'shot', reach: 45 });
	const engine = one('pulse', { reach: 100 });
	const pulse = (of: 'shot' | 'cell' | 'plant') => one('pulse', { of, reach: 100 });

	it('a Scout hears nothing, on top of it or not', () => {
		for (const place of [OPEN, SHUT])
			for (const z of [0, 1, 30])
				for (const c of [noise, gun]) expect(ways(scout, cue(ahead(z), c), place)).toEqual([]);
		// One thing heard and felt is only felt.
		expect(ways(scout, cue(ahead(20), { ...gun, ...engine }), SHUT)).toEqual(['pulse']);
	});

	it('a Soldier makes nothing of pure Protoculture, and hears as far as a thing carries', () => {
		for (const c of [engine, pulse('shot'), pulse('cell'), pulse('plant')])
			expect(ways(soldier, cue(ahead(5), c))).toEqual([]);
		expect(ways(soldier, cue(ahead(44, 2.05), gun))).toEqual(['sound']);
		expect(ways(soldier, cue(ahead(46, 2.05), gun))).toEqual([]);
	});

	it('neither a Shock Trooper nor an Enforcer hears', () => {
		for (const s of [trooper, buried, enforcer])
			for (const c of [noise, gun]) expect(ways(s, cue(ahead(20), c))).toEqual([]);
	});

	it.each([
		// who, an engine felt this far, then whether: a gun's, a cell's, a torn plant's
		['Scout', scout, 100, true, true, true],
		['Shock Trooper, up', trooper, 100, true, true, false],
		['Enforcer', enforcer, 100, true, true, false],
		['pink Royal', pink, 200, false, true, true],
		['green Royal', green, 35, false, true, true],
		['a Royal that has been fooled', wise, 200, false, false, false]
	] as const)(
		'%s feels Protoculture of its own kinds, so far',
		(_, s, reach, shot, cell, plant) => {
			const up = acuityOf(s)!.up;
			expect(ways(s, cue(ahead(reach * 0.98, up), engine), SHUT)).toEqual(['pulse']);
			expect(ways(s, cue(ahead(reach * 1.01, up), engine), SHUT)).toEqual([]);
			const felt = (['shot', 'cell', 'plant'] as const).map(
				(of) => ways(s, cue(ahead(20, up), pulse(of)), SHUT).length > 0
			);
			expect(felt).toEqual([shot, cell, plant]);
		}
	);

	it('the two Royals hear a gun from their own distance whatever the gun, and no other noise', () => {
		for (const [s, hears] of [
			[pink, 320],
			[green, 60]
		] as const) {
			expect(ways(s, cue(ahead(hears * 0.98, 7.4), gun), SHUT)).toEqual(['sound']);
			expect(ways(s, cue(ahead(hears * 1.01, 7.4), gun), SHUT)).toEqual([]);
			expect(ways(s, cue(ahead(10), noise), SHUT)).toEqual([]);
		}
	});

	it('one told to leave a cell alone feels none there, and still feels an engine', () => {
		const told = { leave: [ahead(20)] } as unknown as NonNullable<Scout['told']>;
		for (const s of [scout, trooper, enforcer]) {
			const obeys = { ...s, told };
			expect(ways(obeys, cue(ahead(27), pulse('cell')))).toEqual([]);
			expect(ways(obeys, cue(ahead(29), pulse('cell')))).toEqual(['pulse']);
			expect(ways(obeys, cue(ahead(20), engine))).toEqual(['pulse']);
		}
	});

	it('an Enforcer makes nothing of what is right under it', () => {
		const all = { ...one('sight'), ...engine };
		expect(ways(enforcer, cue(ahead(4.4), all))).toEqual([]);
		expect(ways(enforcer, cue(ahead(4.6), all))).toEqual(['sight', 'pulse']);
	});
});

describe('the ground', () => {
	const shake = one('shake', { reach: 150 });
	const blast = { ...shake, ...one('flash'), ...one('sight'), ...one('sound'), ...one('pulse') };

	it('is all a buried Shock Trooper has: no flash, no sight, no Protoculture', () => {
		for (const s of [buried, phase('swell', 3)])
			expect(ways(s, cue(ahead(10), blast))).toEqual(['shake']);
		expect(ways(buried, cue(ahead(10), one('flash')))).toEqual([]);
		expect(ways(buried, cue(ahead(148), shake), SHUT)).toEqual(['shake']);
		expect(ways(buried, cue(ahead(151), shake), SHUT)).toEqual([]);
	});

	it('is nothing to it up on its feet, and it has no sense at all as it digs in', () => {
		expect(ways(trooper, cue(ahead(10), blast))).toEqual(['sight', 'flash', 'pulse']);
		expect(ways(phase('climb', 1), cue(ahead(10), blast))).toEqual(['sight', 'flash']);
		for (const s of [phase('climb', 3.6), phase('dig', 1)]) expect(acuityOf(s)).toBeNull();
	});

	it('is not shaken from the air, but is by what is as wide as it is high', () => {
		const felt = (y: number, radius = 0, ground = 0) =>
			ways(buried, cue(ahead(20, y), shake, radius), { ...OPEN, ground: () => ground }).length > 0;
		expect([felt(0.9), felt(1.1), felt(1.1, 1), felt(12)]).toEqual([true, false, true, false]);
		// By the ground it is over, not by the town's zero.
		expect([felt(12, 0, 11.5), felt(12, 0, 5)]).toEqual([true, false]);
	});

	it('is felt by nobody else, but by a Scout on its feet in the trial, hard and close', () => {
		const on = { scoutShake: true };
		const near = cue(ahead(10), shake);
		for (const s of [scout, soldier, enforcer, pink, green]) expect(ways(s, near)).toEqual([]);
		for (const s of [soldier, enforcer, pink, green, trooper])
			expect(ways(s, near, OPEN, on)).toEqual([]);
		expect(ways(scout, near, OPEN, on)).toEqual(['shake']);
		expect(ways({ ...scout, flight: flight() }, near, OPEN, on)).toEqual([]);
		expect(ways({ ...scout, roof: 3 }, near, OPEN, on)).toEqual([]);
		// 25 m, and half as strong as can be where it stands.
		const felt = (z: number, strength: number) =>
			ways(scout, cue(ahead(z), one('shake', { strength })), OPEN, on).length > 0;
		expect([felt(24.9, 1), felt(25.1, 1), felt(10, 0.51), felt(10, 0.49)]).toEqual([
			...[true, false],
			...[true, false]
		]);
		// It is still deaf.
		expect(ways(scout, cue(ahead(10), one('sound')), OPEN, on)).toEqual([]);
	});
});

describe('one that takes in nothing', () => {
	it('is down, coming down out of the sky, or off its feet', () => {
		for (const s of [scout, soldier, trooper, enforcer, pink, green]) {
			expect(acuityOf(s)).not.toBeNull();
			expect(acuityOf({ ...s, health: { ...s.health, left: 0 } })).toBeNull();
			expect(acuityOf({ ...s, flight: flight(true) })).toBeNull();
			expect(acuityOf({ ...s, knocked: { vx: 1, vz: 0, ms: 9 } })).toBeNull();
		}
	});
});

describe('how much of it one is given', () => {
	const given = (s: Scout, c: Cue, place = OPEN) =>
		project(c, s.position, s.heading, acuityOf(s)!, place);

	it('is a spot by eye, a rougher one by Protoculture, and only a way by ear or by the ground', () => {
		const spot = at(9, 21);
		const where = (s: Scout, c: Channel, place = OPEN) => given(s, cue(spot, one(c)), place)!.where;
		expect(where(scout, 'sight')).toEqual({ kind: 'patch', x: 8, z: 20, radius: 4 });
		expect(where(scout, 'pulse', SHUT)).toEqual({ kind: 'patch', x: 8, z: 24, radius: 8 });
		expect(where(soldier, 'sound', SHUT)).toEqual({ kind: 'way', sector: 1 });
		expect(where(buried, 'shake')).toEqual({ kind: 'way', sector: 1 });
	});

	it('is less where a wall is in the way of the flash and not of the bang', () => {
		const blast = cue(ahead(20), { ...one('flash'), ...one('sound') });
		expect(given(soldier, blast)).toMatchObject({
			by: ['flash', 'sound'],
			where: { kind: 'patch' }
		});
		expect(given(soldier, blast, SHUT)).toMatchObject({ by: ['sound'], where: { kind: 'way' } });
	});
});

describe('eyes in the real town', () => {
	const rules = (storm = false) =>
		({ scouts: { world }, ...(storm ? { storm: { stormHides } } : {}) }) as unknown as RunRules;
	const clear = (s: Scout, eye: Vec3, to: Vec3, storm = false) =>
		mediumOf(s, rules(storm)).clear(eye, to);
	const { glazing, buildings } = world.sight;
	/** Every pane of a house that has one, its middle, and out from it. */
	const panes = glazing!.flatMap((parts) =>
		parts.flatMap((g) =>
			(g.panes ?? []).map((p) => ({
				holed: !!g.open,
				mid: at((p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2, (p.y0 + p.y1) / 2),
				out: p.out
			}))
		)
	);
	const off = ({ mid, out }: (typeof panes)[number], d: number, along = 0): Vec3 =>
		at(mid.x + out[0] * d + out[1] * along, mid.z + out[1] * d + out[0] * along, mid.y);

	it('go in at a window, and not through the wall by it', () => {
		// But for a house with a hole in its roof, which is another way in.
		const whole = panes.filter((p) => !p.holed);
		const looked = whole.map((p) => [
			clear(scout, off(p, 3), off(p, -1)),
			// The same spot from as far out, but from so high that the wall over the window is in the way.
			clear(scout, { ...off(p, 3), y: p.mid.y + 10 }, off(p, -1))
		]);
		expect(looked.length).toBeGreaterThan(10);
		// Something stands in front of a few.
		expect(looked.filter(([into]) => into).length).toBeGreaterThan(looked.length * 0.7);
		expect(looked.filter(([, through]) => through)).toEqual([]);
	});

	it('see a mark on the near face of a wall, and not one on the far side', () => {
		let seen = 0;
		let tall = 0;
		buildings.forEach((b) => {
			const { center: c, half: h } = b.boxes[0]!;
			const face = (d: number, y: number) => at(c.x + h.x + d, c.z, y);
			if (clear(scout, face(6, 1), face(0, 1))) seen++;
			if (h.y < 4) return;
			tall++;
			// Up a storey as it goes: a window each side would not do, there is a floor between.
			expect(clear(scout, face(1, 1), at(c.x - h.x - 1, c.z, 7))).toBe(false);
		});
		expect(tall).toBeGreaterThan(5);
		expect(seen).toBeGreaterThan(buildings.length * 0.5);
	});

	it('do not carry through the dust, where there is any', () => {
		const deep = (d: number) => at(0, -(STORM.blind + 400) - d, 3);
		expect(clear(scout, deep(0), deep(60), true)).toBe(false);
	});

	it('hunting where it could peek, a Scout looks in at no window without its light', () => {
		const p = panes.find((q) => clear(scout, off(q, 3), off(q, -1)))!;
		const peeks = { ...world, peek: { inside: () => ({}) as never } };
		const place = (s: Scout) => mediumOf(s, { scouts: { world: peeks } } as unknown as RunRules);
		const hunts: Scout = { ...scout, alert: { ...scout.alert, state: 'heard' } };
		expect(place(scout).clear(off(p, 3), off(p, -1))).toBe(true);
		expect(place(hunts).clear(off(p, 3), off(p, -1))).toBe(false);
		expect(place(hunts).clear(off(p, 3), off(p, 1))).toBe(true);
	});
});
