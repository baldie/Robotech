import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { EXPERIMENTS } from '../experiments';
import { breakKindOf, UNBREAKABLE } from './breakables';
import { dressCity } from './dressing';
import { isTreeItem, itemSize, KIT_IDS, SEALED_KITS, type ItemRef } from './kits';
import { landmarkPlaces, LANDMARK_SPACING } from './landmarks';
import { withOldProps } from './layout';
import { macrossCity } from './levels';
import { pickProps } from './pick';
import {
	ACCENT_TREES,
	isLampItem,
	itemsOf,
	LAMP_ITEMS,
	LANDMARK_ITEMS,
	LANTERN_ITEMS,
	OLD_PROPS,
	PROP_ROLES,
	propFor,
	UTILITY_POLE_ITEM
} from './streetProps';
import { characterAt, STREET_CHARACTERS, streetCharacter, streetCharacters } from './streets';

const city = macrossCity(5);

/** Every item the street props can put down, the old ones included. */
const ALL: readonly ItemRef[] = [
	...new Set([
		...PROP_ROLES.flatMap(itemsOf),
		...Object.values(OLD_PROPS),
		...ACCENT_TREES,
		...LANDMARK_ITEMS
	])
];

describe('a street’s character (#1045)', () => {
	it('gives every street one of the three, downtown for any with a median', () => {
		const all = streetCharacters(city);
		expect(all).toHaveLength(city.streets.length);
		city.streets.forEach((s, i) => {
			expect(STREET_CHARACTERS).toContain(all[i]);
			expect(streetCharacter(city, s)).toBe(all[i]);
			if (s.median > 0) expect(all[i]).toBe('downtown');
		});
	});

	it('has all three in a city, none of them most of it', () => {
		const all = streetCharacters(city);
		for (const c of STREET_CHARACTERS) {
			const share = all.filter((x) => x === c).length / all.length;
			expect(share, c).toBeGreaterThan(0.1);
			expect(share, c).toBeLessThan(0.7);
		}
	});

	it('reads a street’s character at a spot on its pavement, mid-block', () => {
		const all = streetCharacters(city);
		let same = 0,
			n = 0;
		city.streets.forEach((s, i) => {
			if (s.median > 0) return;
			const mid = (s.from + s.to) / 2;
			const side = s.at + s.width / 2 + 1;
			const [x, z] = s.axis === 'x' ? [mid, side] : [side, mid];
			n++;
			if (characterAt(city, x, z) === all[i]) same++;
		});
		// The avenue's pavement (downtown) can reach a short street's middle.
		expect(same / n).toBeGreaterThan(0.85);
	});
});

describe('the street props by character (#1045)', () => {
	it('has an item in the kits for every role on every street, and the old one for each', () => {
		const rnd = seeded(7);
		for (const role of PROP_ROLES) {
			expect(itemSize(OLD_PROPS[role]), role).toBeDefined();
			for (const c of STREET_CHARACTERS)
				for (let k = 0; k < 20; k++) {
					const item = propFor(role, c, rnd);
					expect(itemSize(item), `${role} ${c}`).toBeDefined();
					expect(itemsOf(role)).toContain(item);
				}
		}
	});

	it('draws from the stream only where a role has a choice', () => {
		for (const role of PROP_ROLES)
			for (const c of STREET_CHARACTERS) {
				let draws = 0;
				const counting = () => (draws++, 0.5);
				propFor(role, c, counting);
				const choices = new Set(
					Array.from({ length: 50 }, (_, k) => propFor(role, c, () => k / 50))
				);
				expect(draws, `${role} ${c}`).toBe(choices.size > 1 ? 1 : 0);
			}
	});

	it('gives every item a way to break, or a line on why it stands', () => {
		const neither = ALL.filter((i) => breakKindOf(i) === null && !UNBREAKABLE[i]);
		expect(neither).toEqual([]);
		// And none is both.
		expect(ALL.filter((i) => breakKindOf(i) !== null && UNBREAKABLE[i])).toEqual([]);
	});

	it('makes every lamp and the utility pole poles, findable by name (#1055)', () => {
		for (const item of [...LAMP_ITEMS, UTILITY_POLE_ITEM]) {
			expect(breakKindOf(item), item).toBe('pole');
			expect(itemSize(item), item).toBeDefined();
		}
		// The lanterns hang under the awnings, out of reach: they swing, never topple (#1056).
		for (const item of LANTERN_ITEMS) {
			expect(breakKindOf(item), item).toBeNull();
			expect(UNBREAKABLE[item], item).toBeDefined();
			expect(itemSize(item), item).toBeDefined();
		}
		expect(isLampItem(UTILITY_POLE_ITEM)).toBe(true);
		expect(isLampItem('jsprops/lantern')).toBe(false);
	});

	it('bakes the three kits private, sealed and in the item tables', () => {
		for (const id of ['megaprops', 'jsprops', 'rcprops'] as const) {
			expect(KIT_IDS).toContain(id);
			expect(SEALED_KITS).toContain(id);
		}
		for (const item of ALL) expect(itemSize(item), item).toBeDefined();
	});
});

