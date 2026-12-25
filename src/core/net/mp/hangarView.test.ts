/**
 * Each player's own U.N. Spacy hangar, in the relay phases (#1771): every page
 * runs its own run, so each player already has their own lift; what is shared
 * is the view. A remote player down in their hangar is not drawn, and a page
 * whose own player is down in theirs draws no remote player or parked craft.
 * Both from position, through the one place lookup (core/place, #1763): no new
 * message. The radar keeps a ring for a player below, pinned at the lift.
 */
import { describe, expect, it } from 'vitest';
import { stepGuardian } from '../../guardian/guardian';
import { gunAim } from '../../guardian/view';
import * as onFoot from '../../onfoot';
import { placeAt, type PilotPlace } from '../../place/place';
import { deckTop, createLift } from '../../spacy/lift';
import { cityRulesData, type GuardianCode } from '../index';
import { buildCityRules } from '../cityRules';
import type { RemotePlayer } from './client';
import type { ParkedCraft, Pose } from './messages';
import { belowInHangar, remotesOnRadar, seenRemotes, type HangarSight } from './hangarView';
import { taggedRemotes } from './tags';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const rules = buildCityRules(
	cityRulesData('?cityseed=5&unhangar=on', { seed: 5, lowPower: false, arrival: true }),
	code
);
const world = rules.places!;
const h = rules.spacy!.hangars[0]!;
/** Another depot's hangar (#1771: one under every depot). */
const h2 = rules.spacy!.hangars[1]!;
/** A Guardian's pivot over its soles. */
const lift = rules.guardian!.tuning.footHeight;
const mid = (r: { x0: number; x1: number; z0: number; z1: number }) => ({
	x: (r.x0 + r.x1) / 2,
	z: (r.z0 + r.z1) / 2
});
/** Somewhere in the hall but off the shaft: the hall's far end from the lift. */
const hallFloor = (() => {
	const m = mid(h.hall);
	const p = mid(h.pad);
	return { x: m.x + (m.x - p.x) * 0.5, y: h.floor, z: m.z + (m.z - p.z) * 0.5 };
})();
const street = { x: h.at.x + 80, y: h.ground, z: h.at.z + 80 };

const Q = { qx: 0, qy: 0, qz: 0, qw: 1 };
function craft(at: { x: number; y: number; z: number }): Pose {
	return { tick: 1, body: 'craft', form: 'guardian', progress: 1, stand: 0, park: 0, ...at, ...Q };
}
function parkedAt(at: { x: number; y: number; z: number }): ParkedCraft {
	return { form: 'guardian', progress: 1, stand: 0, park: 0, ...at, ...Q };
}
function pilot(at: { x: number; y: number; z: number }, parked?: ParkedCraft): Pose {
	return {
		tick: 1,
		body: 'pilot',
		form: 'fighter',
		progress: 0,
		stand: 0,
		park: 0,
		...at,
		...Q,
		...(parked && { parked })
	};
}
const seat = (id: number, pose: Pose): RemotePlayer => ({
	id,
	name: `P${id}`,
	colour: '#fff',
	pose
});
const atStreet: HangarSight = { world, mine: { kind: 'street', building: null, latched: false } };
const below: PilotPlace = { kind: 'hangar', building: h.building, latched: false };

/** A Guardian on the deck, `deck` of the way down. */
const onDeck = (deck: number) => craft({ x: h.at.x, y: deckTop(h, deck) + lift, z: h.at.z });

