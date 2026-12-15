import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../experiments';
import { createInteriors, type Interior } from './interior';
import { itemSize } from './kits';
import { macrossCity } from './levels';
import { furnishOfficeFloor, overlaps, planOfficeFloor, siteOf, type Footprint } from './office';
import type { Placement } from './dressing';
import {
	pickTvs,
	setTvsLeftOn,
	TV_DEATH,
	TV_EXTRA_CHANCE,
	TV_ITEM,
	TV_SCREEN,
	TV_STAND,
	tvPhase,
	tvScreens,
	tvsLeftOn
} from './tvs';
import { countTvs, type TvSample } from './tvs.checks';
import { obstacle, walkable } from './walkable.checks';

// The grid city office.test.ts samples, with the same spread of buildings.
const city = macrossCity(5, { avenue: false, hull: false });
const SAMPLE = [0, 1, 2, 50, 120, 361, 373, 500, 768];
const FLOORS = 6;

/**
 * How common TVs are (#1139): a small seeded sample, and its TVs before
 * #1139, all in break rooms (measured once, with the extras off). The sweep
 * (tvs.sweep.test.ts) holds the same over many cities. 231 until every
 * high-rise took a double-height lobby (#1095): the storey it leaves out had
 * break rooms. 217 until a shop's street floor became its own behind its signs
 * (#1487): two break rooms there are the shop's floor now. 281 (every 40th building, not 60) once the count
 * skips the shipped city's homes (#1290, #1485), whose flats place no office TVs.
 */
const COMMON: TvSample = { seeds: [2, 4, 6, 8], stride: 40 };
const COMMON_BEFORE = 281;

