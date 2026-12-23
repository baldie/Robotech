import { describe, expect, it } from 'vitest';
import {
	canShootNow,
	nestedIn,
	PLACE_KINDS,
	SOLO_PILOT,
	stepPilotPlace,
	type PlaceKind
} from './place';
import { placeChecks } from './place.checks';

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

// One seed here, the others in place.sweep.test.ts (#472).
placeChecks(5);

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