describe('each player’s own hangar, in the relay phases (#1771)', () => {
	it('a body is below by the place lookup: the hall’s far end is, and no city without a hangar', () => {
		expect(createLift().deck).toBe(0);
		expect(placeAt(world, hallFloor).kind).toBe('hangar');
		const none = { buildings: world.buildings, hangars: [] };
		expect(belowInHangar(none, hallFloor)).toBe(false);
		const p = seat(2, pilot(hallFloor));
		expect(seenRemotes({ world: none, mine: null }, [p])).toEqual([p]);
		expect(seenRemotes({ world: null, mine: null }, [p])).toEqual([p]);
		expect(belowInHangar(world, hallFloor)).toBe(true);
	});

	it('a remote Veritech on the deck at the street is drawn; riding down in the shaft it is not', () => {
		// On the street, over the hall or anywhere else, a remote player is drawn.
		const over = mid(h.hall);
		const a = seat(5, pilot({ x: over.x, y: h.ground, z: over.z }));
		const b = seat(6, craft({ ...street, y: street.y + lift }));
		expect(seenRemotes(atStreet, [a, b])).toEqual([a, b]);
		const up = seat(2, onDeck(0));
		const riding = seat(3, onDeck(0.5));
		const parked = seat(4, onDeck(1));
		const out = seenRemotes(atStreet, [up, riding, parked]);
		expect(out.map((r) => r.id)).toEqual([2]);
	});

	it('a remote pilot out on the hall’s floor, their Veritech on the lowered deck: neither drawn', () => {
		const p = seat(2, pilot(hallFloor, parkedAt({ x: h.at.x, y: h.floor + lift, z: h.at.z })));
		expect(seenRemotes(atStreet, [p])).toEqual([]);
	});

	it('each body on its own: a pilot below loses only themself, a craft parked below only itself', () => {
		const streetCraft = parkedAt({ ...street, y: street.y + lift });
		const belowCraft = parkedAt({ x: h.at.x, y: h.floor + lift, z: h.at.z });
		// On the street, their spare (#1774) still down on the lowered deck: the pilot, no craft.
		const [up] = seenRemotes(atStreet, [seat(2, pilot(street, belowCraft))]);
		expect(up?.pose.body).toBe('pilot');
		expect(up?.pose.parked).toBeUndefined();
		// Below, their craft left in the street: the craft where it stands, nobody beside it.
		const [left] = seenRemotes(atStreet, [seat(3, pilot(hallFloor, streetCraft))]);
		expect(left?.pose.body).toBe('craft');
		expect(left?.pose).toMatchObject({ x: street.x, y: street.y + lift, z: street.z });
		expect(left?.pose.parked).toBeUndefined();
	});

	it('down in your own hangar you draw nobody: not on the street, not their parked craft', () => {
		const others = [
			seat(2, craft({ ...street, y: street.y + lift })),
			seat(3, pilot(street, parkedAt({ ...street, x: street.x + 10, y: street.y + lift }))),
			seat(4, onDeck(0))
		];
		expect(seenRemotes({ world, mine: below }, others)).toEqual([]);
		// Back at the street, they are all there again.
		expect(seenRemotes(atStreet, others)).toHaveLength(3);
	});

	it('the radar keeps a ring for a player below, pinned at their lift, from anywhere', () => {
		const a = seat(2, pilot(hallFloor));
		const b = seat(3, craft({ ...street, y: street.y + lift }));
		const rings = remotesOnRadar(world, [a, b]);
		expect(rings).toEqual([
			{ id: 2, name: 'P2', colour: '#fff', x: h.at.x, y: h.ground, z: h.at.z },
			{ id: 3, name: 'P3', colour: '#fff', x: street.x, y: street.y + lift, z: street.z }
		]);
	});

	it('in another depot’s hangar too: not drawn, and the ring pinned at that hangar’s lift', () => {
		expect(rules.spacy!.hangars.length).toBeGreaterThan(1);
		const m = mid(h2.hall),
			p = mid(h2.pad);
		const floor2 = { x: m.x + (m.x - p.x) * 0.5, y: h2.floor, z: m.z + (m.z - p.z) * 0.5 };
		expect(belowInHangar(world, floor2)).toBe(true);
		const a = seat(2, pilot(floor2));
		expect(seenRemotes(atStreet, [a])).toEqual([]);
		expect(remotesOnRadar(world, [a])).toEqual([
			{ id: 2, name: 'P2', colour: '#fff', x: h2.at.x, y: h2.ground, z: h2.at.z }
		]);
	});
});

describe('name tags and the hangar (#2241, spec section 7.3: hidden for a player in the other zone)', () => {
	it('a player down in their hangar shows no tag, even with their Veritech parked in the street', () => {
		const parked = parkedAt(street);
		const down = seat(2, pilot(hallFloor, parked));
		// Their craft is still drawn where it stands (#1771)...
		expect(seenRemotes(atStreet, [down]).map((r) => r.pose.body)).toEqual(['craft']);
		// ...but the tag is theirs, and they are below; a friend in the street keeps theirs.
		const friend = seat(3, pilot(street));
		expect(taggedRemotes(atStreet, [down, friend]).map((r) => r.id)).toEqual([3]);
	});

	it('a Veritech riding down in the shaft loses its tag with its body; on the street it keeps it', () => {
		const up = seat(2, onDeck(0));
		const sunk = seat(3, onDeck(1));
		expect(taggedRemotes(atStreet, [up, sunk]).map((r) => r.id)).toEqual([2]);
	});

	it('a pilot on the street keeps their tag where they stand, their craft parked below or not', () => {
		const walker = seat(2, pilot(street, parkedAt(hallFloor)));
		const down = seat(3, pilot(hallFloor));
		const tags = taggedRemotes(atStreet, [walker, down]);
		expect(tags.map((r) => r.id)).toEqual([2]);
		const [tagged] = tags;
		expect(tagged?.id).toBe(2);
		expect(tagged?.pose.body).toBe('pilot');
		expect(tagged?.pose.x).toBe(street.x);
	});

	it('from down in your own hangar, nobody has a tag', () => {
		const friend = seat(2, pilot(street));
		expect(taggedRemotes(atStreet, [friend]).map((r) => r.id)).toEqual([2]);
		expect(taggedRemotes({ world, mine: below }, [friend])).toEqual([]);
	});

	it('in another depot’s hangar too', () => {
		const m = mid(h2.hall);
		const p = mid(h2.pad);
		const away = seat(
			2,
			pilot({ x: m.x + (m.x - p.x) * 0.5, y: h2.floor, z: m.z + (m.z - p.z) * 0.5 })
		);
		expect(belowInHangar(world, away.pose)).toBe(true);
		const near = seat(3, pilot(street));
		expect(taggedRemotes(atStreet, [away, near]).map((r) => r.id)).toEqual([3]);
	});
});