describe('TVs left on (#1059)', () => {
	it('is on, standard (#1139), unless the link says `?tvs=off`', () => {
		expect(pickTvs('')).toBe(true);
		expect(pickTvs('?tvs=on')).toBe(true);
		expect(pickTvs('?tvs=off')).toBe(false);
		expect(pickTvs('?tvs=0')).toBe(false);
		expect(tvsLeftOn()).toBe(true);
	});

	it('is no longer an experiment in the menu', () => {
		expect(EXPERIMENTS.some((e) => e.param === 'tvs')).toBe(false);
	});

	it('places no TV in the offices while it is switched off', () => {
		setTvsLeftOn(false);
		try {
			const interiors = createInteriors(city, 64);
			for (const id of SAMPLE.slice(0, 4)) {
				const inside = interiors.interiorFor(id);
				for (let k = 0; k < Math.min(inside.floors.length, FLOORS); k++)
					expect(furnishOfficeFloor(inside, k).some((p) => p.item === TV_ITEM)).toBe(false);
			}
		} finally {
			setTvsLeftOn(true);
		}
	});

	it('is 1.5x as common as the break rooms alone, which keep theirs, one TV to a room (#1139)', () => {
		expect(TV_EXTRA_CHANCE).toBeGreaterThan(0);
		const { total, inBreakRooms, doubled } = countTvs(COMMON);
		expect(inBreakRooms).toBe(COMMON_BEFORE);
		expect(total / COMMON_BEFORE).toBeGreaterThanOrEqual(1.4);
		expect(total / COMMON_BEFORE).toBeLessThanOrEqual(1.6);
		expect(doubled).toEqual([]);
	});

	it('lights the card on the glass, square to the set, facing out of it', () => {
		const tv: Placement = {
			item: TV_ITEM,
			x: 10,
			y: 2,
			z: -4,
			yaw: Math.PI / 2,
			scale: 1,
			prop: -1
		};
		const [s] = tvScreens([tv, { ...tv, item: TV_STAND }]);
		expect(tvScreens([tv, { ...tv, item: TV_STAND }])).toHaveLength(1);
		// Facing +x: the glass 3.6 cm out along x from the set's middle.
		expect(s!.x).toBeCloseTo(10 + TV_SCREEN.z, 6);
		expect(s!.z).toBeCloseTo(-4, 6);
		expect(s!.y).toBeCloseTo(2 + (TV_SCREEN.y0 + TV_SCREEN.y1) / 2, 6);
		// Inside the set's bezel.
		const [w, h, d] = itemSize(TV_ITEM);
		expect(s!.width).toBeLessThan(w);
		expect(TV_SCREEN.y1).toBeLessThan(h);
		expect(TV_SCREEN.z).toBeLessThan(d / 2);
	});

	it('rolls, shows static, then goes dark when the power dies', () => {
		expect(tvPhase(null)).toBe('on');
		expect(tvPhase(-1)).toBe('on');
		expect(tvPhase(0)).toBe('roll');
		expect(tvPhase(TV_DEATH.roll + 0.01)).toBe('static');
		expect(tvPhase(TV_DEATH.roll + TV_DEATH.static + 0.01)).toBe('dark');
		expect(TV_DEATH.static).toBeCloseTo(0.6, 6);
	});

	describe('switched on', () => {
		beforeAll(() => setTvsLeftOn(true));
		afterAll(() => setTvsLeftOn(true));
		// Its own interiors: floors are cached per building, planned with the switch as it is.
		const interiors = createInteriors(city, 64);
		const off = createInteriors(city, 64);
		const floors: { id: number; k: number; inside: Interior }[] = [];
		for (const id of SAMPLE) {
			const inside = interiors.interiorFor(id);
			for (let k = 0; k < Math.min(inside.floors.length, FLOORS); k++)
				floors.push({ id, k, inside });
		}

		it('leaves the rest of every floor as it was, and adds only TVs on sideboards', () => {
			let tvs = 0;
			for (const { id, k, inside } of floors) {
				const before = (() => {
					setTvsLeftOn(false);
					try {
						return furnishOfficeFloor(off.interiorFor(id), k);
					} finally {
						setTvsLeftOn(true);
					}
				})();
				const after = furnishOfficeFloor(inside, k);
				expect(after.slice(0, before.length)).toEqual(before);
				const added = after.slice(before.length);
				expect(added.length % 2).toBe(0);
				for (let i = 0; i < added.length; i += 2) {
					const [stand, tv] = [added[i]!, added[i + 1]!];
					expect(stand.item).toBe(TV_STAND);
					expect(tv.item).toBe(TV_ITEM);
					// On its top, facing the same way, within its width and depth.
					expect(tv.y).toBeCloseTo(stand.y + itemSize(TV_STAND)[1], 6);
					expect(tv.yaw).toBe(stand.yaw);
					expect(Math.hypot(tv.x - stand.x, tv.z - stand.z)).toBeLessThan(
						itemSize(TV_STAND)[2] / 2
					);
					tvs++;
				}
			}
			// Break rooms are a few rooms in fourteen: some of the sample has one.
			expect(tvs).toBeGreaterThan(0);
		});

		it.each([
			['every room a break room', 'break' as const],
			['the floors as planned, the extra TVs too (#1139)', undefined]
		])(
			'puts one TV to a room, clear of the doorways and the rest, the floor still walkable: %s',
			(_, use) => {
				let checked = 0;
				for (const { id, k, inside } of floors) {
					const floor = inside.floors[k]!;
					const site = siteOf(inside, floor);
					const { placements } = planOfficeFloor(inside, k, use);
					const stands = placements.filter((p) => p.item === TV_STAND);
					const rooms = stands.map((p) => site.roomOf([p.x, p.z]));
					expect(new Set(rooms).size, `${id}/${k}`).toBe(rooms.length);
					const foot = (p: Placement): Footprint => {
						const [w, , d] = itemSize(p.item);
						return {
							c: [p.x, p.z],
							u: [Math.cos(p.yaw), -Math.sin(p.yaw)],
							hw: (w * p.scale) / 2,
							hd: (d * p.scale) / 2
						};
					};
					for (const s of stands) {
						// Out of the doorways' and the stair door's keep-clear discs.
						for (const d of site.discs)
							expect(Math.hypot(s.x - d.c[0], s.z - d.c[1]), `${id}/${k} disc`).toBeGreaterThan(
								d.r
							);
						for (const p of placements) {
							if (p === s || p.item === TV_ITEM || p.item.startsWith('office/wall-')) continue;
							expect(overlaps(foot(p), foot(s)), `${id}/${k} ${p.item}`).toBe(false);
						}
						checked++;
					}
					if (!stands.length) continue;
					// Every doorway the floor reached without them, it still reaches.
					const bare = walkable(
						inside,
						k,
						placements.filter((p) => p.item !== TV_STAND && obstacle(p, floor))
					);
					const full = walkable(inside, k, placements);
					const start = inside.stair.door;
					const bareSeen = bare.reach(bare.near(start));
					const fullSeen = full.reach(full.near(start));
					let lost = 0;
					bareSeen.forEach((v, i) => {
						if (v && !fullSeen[i]) lost++;
					});
					// Only the cells under the sideboards and their reach are lost.
					expect(lost, `${id}/${k}`).toBeLessThan(stands.length * 40);
				}
				expect(checked).toBeGreaterThan(5);
			}
		);
	});
});
