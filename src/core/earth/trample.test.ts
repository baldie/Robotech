// The yards' fences and mailboxes under the Cyclone (#3821): its armour walks through them
// at any speed, its wheels at speed; slow wheels, bare feet and houses are as they were.
import { describe, expect, it } from 'vitest';
import { isPanel } from '../city/breakables';
import type { Placement } from '../city/dressing';
import { streetProps } from '../city/street';
import { createArmour, standsArmoured } from '../drive/armour';
import { STAND_STILL } from '../onfoot/pilot';
import { placePilot } from '../onfoot/placePilot';
import { hands } from '../players/hands.checks';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import { stepRun, type Run, type RunInput, type RunStep } from '../run';
import { riding, rulesOf, speedOf, STILL, steps } from './armourSkid.checks';
import { townOf } from './scout.checks';

const rules = rulesOf(5, '&saddlegun=off');
const { sim } = townOf(5);
const { layout } = sim;
const street = streetProps(sim);
const standing = layout.yards!.filter((p) => isPanel(p.item) || p.item === 'yards/mailbox');
const panel = standing.find((p) => p.item === 'yards/picket')!;
const mailbox = standing.find((p) => p.item === 'yards/mailbox')!;

const go = (forward: number, more = {}, input: Partial<RunInput> = {}) =>
	hands({ foot: () => ({ ...STAND_STILL, forward, ...more }), ...input });
const JOG = go(1);

/** The way through `p`, square on, from the side its front is not on (or, `back`, from the other). */
function through(p: Placement, back = false) {
	const heading = p.yaw + (back ? Math.PI : 0);
	return { heading, ux: Math.sin(heading), uz: Math.cos(heading) };
}
/** How far past `p`'s middle the Cyclone of `run` is, along the way through it (m). */
function past(run: Run, p: Placement, back = false): number {
	const { ux, uz } = through(p, back);
	return (run.drive!.x - p.x) * ux + (run.drive!.z - p.z) * uz;
}
/** On its wheels `off` m short of `p`, at `speed`. */
function wheels(p: Placement, off: number, speed: number, back = false): Run {
	const { heading, ux, uz } = through(p, back);
	return riding(rules, p.x - ux * off, p.z - uz * off, heading, speed);
}
/** Stood in armour `off` m short of `p`. */
function armoured(p: Placement, off: number, back = false): Run {
	const run = wheels(p, off, 0, back);
	const stood = {
		...run,
		drive: { ...run.drive!, armour: { ...createArmour(), k: 1, up: true } }
	};
	expect(standsArmoured(stood.drive)).toBe(true);
	return stood;
}
const smashed = (seen: readonly RunStep[]) => seen.flatMap((s) => s.drive?.step?.smashed ?? []);
/** Whether `p` is down on the street of `run`. */
const isDown = (run: Run, p: Placement): boolean =>
	run.street?.breaks.down[street.indexOf(p)] !== undefined;

describe('in armour (#3821)', () => {
	it('is stopped by no fence or mailbox in the town, from either side', () => {
		const stopped = standing.flatMap((p) =>
			[false, true]
				.filter((back) => {
					const from = armoured(p, 1.2, back);
					const seen = steps(from, [[30, JOG]], rules);
					return !seen.some((s) => past(s.run, p, back) > 0.3 && isDown(s.run, p));
				})
				.map((back) => `${p.item} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}${back ? ', back' : ''}`)
		);
		// A tree, a wall or a parked thing may stand right behind one.
		expect(stopped.length, stopped.slice(0, 12).join('; ')).toBeLessThan(standing.length * 0.04);
	}, 30_000);

	it('goes through at any speed: a creep, a jog, a sprint and backwards', () => {
		for (const p of [panel, mailbox])
			for (const [name, input] of [
				['creep', go(0.3)],
				['jog', JOG],
				['sprint', go(1, { sprint: true })]
			] as const) {
				const seen = steps(armoured(p, 1.2), [[240, input]], rules);
				const hit = seen.findIndex((s) => smashed([s]).length > 0);
				expect(hit, `${p.item}, ${name}`).toBeGreaterThanOrEqual(0);
				expect(isDown(seen[hit]!.run, p), `${p.item}, ${name}`).toBe(true);
				// It never breaks step: as fast after it as before it.
				expect(speedOf(seen[hit + 1]!.run)).toBeGreaterThan(speedOf(seen[hit]!.run) * 0.98);
				expect(past(seen[hit + 60]?.run ?? seen.at(-1)!.run, p)).toBeGreaterThan(0.3);
			}
		const from = armoured(panel, 1.2, true);
		const turned = { ...from, foot: { ...from.foot!, yaw: from.foot!.yaw + Math.PI } };
		const seen = steps(turned, [[60, go(-1)]], rules);
		expect(past(seen.at(-1)!.run, panel, true)).toBeGreaterThan(0.3);
	});

	it('knocks it away from itself, once, and says so', () => {
		const seen = steps(armoured(panel, 1.2), [[90, JOG]], rules);
		const hits = smashed(seen).filter((s) => Math.hypot(s.at.x - panel.x, s.at.z - panel.z) < 0.6);
		expect(hits).toHaveLength(1);
		const id = street.indexOf(panel);
		expect(seen.flatMap((s) => s.street?.broke ?? []).filter((b) => b.id === id)).toHaveLength(1);
		const fell = seen.at(-1)!.run.street!.breaks.down[id]!;
		const { ux, uz } = through(panel);
		expect(fell.dirX * ux + fell.dirZ * uz).toBeGreaterThan(0.9);
	});

	it('comes down through one it lands on, and stands on none', () => {
		const from = armoured(panel, 0);
		const air = { ...from.drive!, y: 2.5, air: true as const };
		const { x, z } = from.drive!;
		const foot = { ...from.foot!, position: { x, y: 2.5, z }, grounded: false };
		const end = steps({ ...from, drive: air, foot }, [[60, STILL]], rules).at(-1)!.run;
		expect(end.foot!.grounded).toBe(true);
		expect(end.drive!.y).toBeLessThan(0.3);
		expect(isDown(end, panel)).toBe(true);
	});

	it('leaves alone one it jumps clear over', () => {
		const from = armoured(panel, 0);
		const { x, z } = from.drive!;
		const foot = { ...from.foot!, position: { x, y: 4, z }, grounded: false, vy: 3 };
		const drive = { ...from.drive!, y: 4, vy: 3, air: true as const };
		const seen = steps({ ...from, drive, foot }, [[5, STILL]], rules);
		expect(smashed(seen)).toEqual([]);
	});

	it('is still stopped by a house', () => {
		const { lot } = layout.buildings.find((b) => !b.prefab)!;
		const x = (lot.x0 + lot.x1) / 2;
		const run = riding(rules, x, lot.z0 - 4, 0, 0);
		const drive = { ...run.drive!, armour: { ...createArmour(), k: 1, up: true } };
		const end = steps({ ...run, drive }, [[90, JOG]], rules).at(-1)!.run;
		expect(end.drive!.z).toBeLessThan(lot.z0);
	});
});

