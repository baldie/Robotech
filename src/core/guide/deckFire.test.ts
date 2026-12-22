import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { decksClear, decksOf, FOOTBRIDGE_DECK } from '../city/decks';
import { cityLayout } from '../city/layout';
import { levelsOf, OVERPASS, trackZ, TRAM, withLevels } from '../city/levels';
import { createHealth } from '../combat/damage';
import { DEATH, fireOnMachine, pilotKiller } from '../death/death';
import { LAYER } from '../world/layers';
import { occluders } from '../world/occlusion';
import type { Vec3 } from '../math';
import { clearLine as mindClear, mindWorld } from '../mind/world';
import { clearLine, sightLine } from './alert';
import type { Lead } from './lead';
import {
	deckBetween,
	landing,
	roamRules,
	roamWorld,
	senseRoam,
	startRoam,
	through,
	type Quarry,
	type RoamShot,
	type RoamWorld
} from './roam';

/**
 * Intruder fire and sight against the city's decks (#934): a round from under
 * a bridge stops on its underside, one from over it on its top, and neither
 * reaches whoever is on the other side; nor do its eyes.
 */
const layout = withLevels(cityLayout(7));
const world = roamWorld(layout, cityWorld(layout));
/** The same city as the intruder read it before #934: no decks. */
const bare: RoamWorld = {
	...world,
	decks: decksOf([]),
	occluders: occluders({
		...world.occluders.world,
		boxes: world.occluders.world.boxes.filter((e) => !(e.layers & LAYER.DECK))
	})
};
const mind = mindWorld(layout);
const lv = levelsOf(layout);

interface Deck {
	readonly name: string;
	readonly x: number;
	readonly z: number;
	/** Its top, where soles stand, and its underside. */
	readonly top: number;
	readonly under: number;
}

const bridge = layout.bridges[0]!;
const road = lv.overpasses[0]!;
const tram = lv.tram!;
// Midway between two pylons, clear of the stations: the bare beam.
const pylon = tram.pylons.findIndex(
	(x, k) =>
		k + 1 < tram.pylons.length &&
		tram.stations.every(
			(s) => (x + tram.pylons[k + 1]!) / 2 < s.x0 - 5 || (x + tram.pylons[k + 1]!) / 2 > s.x1 + 5
		)
);
const DECKS: readonly Deck[] = [
	{
		name: 'a footbridge',
		x: (bridge.x0 + bridge.x1) / 2,
		z: (bridge.z0 + bridge.z1) / 2,
		top: bridge.y,
		under: bridge.y - FOOTBRIDGE_DECK
	},
	{
		name: 'a road bridge',
		x: (road.x0 + road.x1) / 2,
		z: (road.z0 + road.z1) / 2,
		top: road.y,
		under: road.y - OVERPASS.depth
	},
	{
		// One of its two (#1016): the -z track's.
		name: 'the tram beam',
		x: (tram.pylons[pylon]! + tram.pylons[pylon + 1]!) / 2,
		z: trackZ(tram, 0),
		top: tram.y,
		under: tram.y - TRAM.depth
	}
];

const shot = (from: Vec3, to: Vec3): RoamShot => ({
	from,
	to,
	travelMs: 100,
	lands: 'world',
	kind: 'pulse'
});

/** What the run asks (#971 S2): the city's occluders, decks among them. */
const screen = (at: Vec3) => (at ? world.occluders : null);

function lead(at: Vec3): Lead {
	return {
		travelled: 0,
		position: at,
		before: at,
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		moving: true,
		health: createHealth('leader')
	};
}

