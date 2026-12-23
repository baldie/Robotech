// The slower cases of lifts.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { cityProxies } from './biome';
import { carStop } from './lifts';
import { walkTo } from '../onfoot/walk';
import { createFootWorld } from '../onfoot/world';
import { createPilot, PILOT } from '../onfoot/pilot';
import { layout, lifts } from './lifts.checks';

describe('the lifts (#465)', () => {
	it('is walked into through its doors from the stair, and out again, on every floor and on the roof (#571, #577)', () => {
		const world = createFootWorld(layout, cityProxies(layout));
		let walked = 0;
		for (const { inside, lift } of lifts.filter((_, i) => i % 10 === 0)) {
			for (const s of lift.stops) {
				const start = createPilot({ x: inside.stair.door[0], y: s.y, z: inside.stair.door[1] }, 0);
				// On the roof, from inside the headhouse's door.
				const from =
					s.label === 'R' && inside.roof
						? createPilot(
								{
									x: (inside.roof.door.a[0] + inside.roof.door.b[0]) / 2 - inside.roof.door.out[0],
									y: s.y,
									z: (inside.roof.door.a[1] + inside.roof.door.b[1]) / 2 - inside.roof.door.out[1]
								},
								0
							)
						: start;
				// To the landing in front of the doors, then in.
				const m = [(s.door.a[0] + s.door.b[0]) / 2, (s.door.a[1] + s.door.b[1]) / 2];
				const landing = {
					x: m[0]! + s.door.out[0] * 0.8,
					z: m[1]! + s.door.out[1] * 0.8,
					within: 0.3
				};
				const to = walkTo(
					from,
					[landing, { x: s.stand[0], z: s.stand[1], within: 0.3 }],
					world,
					PILOT,
					{ seconds: 12 }
				);
				const where = `building ${lift.id} stop ${s.label}`;
				expect(to.reached, where).toBe(2);
				expect(to.pilot.position.y, where).toBeCloseTo(s.y, 3);
				const p = to.pilot.position;
				expect(carStop(lift, p.x, p.y, p.z), where).toBe(lift.stops.indexOf(s));
				// And back out onto the landing: the doorway is open both ways (#577).
				const back = walkTo(to.pilot, [landing], world, PILOT, { seconds: 6 });
				expect(back.reached, `${where}, out`).toBe(1);
				const q = back.pilot.position;
				expect(carStop(lift, q.x, q.y, q.z), `${where}, out`).toBe(-1);
				expect(q.y, `${where}, out`).toBeCloseTo(s.y, 3);
				walked++;
			}
		}
		expect(walked).toBeGreaterThan(30);
	}, 60_000);
});
