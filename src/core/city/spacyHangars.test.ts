/**
 * A U.N. Spacy hangar under every depot (#1771, David 2026-12-16: "Let's make
 * all 3 depots into the depo bunker combo"): each depot whose lot takes the
 * lift and the hall has its own, on one plan. A depot whose apron has no room
 * for the lift stays a plain bunker depot, and this test names each of those
 * in the five shot seeds. The instance is real volumes: the shaft and the hall
 * between its floor and its ceiling, never the depot's room over it, so the
 * rack and the store are not in it.
 */
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning } from '../collision/graze';
import { placeAt, placeWorld } from '../place/place';
import { bunkersOf } from './bunker';
import { citySim } from './simCity';
import { hangarMiss, inSpacyHangar, type SpacyHangar } from './spacyHangar';
import type { CityLayout, Rect } from './layout';

/** The shot seeds (tools/shot, tools/visual). */
const SEEDS = [1, 5, 6, 9, 10] as const;

const layouts = new Map<number, CityLayout>();
function layoutOf(seed: number): CityLayout {
	let l = layouts.get(seed);
	if (!l) {
		l = citySim(`?cityseed=${seed}`, seed, { lowPower: false, graze: defaultGrazeTuning }).layout;
		layouts.set(seed, l);
	}
	return l;
}
const hangarsOf = (l: CityLayout): readonly SpacyHangar[] => l.spacyHangars ?? [];

/**
 * The depots that take no hangar, by seed: their building and why. Each is an
 * apron with no room for even the smallest lift (12 m) clear of the
 * blockhouse and the room (`SPACY.pad`): their hall would have fitted.
 */
const MISSES: Readonly<Record<number, readonly { building: number; why: 'apron' | 'hall' }[]>> = {
	1: [{ building: 657, why: 'apron' }],
	5: [],
	6: [{ building: 60, why: 'apron' }],
	9: [],
	10: [{ building: 457, why: 'apron' }]
};

const meet = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
const mid = (r: Rect) => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 });

describe('a U.N. Spacy hangar under every depot (#1771)', () => {
	it(
		'every depot in the five shot seeds has its own, but the named few whose aprons cannot take a lift',
		{ timeout: 120_000 },
		() => {
			for (const seed of SEEDS) {
				const l = layoutOf(seed);
				const depots = bunkersOf(l);
				const hangars = hangarsOf(l);
				expect(depots.length, `seed ${seed}`).toBeGreaterThanOrEqual(3);
				// One a depot, in the depots' order.
				expect(
					hangars.map((h) => h.building),
					`seed ${seed}`
				).toEqual(
					depots.map((d) => d.building).filter((b) => !MISSES[seed]!.some((m) => m.building === b))
				);
				const missed = depots
					.filter((d) => !hangars.some((h) => h.building === d.building))
					.map((d) => ({ building: d.building, why: hangarMiss(l, d.building, d.bunker) }));
				expect(missed, `seed ${seed}`).toEqual(MISSES[seed]);
				// A depot with a hangar has no reason to miss one.
				for (const d of depots.filter((d) => hangars.some((h) => h.building === d.building)))
					expect(hangarMiss(l, d.building, d.bunker)).toBeNull();
			}
		}
	);

	it('the halls and the shafts never meet each other', { timeout: 120_000 }, () => {
		for (const seed of SEEDS) {
			const hangars = hangarsOf(layoutOf(seed));
			expect(hangars.length, `seed ${seed}: more than one hangar`).toBeGreaterThan(1);
			for (let i = 0; i < hangars.length; i++)
				for (let j = i + 1; j < hangars.length; j++) {
					const a = hangars[i]!,
						b = hangars[j]!;
					expect(meet(a.hall, b.hall), `seed ${seed}: halls ${a.building}, ${b.building}`).toBe(
						false
					);
					expect(meet(a.pad, b.hall) || meet(b.pad, a.hall), `seed ${seed}`).toBe(false);
				}
		}
	});

	it('the place lookup finds every hall, each its own depot’s hangar', { timeout: 120_000 }, () => {
		for (const seed of SEEDS) {
			const l = layoutOf(seed);
			const world = placeWorld(l);
			expect(hangarsOf(l).length, `seed ${seed}`).toBe(bunkersOf(l).length - MISSES[seed]!.length);
			for (const h of hangarsOf(l)) {
				// The hall's far half, off the shaft, a metre over its floor.
				const m = mid(h.hall),
					p = mid(h.pad);
				const at = { x: m.x + (m.x - p.x) * 0.5, y: h.floor + 1, z: m.z + (m.z - p.z) * 0.5 };
				const place = placeAt(world, at);
				expect(place.kind, `seed ${seed} hangar ${h.building}`).toBe('hangar');
				expect(place.building).toBe(h.building);
				expect(
					hangarsOf(l).some((k) => inSpacyHangar(k, at)),
					`seed ${seed}`
				).toBe(true);
			}
		}
	});

	it(
		'over the hall’s plan but above its ceiling, where a depot’s room can lie, is not the hangar; nor the rack or the store',
		{ timeout: 120_000 },
		() => {
			const h = hangarsOf(layoutOf(5))[0]!;
			const m = mid(h.hall),
				p = mid(h.pad);
			const off = { x: m.x + (m.x - p.x) * 0.5, z: m.z + (m.z - p.z) * 0.5 };
			// A bunker room's floor is 4.5 m down (BUNKER.depth), the hall's ceiling 6 m.
			expect(inSpacyHangar(h, { ...off, y: h.ground - 3.5 })).toBe(false);
			expect(inSpacyHangar(h, { ...off, y: h.ceiling - 1 })).toBe(true);
			expect(inSpacyHangar(h, { ...off, y: h.floor + 1 })).toBe(true);
			// The shaft, all the way down from under the street.
			expect(inSpacyHangar(h, { ...p, y: h.ground - 3.5 })).toBe(true);
			// The depots' rooms: their racks and their stores, though a hall may lie under one.
			for (const seed of SEEDS) {
				const l = layoutOf(seed);
				const world = placeWorld(l);
				for (const { building, bunker: b } of bunkersOf(l)) {
					const store = { ...mid(b.room), y: b.deep + 1 };
					const rack = { ...b.rack, y: b.deep + 1 };
					for (const at of [store, rack]) {
						for (const h of hangarsOf(l))
							expect(inSpacyHangar(h, at), `seed ${seed} depot ${building}`).toBe(false);
						expect(placeAt(world, at).kind, `seed ${seed} depot ${building}`).not.toBe('hangar');
					}
				}
			}
		}
	);
});

describe('a shut lift door is street (#1771)', () => {
	it('soles reckoned under the street over a shut door are not the hangar; with the deck away, they are', () => {
		const l = layoutOf(5);
		const world = placeWorld(l);
		for (const h of hangarsOf(l)) {
			// A Fighter flying low over the door: its pivot 3 m up, its stand height taken off.
			const low = { ...mid(h.pad), y: h.ground - 2 };
			expect(placeAt(world, low).kind).toBe('street');
			expect(placeAt(world, low, { deckDown: true, deckAt: h.building }).kind).toBe('hangar');
		}
	});
});
