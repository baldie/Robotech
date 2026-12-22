/**
 * The store consoles (#2176), checked for every depot of a city: shared by
 * the sample (console.test) and the sweep over every seed (console.sweep.test, #472).
 *
 * One in each depot's room and one in each bunker, solid, in the open, and
 * placed so the ways through either room never come within the store's reach:
 * in from the street to the rack, to the passage's door from the stair or the
 * rack, out of the passage to the lift. Walked up to, the pilot is in reach.
 */
import { expect } from 'vitest';
import { roomAir } from '../city/bunker';
import type { CityLayout, Rect } from '../city/layout';
import { cityLayout } from '../city/simCity';
import { CONSOLE, consoleBox, consoleGap, type ConsoleSpot } from '../city/storeConsole';
import type { Box } from '../collision/proxy';
import { ECONOMY } from '../economy/economy';
import { createPilot, PILOT } from '../onfoot/pilot';
import { walkTo } from '../onfoot/walk';
import { createFootWorld } from '../onfoot/world';
import { cityWorld, footBoxes, groundBoxes } from '../world/city';
import { storeConsoles } from './console';
import { wayToRack } from './bunker.checks';
import { depotsOf } from './depots';

type Plan = { readonly x: number; readonly z: number };

/** The nearest a walk along `path` comes to the console, sampled every 0.1 m. */
function nearest(c: ConsoleSpot, path: readonly Plan[]): number {
	let best = Infinity;
	for (let i = 1; i < path.length; i++) {
		const a = path[i - 1]!,
			b = path[i]!;
		const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1));
		for (let k = 0; k <= n; k++)
			best = Math.min(
				best,
				consoleGap(c, a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n)
			);
	}
	return best;
}

const holds = (r: Rect, b: Box) =>
	b.center.x - b.half.x >= r.x0 - 1e-6 &&
	b.center.x + b.half.x <= r.x1 + 1e-6 &&
	b.center.z - b.half.z >= r.z0 - 1e-6 &&
	b.center.z + b.half.z <= r.z1 + 1e-6;
const meet = (a: Box, b: Box) =>
	(['x', 'y', 'z'] as const).every(
		(k) => Math.abs(a.center[k] - b.center[k]) < a.half[k] + b.half[k] - 1e-6
	);
const middle = (r: Rect): Plan => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 });

/** The city as the game lays it: its bunkers, its hangars and their passages. */
export const consoleCity = (seed: number): CityLayout => cityLayout('', seed);

export function checkConsoles(layout: CityLayout): void {
	const consoles = storeConsoles(layout);
	const depots = depotsOf(layout);
	const hangars = layout.spacyHangars ?? [];
	expect(depots.length).toBeGreaterThanOrEqual(2);
	expect(consoles.filter((c) => c.room === 'depot').map((c) => c.building)).toEqual(
		depots.map((d) => d.building)
	);
	expect(consoles.filter((c) => c.room === 'bunker').map((c) => c.building)).toEqual(
		hangars.map((h) => h.building)
	);
	const world = cityWorld(layout);
	const foot = createFootWorld(layout, footBoxes(world), { ground: groundBoxes(world) });
	for (const { building, room, at } of consoles) {
		const label = `seed ${layout.seed} ${room} ${building}`;
		const d = depots.find((k) => k.building === building)!;
		const h = hangars.find((k) => k.building === building);
		const b = d.bunker!;
		const body = consoleBox(at);
		// In its room, on its floor, solid once, in nothing else there.
		expect(holds(room === 'depot' ? roomAir(b) : h!.hall, body), `${label}: in its room`).toBe(
			true
		);
		expect(at.y, label).toBe(room === 'depot' ? b.deep : h!.floor);
		const near = foot.near(at.x, at.z, 3, at.y + 0.1, at.y + 1.4).filter((k) => meet(k, body));
		expect(near, `${label}: solid, and in nothing`).toEqual([body]);
		// Every way through the room stays out of the store's reach.
		const ways: (readonly Plan[])[] = [];
		const door = h?.passage?.route[0];
		if (room === 'depot') {
			const { path } = wayToRack(d);
			ways.push(path);
			if (door) ways.push([path[3]!, door], [d.rack, door]);
		} else if (h!.passage) ways.push([...h!.passage.route.slice(-2), middle(h!.pad)]);
		for (const [i, way] of ways.entries())
			expect(nearest(at, way), `${label}: way ${i} passes it by`).toBeGreaterThan(
				ECONOMY.reach + 0.25
			);
		// Walked up to from 5 m out (the room's far side), the pilot ends in reach, stopped by it.
		const out = { x: Math.sin(at.yaw), z: Math.cos(at.yaw) };
		const pilot = createPilot({ x: at.x + out.x * 5, y: at.y, z: at.z + out.z * 5 }, at.yaw);
		expect(consoleGap(at, pilot.position.x, pilot.position.z)).toBeGreaterThan(ECONOMY.reach);
		const { pilot: there } = walkTo(pilot, [{ x: at.x, z: at.z, within: 0.1 }], foot, PILOT, {
			seconds: 3
		});
		const gap = consoleGap(at, there.position.x, there.position.z);
		expect(gap, `${label}: walked up to it`).toBeLessThan(ECONOMY.reach - 0.5);
		expect(gap, `${label}: stopped by it`).toBeGreaterThan(0.1);
		expect(there.position.y, `${label}: not up on it`).toBeLessThan(at.y + CONSOLE.height / 2);
	}
}
