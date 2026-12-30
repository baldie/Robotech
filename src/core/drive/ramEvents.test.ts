// What a car driven into a Zentraedi reports (#3940): the same `hit`,
// `smoking` and `down` a gun's hit gives, each once. The explosion, the kill's
// sound and the scorch all hang on `down`. The ram lands inside the body's own
// step, before the foes' events are read (core/run `rammedHarm`).
import { describe, expect, it } from 'vitest';
import { allFoes, foeById, idOf, slotOf, stampFoes, withFoe } from '../body/foes';
import { isSmoking } from '../combat/damage';
import { armFoe, shieldLeft } from '../combat/foeShield';
import { foeBody } from '../foes/bodies';
import type { Lead } from '../guide/lead';
import { hands } from '../players/hands.checks';
import { farFrom, go, rules, start, two } from '../players/stepWorld.checks';
import { seatOf } from '../players/world';
import { stepRun, type Run } from '../run';
import { bodyHarm } from './impact';

const HEALTH = ['hit', 'smoking', 'down'];
const COAST = hands();

/** A foe in slot `slot`, `left` of its health left, and a car 9 m off coasting at it at 20 m/s. */
function ramming(left: number, { shielded = false, count = 1, slot = 0 } = {}) {
	const run = stampFoes(start(rules, { kind: 'drive', dying: false }, { kind: 'foes', count }));
	const index = allFoes(run).flatMap((f, k) => (f ? [k] : []))[slot]!;
	const whole = armFoe(allFoes(run)[index]!, rules.foeShields!);
	const tuning = rules.foeShields!.shield;
	const foe: Lead = {
		...whole,
		health: { ...whole.health, left },
		// Spent just now, so nothing comes back before the car is there.
		...(shielded
			? {}
			: { shield: { ...whole.shield, spent: 1e6, hitAt: run.clock, calmAt: run.clock } })
	} as Lead;
	if (!shielded) expect(shieldLeft(foe.shield!, run.clock, tuning)).toBeLessThanOrEqual(0);
	const drive = {
		...run.drive!,
		x: foe.position.x - 9,
		y: Math.min(...foeBody(foe, rules.pods).map((b) => b.center.y - b.half.y)),
		z: foe.position.z,
		heading: Math.PI / 2,
		vx: 20,
		vz: 0,
		vy: 0
	};
	return { run: { ...withFoe(run, index, foe), drive } as Run, index, id: idOf(foe, index) };
}

/**
 * Two seconds of it: what was told of foe `id`'s health, and the foe before and after the
 * first hard ram (`now` null: dead, and cleared from the wave on that very step).
 */
function told(run: Run, id: number) {
	const events: string[] = [];
	let rammed: { step: string[]; was: Lead; now: Lead | null } | null = null;
	for (let i = 0; i < 120; i++) {
		const slot = slotOf(allFoes(run), id);
		const was = foeById(run, id);
		const out = stepRun(run, COAST, rules);
		const step = (out.events ?? []).flatMap((e) =>
			HEALTH.includes(e.kind) && e.who.foe === id ? [e.kind] : []
		);
		events.push(...step);
		const hard = out.drive?.step?.struck?.some((s) => s.key === 1 + slot && bodyHarm(s.speed) > 0);
		if (hard && was && !rammed) rammed = { step, was, now: foeById(out.run, id) };
		run = out.run;
	}
	if (!rammed) throw new Error('the car never rammed it');
	return { events, rammed, run };
}

describe('a Zentraedi rammed with a car (#3940)', () => {
	for (const [name, slot] of [
		['the lead', 0],
		['an escort', 1]
	] as const)
		it(`tells ${name}'s death once, on the step of the ram`, () => {
			const { run, id } = ramming(0.05, { count: 2, slot });
			const { events, rammed, run: after } = told(run, id);
			expect(after.waves!.kills).toBe((run.waves!.kills ?? 0) + 1);
			expect(rammed.step).toEqual(['hit', 'down']);
			expect(events.filter((k) => k === 'down')).toHaveLength(1);
		});

	it('tells a wound as a hit, and the smoke as it passes half health', () => {
		const probe = ramming(1);
		const { max } = allFoes(probe.run)[probe.index]!.health;
		const { run, id } = ramming(max / 2 + 0.05);
		const { rammed } = told(run, id);
		expect(isSmoking(rammed.was.health)).toBe(false);
		expect(isSmoking(rammed.now!.health)).toBe(true);
		expect(rammed.step).toEqual(['hit', 'smoking']);
	});

	it('tells no hit when its shield takes it all', () => {
		const { run, id } = ramming(3.9, { shielded: true });
		const { rammed } = told(run, id);
		expect(rammed.now!.health.left).toBe(rammed.was.health.left);
		expect(rammed.step).toEqual([]);
	});

	for (const driver of ['ada', 'ben'] as const)
		it(`tells everybody in a shared world, once, with ${driver} at the wheel`, () => {
			const { run, id } = ramming(0.05);
			const other = farFrom(
				run,
				start(rules, { kind: 'pilot', at: { x: 0, y: 0.2, z: 0 }, yaw: 0 })
			);
			const world =
				driver === 'ada'
					? two(run, other)
					: two({ ...other, lead: run.lead, waves: run.waves }, run);
			const { events, world: after } = go(world, 60, { ada: COAST, ben: COAST });
			expect(seatOf(after, driver).waves!.kills).toBe((run.waves!.kills ?? 0) + 1);
			expect(events.filter((e) => e.kind === 'down' && e.who.foe === id)).toHaveLength(1);
		});
});
