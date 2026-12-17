import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../math';
import { cityLayout } from '../city/simCity';
import { inSpacyPlace, type SpacyHangar } from '../city/spacyHangar';
import { indoorsAt } from '../city/surface';
import {
	canShootNow,
	nestedIn,
	PLACE_KINDS,
	placeAt,
	placeClaims,
	placeWorld,
	SOLO_PILOT,
	stepPilotPlace,
	type PlaceKind,
	type PlaceWorld
} from './place';

const KINDS = Object.keys(PLACE_KINDS) as PlaceKind[];

describe('the place kinds (#1763)', () => {
	it('every kind has its rule set, under its own name', () => {
		for (const k of KINDS) {
			const def = PLACE_KINDS[k];
			expect(def.kind).toBe(k);
			expect(typeof def.rules.canShoot).toBe('boolean');
			expect(typeof def.rules.indoors).toBe('boolean');
			expect(def.rules.floor === null || def.rules.floor === 'indoor').toBe(true);
		}
	});

	it('the street is the one root, every other kind nests in it, and no nesting loops', () => {
		expect(PLACE_KINDS.street.within).toEqual([]);
		for (const k of KINDS) {
			for (const w of PLACE_KINDS[k].within) expect(KINDS).toContain(w);
			expect(nestedIn(k, k)).toBe(false);
			if (k !== 'street') expect(nestedIn(k, 'street')).toBe(true);
		}
	});

	it('the hangar cannot shoot (#1731); the street, a building’s inside and the bunker can', () => {
		expect(PLACE_KINDS.hangar.rules.canShoot).toBe(false);
		expect(PLACE_KINDS.street.rules.canShoot).toBe(true);
		expect(PLACE_KINDS.interior.rules.canShoot).toBe(true);
		expect(PLACE_KINDS.bunker.rules.canShoot).toBe(true);
	});
});

/** Points over a city that the shape tests may claim: in and round every building, the bunker rooms, the hangar. */
function samples(world: PlaceWorld): Vec3[] {
	const out: Vec3[] = [];
	for (const b of world.buildings) {
		const { lot } = b;
		const ys = new Set<number>([0.05, 1]);
		for (const p of b.parts) for (const t of [0.05, 0.5, 0.99]) ys.add(p.y0 + (p.y1 - p.y0) * t);
		if (b.bunker) {
			ys.add(b.bunker.deep + 0.05);
			ys.add((b.bunker.deep + b.bunker.ground) / 2);
		}
		for (let i = 0; i <= 4; i++)
			for (let j = 0; j <= 4; j++)
				for (const y of ys)
					out.push({
						x: lot.x0 + ((lot.x1 - lot.x0) * i) / 4,
						y,
						z: lot.z0 + ((lot.z1 - lot.z0) * j) / 4
					});
	}
	for (const h of world.hangars)
		for (const r of [h.hall, h.pad])
			for (let i = 0; i <= 10; i++)
				for (let j = 0; j <= 10; j++)
					for (const y of [h.floor + 0.05, h.floor + 3, h.ceiling - 0.5, h.ground - 2, h.ground])
						out.push({ x: r.x0 + ((r.x1 - r.x0) * i) / 10, y, z: r.z0 + ((r.z1 - r.z0) * j) / 10 });
	return out;
}

// A sample of seeds (#472).
for (const seed of [5, 7, 42])
	describe(`city ${seed}: what place a point is in (#1763)`, () => {
		const layout = cityLayout('?unhangar=on', seed);
		const world = placeWorld(layout);
		const h = world.hangars[0] as SpacyHangar;

		it('no two places claim a point without a stated nesting', () => {
			const bad: string[] = [];
			for (const live of [{}, { deckDown: true }])
				for (const p of samples(world)) {
					const claims = placeClaims(world, p, live);
					for (const a of claims)
						for (const b of claims)
							if (a !== b && !nestedIn(a.kind, b.kind) && !nestedIn(b.kind, a.kind))
								bad.push(
									`${a.kind}/${b.kind} at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`
								);
				}
			expect(bad.slice(0, 5)).toEqual([]);
		});

		it('agrees with the shape tests: indoors is a building’s inside or bunker room; the hangar is the hangar', () => {
			expect(h).toBeTruthy();
			for (const p of samples(world)) {
				const place = placeAt(world, p);
				// Any depot's hangar (#1771), and the one it claims is the building it names.
				const under = world.hangars.find((k) => inSpacyPlace(k, p, false));
				expect(place.kind === 'hangar').toBe(!!under);
				if (under) expect(place.building).toBe(under.building);
				if (place.kind !== 'hangar') expect(place.rules.indoors).toBe(indoorsAt(layout, p));
			}
		});

		it('the lift’s shaft at the street is the street with the deck up, the hangar with it away', () => {
			const deck = { x: h.at.x, y: h.ground, z: h.at.z };
			expect(placeAt(world, deck).kind).toBe('street');
			expect(placeAt(world, deck, { deckDown: true }).kind).toBe('hangar');
			expect(placeAt(world, { ...deck, y: h.ground + 5 }, { deckDown: true }).kind).toBe('street');
			expect(placeAt(world, { ...deck, y: h.floor + 0.05 }).kind).toBe('hangar');
		});
	});

describe('each pilot’s place on the run (#1731, #1763)', () => {
	const hangar = { kind: 'hangar', rules: PLACE_KINDS.hangar.rules, building: 3 } as const;
	const street = { kind: 'street', rules: PLACE_KINDS.street.rules, building: null } as const;

	it('cannot shoot in the hangar, and a trigger held out of it stays latched until let go', () => {
		const inside = stepPilotPlace(hangar, undefined, true);
		expect(canShootNow({ [SOLO_PILOT]: inside })).toBe(false);
		const out = stepPilotPlace(street, inside, true);
		expect(out.kind).toBe('street');
		expect(canShootNow({ [SOLO_PILOT]: out })).toBe(false);
		const free = stepPilotPlace(street, out, false);
		expect(canShootNow({ [SOLO_PILOT]: free })).toBe(true);
		expect(stepPilotPlace(street, free, true)).toBe(free);
	});

	it('is keyed by seat: one pilot’s place says nothing of another’s', () => {
		const places = {
			1: stepPilotPlace(hangar, undefined, false),
			2: stepPilotPlace(street, undefined, true)
		};
		expect(canShootNow(places, 1)).toBe(false);
		expect(canShootNow(places, 2)).toBe(true);
		expect(canShootNow(undefined)).toBe(true);
	});
});
