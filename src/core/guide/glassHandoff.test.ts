import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { Glass } from '../city/glass';
import { cityLayout, type Building, type CityLayout, type Part } from '../city/layout';
import { GlassSim } from '../city/glassSim';
import { gunWindows, type Run, type RunRules, type RunStep } from '../run';
import { paneAt, roundEnd } from './glassRounds';
import { roamRules, roamWorld } from './roam';

/**
 * #2385: glass broken by anything but a round (a missile, the dumbfire, a
 * slam, a car, a stomp, a wounded building) was broken only in the drawn
 * glass (the kit's `Glass`), never in the run's `Run.broken`, so a foe's
 * round stopped in mid-air at the open frame. Core breaks every pane itself on
 * the step since #2425 (city/glassSim).
 *
 * The block is glassRounds.test's: 30 m square, six storeys of punched windows,
 * its south wall at z = 50 fronting the boulevard; glass at x = 42.
 */
const part: Part = {
	x0: 40,
	x1: 70,
	z0: 50,
	z1: 80,
	y0: 0,
	y1: 24,
	shape: 'box',
	facade: 'grid',
	color: 0,
	shops: false
};
const block: Building = {
	lot: { x0: 40, x1: 70, z0: 50, z1: 80 },
	archetype: 'block',
	roof: 'flat' as Building['roof'],
	parts: [part],
	parapet: false
};
const layout: CityLayout = { ...cityLayout(7), buildings: [block] };
const world = roamWorld(layout, [box({ x: 55, y: 12, z: 65 }, { x: 15, y: 12, z: 15 })]);
const rules = { roam: { ...roamRules(world), foeGlass: true } } as RunRules;

const GLASS_X = 42;
const WALL_Z = 50;
const north = { x: 0, y: 0, z: 1 };
/** The pilot's chest on storey 2, 3 m in from the south wall, behind the pane at x = 42. */
const chest = { x: GLASS_X, y: 9.45, z: WALL_Z + 3 };
/** An officer out on the boulevard, its line through that pane. */
const from = {
	x: GLASS_X,
	y: 9.45,
	z: layout.streets.find((s) => s.axis === 'x' && s.at > 0 && s.at < WALL_Z)!.at
};

const flying = { clock: 0, foot: null } as unknown as Run;
/** The glass's part of a step that said `said`. */
const step = (sim: GlassSim, was: Run, said: Partial<RunStep>) =>
	sim.step(was, { run: was, contact: null, hit: null, ...said }, rules);
const blast = (at: { x: number; y: number; z: number }, dumb = false) =>
	({ missiles: { bursts: [{ at, onTarget: false, ...(dumb ? { dumb } : {}) }] } }) as never;

describe('glass a missile breaks is the run’s too (#2385)', () => {
	it('a foe round flies in through a window the player’s missile blew out', () => {
		const pane = paneAt(world.panes!, { x: GLASS_X, y: 9.5, z: WALL_Z }, north)!;
		expect(pane).not.toBeNull();
		const sim = new GlassSim(new Glass(layout, { lowPower: false }));
		// A missile bursting a metre out from the pane.
		const { run } = step(sim, flying, blast({ x: GLASS_X, y: 9.5, z: WALL_Z - 1 }));
		expect(run.broken ?? []).toContain(pane.id);
		const end = roundEnd(world.occluders, from, chest, 'enemyRound', gunWindows(run, rules));
		expect(end.hit).toBeUndefined();
		expect(end.reached).toBe(true);
		expect(end.through).toEqual([pane.id]);
	});

	it('every pane the drawn glass breaks reaches the run, a wounded building’s too', () => {
		const sim = new GlassSim(new Glass(layout, { lowPower: false }));
		const said = {
			...(blast({ x: 55, y: 4, z: WALL_Z - 20 }, true) as object),
			ruins: { events: [{ kind: 'wounded', building: 0 }] }
		} as Partial<RunStep>;
		const { run, glass } = step(sim, flying, said);
		const drawn = glass?.broke.map((b) => b.pane.id) ?? [];
		expect(drawn.length).toBeGreaterThan(40);
		expect(new Set(run.broken)).toEqual(new Set(drawn));
		expect(run.broken).toHaveLength(drawn.length);
		// The same again breaks none of them twice.
		const again = step(sim, run, said);
		const more = again.glass?.broke.map((b) => b.pane.id) ?? [];
		expect(more.filter((id) => drawn.includes(id))).toEqual([]);
		expect(again.run.broken).toEqual([...drawn, ...more]);
	});
});
