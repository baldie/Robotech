import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { macrossCity } from '../city/levels';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { GLAUG_BOOSTERS } from '../mind/boosters';
import { REGULT } from '../mind/regult';
import { lookRotation } from '../mission/sequencer';
import type { Role } from '../waves/waves';
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import { ALERT, createAlert } from './alert';
import { cityRoam } from './cityRoam';
import type { Lead } from './lead';
import {
	ROAM,
	roamRules,
	roamWorld,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules
} from './roam';
import {
	SEARCH,
	SEARCH_MOVED,
	searchEnabled,
	searchGoal,
	searcherOf,
	stepSearch,
	type Search,
	type SearchInput
} from './search';

const layout = macrossCity(7);
const world = roamWorld(layout, cityWorld(layout));
/** With eyes and ears (#449), as the city runs. */
const rules: RoamRules = { ...roamRules(world, CITY_BEHAVIOUR, null, ALERT), learned: null };

describe('the search (#1150): lost you, a foe looks round the next corners', () => {
	it('is standard, and `?search=off` is its kill switch', () => {
		expect(searchEnabled('')).toBe(true);
		expect(searchEnabled('?search=off')).toBe(false);
		expect(roamRules(world).search).toBe(SEARCH);
		expect(cityRoam(world, CITY_BEHAVIOUR, '')!.search).toBe(SEARCH);
		expect(cityRoam(world, CITY_BEHAVIOUR, '?search=off')!.search).toBeNull();
	});

	it('gives each unit type its own: the Regult one corner by chance, the Glaug most, the boss between', () => {
		const g = SEARCH.tactical;
		const o = SEARCH.officer;
		const b = SEARCH.boss;
		expect(g.chance).toBeLessThan(1);
		expect(g.corners).toBeLessThan(b.corners);
		expect(b.corners).toBeLessThan(o.corners);
		expect(o.maxMs).toBeGreaterThan(b.maxMs);
		expect(searcherOf(SEARCH, undefined)).toBe(SEARCH.boss);
	});

	describe('stepSearch', () => {
		const lost: Vec3 = { x: 100, y: 0, z: 200 };
		const corner: Vec3 = { x: 100, y: 0, z: 340 };
		const base: SearchInput = {
			searcher: SEARCH.officer,
			was: 'spotted',
			now: 'heard',
			at: lost,
			world: false,
			there: false,
			next: () => corner,
			dtMs: STEP_MS,
			r: () => 0
		};
		const begun: Search = { from: lost, goal: null, left: SEARCH.officer.corners, ms: 0 };

		it('begins the step it loses you, at where it had you', () => {
			expect(stepSearch(undefined, base)).toEqual(begun);
			expect(searchGoal(begun)).toBe(lost);
			// Not on a sound it heard (no lead lost), nor a sound of the world.
			expect(stepSearch(undefined, { ...base, was: 'unaware' })).toBeUndefined();
			expect(stepSearch(undefined, { ...base, was: 'heard' })).toBeUndefined();
			expect(stepSearch(undefined, { ...base, world: true })).toBeUndefined();
		});

		it('the Regult searches only by its chance', () => {
			const g = { ...base, searcher: SEARCH.tactical };
			expect(stepSearch(undefined, { ...g, r: () => SEARCH.tactical.chance - 0.01 })).toBeDefined();
			expect(
				stepSearch(undefined, { ...g, r: () => SEARCH.tactical.chance + 0.01 })
			).toBeUndefined();
		});

		it('walks on from corner to corner, then is done', () => {
			let s: Search | undefined = begun;
			s = stepSearch(s, { ...base, now: 'heard' });
			expect(s!.goal).toBeNull();
			for (let k = SEARCH.officer.corners; k > 0; k--) {
				s = stepSearch(s, { ...base, now: 'unaware', there: true });
				expect(s!.goal).toBe(corner);
				expect(s!.left).toBe(k - 1);
				expect(searchGoal(s)).toBe(corner);
			}
			expect(stepSearch(s, { ...base, now: 'unaware', there: true })).toBeUndefined();
			// A dead end: no corner to go on to.
			expect(stepSearch(begun, { ...base, there: true, next: () => null })).toBeUndefined();
		});

		it('gives way to finding you again, to a new sound, and to time', () => {
			expect(stepSearch(begun, { ...base, now: 'spotted' })).toBeUndefined();
			const moved = { ...lost, x: lost.x + SEARCH_MOVED + 5 };
			expect(stepSearch(begun, { ...base, at: moved })).toBeUndefined();
			expect(stepSearch(begun, { ...base, world: true })).toBeUndefined();
			// The same lead, still searching.
			expect(stepSearch(begun, { ...base, at: { ...lost, x: lost.x + 5 } })).toBeDefined();
			expect(stepSearch({ ...begun, ms: SEARCH.officer.maxMs }, base)).toBeUndefined();
		});
	});

	describe('in the city', () => {
		const I = 8;
		const J = 4;
		const x = world.xs[I]!;
		const z0 = world.zs[J]!;
		/** Where it last had you: the intersection one up the street. */
		const had: Vec3 = { x, y: 8, z: world.zs[J + 1]! };
		/** You, far off and quiet: out of its sight and earshot. */
		const away: Quarry = { position: { x: x + 3000, y: 0, z: z0 }, afoot: true, forward: null };

		function foe(role: Role, r: RoamRules): Lead {
			const walks = role !== 'boss';
			const at = { x, y: walks ? REGULT.stand : ROAM.height.hunt, z: z0 - 20 };
			const made = startRoam(
				{
					travelled: 0,
					position: at,
					before: at,
					orientation: lookRotation({ x: 0, y: 0, z: 1 }),
					moving: true,
					health: createHealth(role === 'tactical' ? 'grunt' : 'heavy'),
					role,
					...(walks
						? {
								walker: {
									stand: REGULT.stand,
									grounded: true,
									stride: 0,
									hopMs: 0,
									...(role === 'officer' ? { boosters: GLAUG_BOOSTERS, hover: 1 } : {})
								}
							}
						: {})
				},
				r,
				3
			);
			return {
				...made,
				roam: {
					...made.roam!,
					node: { i: I, j: J },
					from: { i: I, j: J - 1 },
					joined: true,
					alert: {
						...createAlert(),
						state: 'spotted',
						at: had,
						unseenMs: ALERT.lostMs - STEP_MS
					}
				}
			};
		}

		/** How far past where it had you it went while it still had a lead, and while it searched. */
		function walk(role: Role, r: RoamRules, seconds: number) {
			let l = foe(role, r);
			let searched = false;
			let reached = false;
			let heardFarthest = 0;
			let searchFarthest = 0;
			for (let ms = 0; ms < seconds * 1000; ms += STEP_MS) {
				l = stepRoam(l, r, away, STEP_MS).lead;
				const fromHad = Math.hypot(l.position.x - had.x, l.position.z - had.z);
				if (fromHad < 15) reached = true;
				if (!reached) continue;
				if (l.roam!.alert!.state === 'heard') heardFarthest = Math.max(heardFarthest, fromHad);
				if (l.roam!.search) {
					searched = true;
					searchFarthest = Math.max(searchFarthest, fromHad);
				}
			}
			return { searched, reached, heardFarthest, searchFarthest, search: l.roam!.search };
		}

		it('a Glaug that lost you goes where it had you, then on round the next corners', () => {
			const on = walk('officer', rules, 30);
			expect(on.reached).toBe(true);
			expect(on.searched).toBe(true);
			// On past it while it still has the lead...
			expect(on.heardFarthest).toBeGreaterThan(50);
			// ...and more than a block on (the blocks here are 100 to 190 m).
			expect(on.searchFarthest).toBeGreaterThan(250);
			// Its corners looked round, the search is over: back about its sweep.
			expect(on.search).toBeUndefined();
		});

		it('off, it stands where it had you till it forgets', () => {
			const off = walk('officer', { ...rules, search: null }, 30);
			expect(off.reached).toBe(true);
			expect(off.searched).toBe(false);
			expect(off.heardFarthest).toBeLessThan(30);
		});
	});
});
