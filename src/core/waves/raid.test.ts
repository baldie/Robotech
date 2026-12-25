import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { wallBreach } from '../arrival/wall';
import { doorsWanted } from '../arrival/doors';
import { CITY, cityLayout } from '../city/layout';
import { roamWorld } from '../guide/roam';
import type { Lead } from '../guide/lead';
import {
	createRaid,
	pickHole,
	pickLanding,
	pickRaids,
	raidBlast,
	raidEntrySpot,
	raidView,
	shutterWanted,
	stepRaid,
	stepShutter,
	RAID
} from './raid';
import { dropFoe, stepDrop, stepWaves, WAVES, type Waves } from './waves';

const layout = cityLayout(7);
const doors = wallBreach(layout);
const world = roamWorld(layout, cityWorld(layout));
const hall = CITY;
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) =>
	Math.hypot(a.x - b.x, a.z - b.z);

describe('raids (#834): where a wave breaks in', () => {
	it('blasts each hole high in a wall, never the window wall, well away from the doors and every hole before', () => {
		for (let seed = 1; seed <= 40; seed++) {
			const first = pickHole(hall, doors, [], seed, 1);
			const second = pickHole(hall, doors, [first], seed, 2);
			for (const hole of [first, second]) {
				expect(hole.kind).toBe('wall');
				expect(hole.hole.x).toBeLessThan(hall.x1 - 1);
				expect(hole.hole.y + RAID.half.y).toBeCloseTo(hall.ceiling - RAID.under);
				expect(flat(hole.hole, doors.hole)).toBeGreaterThanOrEqual(RAID.apart);
				// On a wall's face, heading into the hold.
				const onEnd = hole.hole.x === hall.x0 && hole.heading.x === 1;
				const onSouth = hole.hole.z === hall.z0 && hole.heading.z === 1;
				const onNorth = hole.hole.z === hall.z1 && hole.heading.z === -1;
				expect(onEnd || onSouth || onNorth).toBe(true);
			}
			expect(flat(first.hole, second.hole)).toBeGreaterThanOrEqual(RAID.apart);
		}
	});

	it('is the same hole for the same run, and moves from run to run', () => {
		expect(pickHole(hall, doors, [], 9, 1)).toEqual(pickHole(hall, doors, [], 9, 1));
		const spots = new Set(
			Array.from({ length: 12 }, (_, s) => {
				const h = pickHole(hall, doors, [], s + 1, 1).hole;
				return `${Math.round(h.x)},${Math.round(h.z)}`;
			})
		);
		expect(spots.size).toBeGreaterThan(8);
	});
});

describe('raids (#834): where a wave lands', () => {
	const hole = pickHole(hall, doors, [], 3, 1);
	const player = { x: 0, y: 30, z: 0 };

	it('lands on a street crossing well away from the hole and the player, clear of depots and bays, a short spread apart', () => {
		for (let seed = 1; seed <= 30; seed++) {
			const avoid = [{ x: world.xs[3]!, y: 0, z: world.zs[2]! }];
			const to = pickLanding(world, hole.hole, player, avoid, seed, 1, 3, 200);
			expect(to).toHaveLength(3);
			const lead = to[0]!;
			expect(world.xs).toContain(lead.x);
			expect(world.zs).toContain(lead.z);
			const d = flat(lead, hole.hole);
			expect(d).toBeGreaterThanOrEqual(RAID.near);
			expect(d).toBeLessThanOrEqual(RAID.far);
			expect(flat(lead, player)).toBeGreaterThanOrEqual(RAID.player);
			expect(flat(lead, avoid[0]!)).toBeGreaterThanOrEqual(RAID.keepOff);
			for (const p of to) {
				expect(p.y).toBe(200);
				expect(flat(p, lead)).toBeLessThanOrEqual(RAID.spread * 2 + 1e-6);
			}
		}
	});

	it('keeps that far from every player, not the first alone (#3031)', () => {
		const all = [player, { x: 700, y: 0, z: 200 }, { x: -600, y: 0, z: -150 }];
		for (let seed = 1; seed <= 30; seed++) {
			const [lead] = pickLanding(world, hole.hole, all, [], seed, 1, 3, 200);
			for (const p of all) expect(flat(lead!, p)).toBeGreaterThanOrEqual(RAID.player);
		}
	});

	it('moves from run to run', () => {
		const spots = new Set(
			Array.from({ length: 12 }, (_, s) => {
				const p = pickLanding(world, hole.hole, player, [], s + 1, 1, 1, 200)[0]!;
				return `${p.x},${p.z}`;
			})
		);
		expect(spots.size).toBeGreaterThan(4);
	});

	it('sends the first wave’s intruder to a random far crossing, not the same one every run', () => {
		const from = { x: CITY.x0 + 400, y: 200, z: 0 };
		const seen = new Set<string>();
		for (let seed = 1; seed <= 12; seed++) {
			const at = raidEntrySpot(world, from, 1200, 150, seed)!;
			expect(Math.hypot(at.x - from.x, at.y - from.y, at.z - from.z)).toBeGreaterThanOrEqual(1200);
			seen.add(`${at.x},${at.z}`);
		}
		expect(seen.size).toBeGreaterThan(2);
		expect(raidEntrySpot(world, from, 1e6, 150, 1)).toBeNull();
	});
});