describe('the accent trees and the landmarks, dressed (#1045)', () => {
	const dressed = dressCity(city, { lowPower: false });
	const old = dressCity(withOldProps(city), { lowPower: false });

	it('plants accent trees, a share of the trees, that fall, burn and char as trees', () => {
		const trees = dressed.filter((p) => breakKindOf(p.item) === 'tree');
		const accents = trees.filter((p) => ACCENT_TREES.includes(p.item));
		expect(accents.length).toBeGreaterThan(10);
		expect(accents.length).toBeLessThan(trees.length / 3);
		for (const item of ACCENT_TREES) {
			expect(breakKindOf(item)).toBe('tree');
			expect(isTreeItem(item)).toBe(true);
			expect(isTreeItem(`${item}.far`)).toBe(true);
		}
	});

	it('never plants the dark orange maple (#1245): the other trees stay', () => {
		expect(dressed.some((p) => p.item.startsWith('jsprops/maple'))).toBe(false);
		expect(ACCENT_TREES).toEqual(['jsprops/sakura', 'jsprops/niwaki']);
	});

	it('stands one landmark at most per place, each far from the next', () => {
		const marks = dressed.filter((p) => LANDMARK_ITEMS.includes(p.item));
		expect(marks.length).toBeGreaterThan(0);
		const places = landmarkPlaces(city);
		expect(marks.length).toBeLessThanOrEqual(places.length);
		for (const place of places) {
			const a = place.area;
			const inside = marks.filter((m) => m.x >= a.x0 && m.x <= a.x1 && m.z >= a.z0 && m.z <= a.z1);
			expect(inside.length).toBeLessThanOrEqual(1);
		}
		for (const m of marks)
			for (const n of marks)
				if (m !== n) expect(Math.hypot(m.x - n.x, m.z - n.z)).toBeGreaterThan(LANDMARK_SPACING / 2);
	});

	it('keeps the old props the old items, with no accent tree or landmark', () => {
		const NEW = /^(megaprops|jsprops|rcprops)\//;
		expect(old.filter((p) => NEW.test(p.item))).toEqual([]);
	});
});

describe('the switch (#1045)', () => {
	it('is the packs by default; ?props=old brings the old props back', () => {
		expect(pickProps('')).toBe('packs');
		expect(pickProps('?props=old')).toBe('old');
		expect(pickProps('?props=nonsense')).toBe('packs');
	});

	it('is an Options choice, the packs first', () => {
		const e = EXPERIMENTS.find((x) => x.param === 'props');
		expect(e).toBeDefined();
		expect(e!.kind === 'choice' && e!.options.map((o) => o.value)).toEqual([null, 'old']);
	});
});