describe('intruder fire and sight against the decks (#934)', () => {
	it('finds each deck the test stands on', () => {
		expect(pylon).toBeGreaterThanOrEqual(0);
		expect(world.decks?.boxes.length).toBeGreaterThan(DECKS.length);
	});

	for (const d of DECKS) {
		describe(d.name, () => {
			const soles = { x: d.x, y: d.top, z: d.z };
			const middle = { x: d.x, y: d.top + 0.9, z: d.z };
			// A Regult's guns under the deck, a little to one side.
			const below = { x: d.x + 3, y: Math.min(4, d.under - 3), z: d.z + 3 };
			// ...and an intruder over it, looking down.
			const above = { x: d.x + 3, y: d.top + 40, z: d.z + 3 };
			const beneath = { x: d.x, y: Math.max(0.5, d.under - 4), z: d.z };

			it('a round fired up at the pilot on top stops on the underside', () => {
				for (const to of [landing(world, below, middle), through(world, below, middle, 30)]) {
					expect(to.y).toBeGreaterThanOrEqual(d.under - 0.01);
					expect(to.y).toBeLessThan(d.under + 0.01);
					expect(pilotKiller([shot(below, to)], [], soles, DEATH, screen(middle))).toBeNull();
				}
				// Before #934 it flew on up through the deck and killed them.
				const old = through(bare, below, middle, 30);
				expect(old.y).toBeGreaterThan(middle.y);
				expect(pilotKiller([shot(below, old)], [], soles, DEATH)).not.toBeNull();
			});

			it('a shell bursting on the underside never reaches the pilot on top', () => {
				const burst = landing(world, below, middle);
				// The blast's reach takes in the pilot: only the deck saves them.
				expect(pilotKiller([], [burst], soles, DEATH)).not.toBeNull();
				expect(pilotKiller([], [burst], soles, DEATH, screen(middle))).toBeNull();
			});

			it('a machine standing on the deck takes nothing fired up through it', () => {
				const body = { x: d.x, y: d.top + 4, z: d.z };
				const to = through(world, below, body, 30);
				expect(to.y).toBeLessThan(d.under + 0.01);
				const blow = fireOnMachine([shot(below, to)], [to], body, DEATH, null, screen(body));
				expect(blow.damage).toBe(0);
				// Without the deck in the way it would have been hit.
				expect(fireOnMachine([shot(below, to)], [], body, DEATH).damage).toBeGreaterThan(0);
			});

			it('a round fired down at someone under the deck stops on its top', () => {
				const at = { ...beneath, y: beneath.y + 0.9 };
				for (const to of [landing(world, above, at), through(world, above, at, 30)]) {
					expect(to.y).toBeGreaterThan(d.top - 0.01);
					expect(to.y).toBeLessThanOrEqual(d.top + 0.01);
					expect(pilotKiller([shot(above, to)], [], beneath, DEATH, screen(at))).toBeNull();
				}
			});

			it('its eyes do not see through the deck, either way', () => {
				expect(clearLine(world, below, middle)).toBe(false);
				expect(sightLine(world, below, middle)).toBe('blocked');
				expect(clearLine(world, above, beneath)).toBe(false);
				expect(mindClear(mind, below.x, below.y, below.z, middle.x, middle.y, middle.z)).toBe(
					false
				);
				expect(mindClear(mind, above.x, above.y, above.z, beneath.x, beneath.y, beneath.z)).toBe(
					false
				);
				// Before #934 the deck hid nothing.
				expect(clearLine(bare, below, middle)).toBe(true);
			});

			it('a deck hides nothing on its own level, nor what stands on top from over it', () => {
				// From over the deck, down onto the pilot's soles: seen.
				expect(decksClear(world.decks, above, middle, 0.5)).toBe(true);
				expect(decksClear(world.decks, above, soles, 0.5)).toBe(true);
				// Level with the pilot on it, from just off its edge.
				const level = { x: d.x + 30, y: middle.y, z: d.z + 30 };
				expect(decksClear(world.decks, level, middle, 0.5)).toBe(true);
			});

			it('a pilot on the deck seen from under it is not exposed, so it does not hunt them', () => {
				const pilot: Quarry = { position: soles, afoot: true, forward: null };
				const deaf = roamRules(world, undefined, 1);
				const l = startRoam(lead(below), deaf);
				expect(deckBetween(world, below, pilot)).toBe(true);
				expect(senseRoam(l, l.roam!, pilot, world).exposed).toBe(0);
				expect(senseRoam(l, l.roam!, pilot, bare).exposed).toBe(1);
			});
		});
	}
});