describe('raids (#834): through the hole, and the cutscene', () => {
	const hole = pickHole(hall, doors, [], 5, 1);
	const to = pickLanding(world, hole.hole, { x: 0, y: 0, z: 0 }, [], 5, 1, 3, 200);
	const raid = raidBlast(createRaid(5), hole, to[0]!);
	const quietEnd: Waves = { index: 0, phase: 'rumble', phaseMs: WAVES.rumbleMs, escorts: [] };
	const out = stepWaves(quietEnd, null, doors, 1000 / 60, WAVES, () => ({
		breach: hole,
		entry: { hole: 0, to, pace: RAID.pace },
		delayMs: RAID.blastMs
	}));
	const foes = [out.lead!, ...out.waves.escorts];

	it('brings the wave through its hole to its landing, never through the doors', () => {
		expect(out.events.breach).toBe(1);
		foes.forEach((foe, k) => {
			expect(foe.drop).toMatchObject({ hole: 0, pace: RAID.pace, to: to[k] });
			expect(foe.drop!.delayMs).toBe(RAID.blastMs + k * WAVES.staggerMs);
		});
		expect(doorsWanted(doors, null, { x: 0, y: 0, z: 0 }, foes)).toBe(false);
		expect(shutterWanted(raid.holes, 0, foes)).toBe(true);
	});

	it('shuts the shutter behind the last, holds the cutscene until they have landed, then gives the stick back', () => {
		let now: Lead[] = foes;
		let r = raid;
		let ms = 0;
		let shutAt: number | null = null;
		while (r.scene && ms < 20000) {
			now = now.map((f) => stepDrop(f, 1000 / 60, WAVES));
			r = stepRaid(r, now, 1000 / 60);
			ms += 1000 / 60;
			if (shutAt === null && !shutterWanted(r.holes, 0, now)) shutAt = ms;
		}
		expect(r.scene).toBeNull();
		expect(now.every((f) => !f.drop)).toBe(true);
		now.forEach((f, k) => expect(f.position).toEqual(to[k]));
		expect(shutAt).not.toBeNull();
		// About the issue's six to eight seconds; never past the cap.
		expect(ms).toBeGreaterThan(4000);
		expect(ms).toBeLessThan(RAID.maxMs);
		// The hole stays.
		expect(r.holes).toHaveLength(1);
	});

	it('never runs past its cap', () => {
		let r = raid;
		for (let i = 0; i < 2000 && r.scene; i++) r = stepRaid(r, foes, 1000 / 60);
		expect(r.scene).toBeNull();
	});

	it('watches the hole first, then follows the lead down', () => {
		const start = raidView(hole, to[0]!, foes[0]!.position, 0);
		expect(start.target).toEqual(hole.hole);
		expect(flat(start.eye, hole.hole)).toBeGreaterThan(300);
		const lead = { x: to[0]!.x, y: 260, z: to[0]!.z };
		const late = raidView(hole, to[0]!, lead, 5000);
		expect(late.target).toEqual(lead);
		expect(Math.hypot(late.eye.x - lead.x, late.eye.y - lead.y, late.eye.z - lead.z)).toBeLessThan(
			200
		);
		expect(late.eye.y).toBeGreaterThan(lead.y);
	});

	it('slams its shutter in well under a second', () => {
		expect(stepShutter(0, false, RAID.shutMs)).toBe(1);
		expect(RAID.shutMs).toBeLessThan(1000);
		expect(stepShutter(0.5, true, 16)).toBe(0);
	});
});

describe('raids (#834): the switch', () => {
	it('is on with no word in the link (#1082); `?raids=off` is the kill switch', () => {
		expect(pickRaids('')).toBe(true);
		expect(pickRaids('?raids=on')).toBe(true);
		expect(pickRaids('?raids=off')).toBe(false);
		expect(pickRaids('?raids=0')).toBe(false);
	});

	it('the doors’ wave is as it was', () => {
		const foe = dropFoe(WAVES.lineup[1]![0]!, 0, doors, 0, WAVES);
		expect(foe.drop!.hole).toBeUndefined();
		expect(foe.drop!.pace).toBeUndefined();
	});
});

describe('a full wave lands apart (#2010)', () => {
	const hole = pickHole(hall, doors, [], 5, 1);
	const minApart = (spots: readonly { x: number; z: number }[]) => {
		let least = Infinity;
		for (let i = 0; i < spots.length; i++)
			for (let j = i + 1; j < spots.length; j++)
				least = Math.min(least, flat(spots[i]!, spots[j]!));
		return least;
	};

	it("never lands two of an endless wave's eight on one spot, the boss's least of all", () => {
		for (let seed = 1; seed <= 20; seed++) {
			for (const count of [1, 3, 7, 8, 13, 20]) {
				const spots = pickLanding(world, hole.hole, { x: 0, y: 0, z: 0 }, [], seed, 4, count, 200);
				expect(spots).toHaveLength(count);
				if (count > 1) expect(minApart(spots)).toBeGreaterThanOrEqual(RAID.spread - 1e-6);
			}
		}
	});

	it('keeps them apart when no crossing has room for the whole wave to touch down', () => {
		const nowhere = () => false;
		const spots = pickLanding(
			world,
			hole.hole,
			{ x: 0, y: 0, z: 0 },
			[],
			3,
			4,
			8,
			200,
			RAID,
			nowhere
		);
		expect(minApart(spots)).toBeGreaterThanOrEqual(RAID.spread - 1e-6);
	});
});