describe('on its wheels (#3821)', () => {
	/** Runs of at least three panels in a line, to be ridden along: the fences of a street front. */
	const rows = standing
		.filter((p) => isPanel(p.item))
		.map((p) => {
			const [ax, az] = [Math.cos(p.yaw), -Math.sin(p.yaw)];
			const row = standing.filter((q) => {
				const [dx, dz] = [q.x - p.x, q.z - p.z];
				const along = dx * ax + dz * az;
				return isPanel(q.item) && Math.abs(dx * az - dz * ax) < 0.1 && along > -0.1 && along < 6.5;
			});
			return { p, ax, az, row };
		})
		.filter(({ row }) => row.length === 3);

	it('rides through several sections in a row at speed, and hardly slows', () => {
		expect(rows.length).toBeGreaterThan(3);
		// The same coast with nothing in the way: out on the sand.
		const open = speedOf(steps(riding(rules, -250, 200, 0, 20), [[36, JOG]], rules).at(-1)!.run);
		let clean = 0;
		for (const { p, ax, az, row } of rows) {
			const heading = Math.atan2(ax, az);
			const from = riding(rules, p.x - ax * 4, p.z - az * 4, heading, 20);
			const seen = steps(from, [[36, JOG]], rules);
			// Something solid by the row may stop it: a tree, a house.
			if (seen.some((s) => s.drive?.step?.bump)) continue;
			clean++;
			const end = seen.at(-1)!.run;
			for (const q of row) expect(isDown(end, q)).toBe(true);
			// A little for each one it went through, and never a check.
			expect(speedOf(end)).toBeGreaterThan(open * 0.975 ** smashed(seen).length);
		}
		expect(clean).toBeGreaterThan(2);
	});

	it('is stopped by one at a slow roll, which stands', () => {
		for (const p of [panel, mailbox]) {
			const seen = steps(wheels(p, 2.2, 3), [[90, STILL]], rules);
			expect(smashed(seen)).toEqual([]);
			expect(past(seen.at(-1)!.run, p)).toBeLessThan(0);
			expect(isDown(seen.at(-1)!.run, p)).toBe(false);
		}
	});
});

describe('off it (#3821)', () => {
	it('stops a pilot on foot, at a run too', () => {
		const run = wheels(panel, 2, 0);
		const { heading, ux, uz } = through(panel);
		const at = { x: panel.x - ux * 1.5, y: 0, z: panel.z - uz * 1.5 };
		const alone: Run = placePilot({ ...run, drive: null }, rules, at, heading);
		let now = alone;
		for (let t = 0; t < 90; t++) now = stepRun(now, go(1, { sprint: true }), rules).run;
		const { x, z } = now.foot!.position;
		expect((x - panel.x) * ux + (z - panel.z) * uz).toBeLessThan(0);
		expect(isDown(now, panel)).toBe(false);
	});
});

describe('in a shared world (#3821)', () => {
	it('is down for everyone, the same as alone', () => {
		const from = armoured(panel, 1.2);
		const alone = steps(from, [[40, JOG]], rules).at(-1)!.run;
		let world = joinWorld(createWorld(from, SOLO), 'friend', from);
		for (let t = 0; t < 40; t++)
			world = stepWorld(world, { [SOLO]: JOG, friend: STILL }, rules).world;
		const [mine, theirs] = [seatOf(world, SOLO)!, seatOf(world, 'friend')!];
		expect(past(mine, panel)).toBeGreaterThan(0.3);
		expect(mine.drive!.x).toBeCloseTo(alone.drive!.x, 6);
		for (const seat of [mine, theirs]) expect(isDown(seat, panel)).toBe(true);
		expect(theirs.smashed).toEqual(mine.smashed);
	});
});
