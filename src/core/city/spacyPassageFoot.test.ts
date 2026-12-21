/**
 * The passage walked (#1773, "How David judges it": "go into a depot, through
 * the door and down to the hall, then back out"). A pilot on foot in the real
 * foot world, stepped on the fixed tick, runs from the depot's room through
 * its door, down the well to the hall's floor, and back up into the room. The
 * door opens for them (their lift record, core/spacy/passage) and is a box
 * until it does; on the way they cross into the hangar's instance and out.
 */
import { describe, expect, it } from 'vitest';
import { cityLayout } from './simCity';
import type { SpacyPassage } from './spacyPassage';
import { createFootWorld } from '../onfoot/world';
import { createPilot, PILOT, stepPilot, type Pilot } from '../onfoot/pilot';
import { cityWorld, footBoxes, groundBoxes } from '../world/city';
import { STEP_MS } from '../loop';
import { createLift, spacyInstance, type SpacyLift } from '../spacy/lift';
import { passageDoorBoxes, stepPassage } from '../spacy/passage';
import type { Vec3 } from '../math';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

describe('the passage walked, down and back (#1773)', () => {
	it(
		"city 5: from every depot's room to the hall's floor and back, the door opening for the pilot, under 25 s each way",
		{ timeout: 120_000 },
		() => {
			const layout = cityLayout('?unhangar=on', 5);
			const hangars = layout.spacyHangars ?? [];
			expect(hangars.length).toBeGreaterThan(0);
			for (let k = 0; k < hangars.length; k++) {
				const p = (hangars[k] as { passage?: SpacyPassage | null }).passage ?? null;
				expect(p, `hangar ${k} has a passage`).toBeTruthy();
				if (!p) continue;
				// One switchback (#2337): two flights, one landing, the pilot turning 180° once.
				expect(p.flights.length).toBe(2);
				expect(p.landings.length).toBe(2);
				const world = cityWorld(layout);
				const foot = createFootWorld(layout, footBoxes(world), { ground: groundBoxes(world) });
				let lift: SpacyLift = createLift(k);
				const start = p.route[0]!;
				let pilot: Pilot = createPilot(start, 0);
				let wasInside = false;
				let crossedIn = false;
				let crossedOut = false;
				const walk = (route: readonly Vec3[], label: string): number => {
					let i = 1;
					let t = 0;
					while (i < route.length && t < 40_000) {
						const goal = route[i]!;
						const at = pilot.position;
						const want = Math.atan2(goal.x - at.x, goal.z - at.z);
						const boxes = [
							...foot.near(at.x, at.z, 3, at.y - 3, at.y + PILOT.height + 3),
							...passageDoorBoxes(hangars, lift, at, 3)
						];
						pilot = stepPilot(
							pilot,
							{ forward: 1, right: 0, turn: wrap(want - pilot.yaw), tilt: 0, sprint: false },
							STEP_MS,
							PILOT,
							boxes
						).pilot;
						lift = stepPassage(hangars, lift, pilot.position, STEP_MS);
						const inside = spacyInstance(lift) === k;
						if (inside && !wasInside) crossedIn = true;
						if (!inside && wasInside) crossedOut = true;
						wasInside = inside;
						t += STEP_MS;
						if (Math.hypot(goal.x - pilot.position.x, goal.z - pilot.position.z) < 0.35) i++;
					}
					expect(
						i,
						`${label}: stuck before point ${i} of ${route.length}, at ${pilot.position.x.toFixed(2)}, ${pilot.position.y.toFixed(2)}, ${pilot.position.z.toFixed(2)}`
					).toBe(route.length);
					return t;
				};
				const down = walk(p.route, 'down');
				expect(Math.abs(pilot.position.y - p.bottom), 'on the hall floor').toBeLessThan(0.1);
				expect(down / 1000).toBeLessThan(25);
				expect(crossedIn, 'into the instance').toBe(true);
				const up = walk([...p.route].reverse(), 'up');
				expect(Math.abs(pilot.position.y - p.top), "on the room's floor").toBeLessThan(0.1);
				expect(up / 1000).toBeLessThan(25);
				expect(crossedOut, 'out of the instance').toBe(true);
				expect(spacyInstance(lift)).toBeNull();
			}
		}
	);

	it(
		"city 5: a pilot running and jumping off the top landing's edge is stopped by the guard, never landing on the second flight (#2421)",
		{ timeout: 120_000 },
		() => {
			const layout = cityLayout('?unhangar=on', 5);
			const hangars = layout.spacyHangars ?? [];
			const world = cityWorld(layout);
			const foot = createFootWorld(layout, footBoxes(world), { ground: groundBoxes(world) });
			for (let k = 0; k < hangars.length; k++) {
				const p = (hangars[k] as { passage?: SpacyPassage | null }).passage ?? null;
				if (!p) continue;
				const second = p.flights[1]!;
				const dx = second.to[0] - second.from[0],
					dz = second.to[1] - second.from[1];
				const run = Math.hypot(dx, dz);
				const ux = dx / run,
					uz = dz / run;
				// Two runs at the edge: straight down the second flight's lane, and slant from the first's.
				const across = [-(uz * second.width) / 2, (ux * second.width) / 2];
				const otherSide =
					(p.flights[0]!.from[0] - second.from[0]) * -uz +
					(p.flights[0]!.from[1] - second.from[1]) * ux;
				const sideSign = Math.sign(otherSide) || 1;
				const starts = [
					{ x: second.from[0] - ux * 1.2, z: second.from[1] - uz * 1.2, yaw: Math.atan2(ux, uz) },
					{
						x: second.from[0] - ux * 1.2 + across[0]! * 2 * sideSign,
						z: second.from[1] - uz * 1.2 + across[1]! * 2 * sideSign,
						yaw: Math.atan2(
							ux - across[0]! * 2 * sideSign * 0.6,
							uz - across[1]! * 2 * sideSign * 0.6
						)
					}
				];
				for (const [n, s] of starts.entries()) {
					let pilot: Pilot = createPilot({ x: s.x, y: p.top, z: s.z }, s.yaw);
					let low = pilot.position.y;
					for (let t = 0; t < 4000; t += STEP_MS) {
						const at = pilot.position;
						pilot = stepPilot(
							pilot,
							{
								forward: 1,
								right: 0,
								turn: wrap(s.yaw - pilot.yaw),
								tilt: 0,
								sprint: true,
								jump: Math.round(t / STEP_MS) % 20 === 0
							},
							STEP_MS,
							PILOT,
							foot.near(at.x, at.z, 3, at.y - 3, at.y + PILOT.height + 3)
						).pilot;
						low = Math.min(low, pilot.position.y);
					}
					expect(low, `hangar ${k}, run ${n}: fell off the top landing`).toBeGreaterThan(
						p.top - 0.5
					);
				}
			}
		}
	);
});
