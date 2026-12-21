import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { Glass } from '../city/glass';
import { cityLayout, type Building, type CityLayout, type Part } from '../city/layout';
import { applyAct, isRunAct } from '../net/acts';
import { gunWindows, type Run, type RunRules } from '../run';
import { paneAt, roundEnd } from './glassRounds';
import { roamRules, roamWorld } from './roam';

/**
 * #2385: glass broken by anything but a round (a missile, the dumbfire, a
 * slam, a car, a stomp, a wounded building) was broken only in the drawn
 * glass (the kit's `Glass`), never in the run's `Run.broken`, so a foe's
 * round stopped in mid-air at the open frame. The kit now hands each pane it
 * breaks to core as a `glass` act (core/net/acts), as main.ts does every step.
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

/** What main.ts does after a step: the panes the drawn glass broke, handed to core. */
function handOver(run: Run, glass: Glass): Run {
	const panes = glass.taken();
	return panes.length ? applyAct(run, rules, { kind: 'glass', panes }) : run;
}

describe('glass a missile breaks is the run’s too (#2385)', () => {
	it('a foe round flies in through a window the player’s missile blew out', () => {
		const pane = paneAt(world.panes!, { x: GLASS_X, y: 9.5, z: WALL_Z }, north)!;
		expect(pane).not.toBeNull();
		const glass = new Glass(layout, { lowPower: false });
		// A missile bursting a metre out from the pane, as `breakGlass` hands it to the kit.
		expect(glass.hit('missile', { x: GLASS_X, y: 9.5, z: WALL_Z - 1 }, 0)).toBeGreaterThan(0);
		expect(glass.isBroken(pane.id)).toBe(true);

		const run = handOver({ clock: 0 } as unknown as Run, glass);
		expect(run.broken ?? []).toContain(pane.id);
		const end = roundEnd(world.occluders, from, chest, 'enemyRound', gunWindows(run, rules));
		expect(end.hit).toBeUndefined();
		expect(end.reached).toBe(true);
		expect(end.through).toEqual([pane.id]);
	});

	it('every pane the drawn glass breaks reaches the run, a wounded building’s too', () => {
		const glass = new Glass(layout, { lowPower: false });
		glass.shatter(0, 0, 40);
		glass.hit('dumbfire', { x: 55, y: 4, z: WALL_Z - 20 }, 0);
		const drawn = world.panes!.ofBuilding(0).filter((p) => glass.isBroken(p.id));
		expect(drawn.length).toBeGreaterThan(40);
		const run = handOver({ clock: 0 } as unknown as Run, glass);
		expect(new Set(run.broken)).toEqual(new Set(drawn.map((p) => p.id)));
		// Handed over once: the next step brings nothing new.
		expect(handOver(run, glass)).toBe(run);
	});

	it('crosses the wire as plain data, and a shape off the wire is checked', () => {
		expect(isRunAct(JSON.parse(JSON.stringify({ kind: 'glass', panes: ['0.0.2.290.424'] })))).toBe(
			true
		);
		expect(isRunAct({ kind: 'glass' })).toBe(false);
		expect(isRunAct({ kind: 'glass', panes: [3] })).toBe(false);
		expect(isRunAct({ kind: 'glass', panes: ['x'.repeat(33)] })).toBe(false);
		expect(isRunAct({ kind: 'glass', panes: Array.from({ length: 5000 }, () => '1') })).toBe(false);
	});
});
