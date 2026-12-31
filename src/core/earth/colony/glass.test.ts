// Which panes make one crash, and whose shot it was (#4057), on steps written by hand.
import { describe, expect, it } from 'vitest';
import type { Break } from '../../city/glass';
import { STEP_MS } from '../../loop';
import type { Run, RunRules, RunStep } from '../../run';
import { discsFrom } from '../invidDiscs';
import { brokeAt, glassBroke } from './glass';

const CLOCK = 5000;
const at = (x: number, y = 2, z = 0) => ({ x, y, z });
/** A window 2 m wide in a wall that faces +z. */
const pane = (id: string, x: number, distance: number, ticks = 0): Break => ({
	pane: {
		...{ id, ...at(x), along: [1, 0], out: [0, 1], width: 2, height: 2 },
		...{ shop: false, ground: 0, variant: 0, seed: 0 }
	},
	at: CLOCK + ticks * STEP_MS,
	force: 1,
	distance
});
const told = (broke: readonly Break[], more: Partial<RunStep> = {}, was: Partial<Run> = {}) =>
	glassBroke({
		was: was as Run,
		step: {
			...{ run: { clock: CLOCK } as Run, contact: null, hit: null },
			...{ glass: { broke }, ...more }
		},
		rules: {} as RunRules,
		tick: 1
	});

describe('windows that break in one step (#4057)', () => {
	it('are one crash a house, where the nearest to the hit is, when the first of them goes', () => {
		const facts = told([pane('7.a', 10, 4, 9), pane('7.b', 4, 1, 3), pane('8.a', 30, 6, 0)]);
		expect(facts).toHaveLength(2);
		expect(facts[0]).toMatchObject({ key: 'pane:7.b', at: at(4), radius: 6, delay: 3 });
		expect(facts[1]).toMatchObject({ key: 'pane:8.a', radius: 0 });
		expect(facts[1]).not.toHaveProperty('delay');
		expect(facts.every((f) => f.by === undefined)).toBe(true);
		expect(told([])).toEqual([]);
	});

	it('are what a round into one struck, and not what one into the wall beside it did', () => {
		const step = { glass: { broke: [pane('7.a', 10, 0)] } } as unknown as RunStep;
		expect(brokeAt(step, at(10.9, 2.5, 0.3))).toBe(true);
		expect(brokeAt(step, at(11.5))).toBe(false);
		expect(brokeAt(step, at(10, 3.5))).toBe(false);
	});

	it('are laid to the Soldier whose laser broke them, so that it is not told', () => {
		const from = at(10, 3, 20);
		const fire = { kind: 'fire', id: 4, weapon: 'soldierLaser', at: from };
		const [fact] = told([pane('7.a', 10, 0)], {
			scouts: { beams: [{ from, to: at(10), pane: '7.a' }] },
			invidWeapons: [{ ...fire, id: 3, at: at(0) }, fire]
		} as unknown as Partial<RunStep>);
		expect(fact!.by).toBe(4);
	});

	it('...and to whoever let go the disc that came down there, of several that did', () => {
		const discs = [
			...discsFrom('12.3.400', [at(-20, 2, 20)], at(-20)),
			...discsFrom('5.1.90', [at(10, 2, 20)], at(10))
		];
		const scouts = { discs: [{ at: at(-20) }, { at: at(10), pane: '7.a' }] };
		expect(told([pane('7.a', 10, 0)], { scouts }, { discs })[0]!.by).toBe(5);
		// A Royal Command Battloid's are named with an r.
		const green = discsFrom('r9.2', [at(10, 2, 20)], at(10));
		expect(told([pane('7.a', 10, 0)], { scouts }, { discs: green })[0]!.by).toBe(9);
	});
});
