// The open stair (#533). David: the walled cores were cramped; use the open,
// railed stairs instead, wider, "1 direction all the way from 1 floor to the
// next", and smooth the climb: "the player & camera very jaggedly moves up and
// down the height of the stairs". These walk it as a player does: every floor
// reached, one way a storey, and no step felt on the way.
import { describe, expect, it } from 'vitest';
import { cityProxies } from './biome';
import type { Interior } from './interior';
import { createFootWorld } from '../onfoot/world';
import { footCamera, type FootView } from '../onfoot/camera';
import { createPilot, PILOT, stepPilot, turnBetween, type Pilot } from '../onfoot/pilot';
import { upFlight, walkTo, type Waypoint } from '../onfoot/walk';
import { STEP_MS } from '../loop';
import { macrossCity } from './city.fixtures';

const layout = macrossCity(1);
const world = createFootWorld(layout, cityProxies(layout));
const pick = (want: (i: Interior) => boolean): Interior => {
	for (let i = 0; i < layout.buildings.length; i++) {
		const inside = world.interior(i);
		if (want(inside)) return inside;
	}
	throw new Error('no building fits');
};

describe('the open stair (#533)', () => {
	it('climbs from the street floor to the roof, every floor on the way, one flight a storey', () => {
		// A tall one, with a double-height lobby (a landing where the missing floor would be) and a way onto the roof.
		const inside = pick(
			(i) => i.roof !== null && i.stair.landings.length > 0 && i.floors.length >= 8
		);
		const st = inside.stair;
		let pilot = createPilot({ x: st.door[0], y: st.levels[0]!, z: st.door[1] }, 0);
		const reached: number[] = [];
		for (const [k, f] of st.flights.entries()) {
			// [door, before the landing on the spine, the landing, foot, head, past the head].
			const way = upFlight(st.door, f);
			const turned = st.landings.some((l) => Math.abs(l.y - f.y0) < 1e-6);
			// From the spine to the stair on the street floor; on every floor up, out from the
			// landing to the spine and its door and back, to the flight on up; on a turn, straight on.
			const path: Waypoint[] =
				k === 0 ? way : turned ? way.slice(2) : [way[1]!, way[0]!, ...way.slice(1)];
			const up = walkTo(pilot, path, world, PILOT, { seconds: 30 });
			expect(up.reached, `building ${inside.id}, the flight from ${f.y0}`).toBe(path.length);
			expect(up.pilot.position.y).toBeCloseTo(f.y1, 3);
			expect(up.lowest).toBeGreaterThanOrEqual(f.y0 - 1e-6);
			pilot = up.pilot;
			reached.push(f.y1);
		}
		for (const f of inside.floors.slice(1))
			expect(reached.some((y) => Math.abs(y - f.y) < 1e-6)).toBe(true);
		expect(reached.at(-1)).toBeCloseTo(inside.roof!.y, 6);
	}, 30_000);

	it('climbs one way a storey: never back on itself between floors', () => {
		const inside = pick((i) => i.floors.length >= 6);
		const st = inside.stair;
		for (const [k, f] of st.flights.entries()) {
			// One flight from one level to the next.
			expect(f.y0).toBeCloseTo(st.levels[k]!, 9);
			expect(f.y1).toBeCloseTo(st.levels[k + 1]!, 9);
		}
	});

	/** Walks a flight with the stick held, recording the feet and the camera every frame. */
	function climb(pilot: Pilot, to: { x: number; z: number }, sprint: boolean) {
		const feet: number[] = [];
		const eye: number[] = [];
		let view: FootView | null = null;
		for (let i = 0; i < 600; i++) {
			const p = pilot.position;
			if (Math.hypot(to.x - p.x, to.z - p.z) < 0.3) break;
			const boxes = world.near(p.x, p.z, 2.5, p.y - 3, p.y + PILOT.height + 3);
			const turn = turnBetween(pilot.yaw, Math.atan2(to.x - p.x, to.z - p.z));
			pilot = stepPilot(
				pilot,
				{ forward: 1, right: 0, turn, tilt: 0, sprint },
				STEP_MS,
				PILOT,
				boxes
			).pilot;
			view = footCamera(pilot, view, STEP_MS, PILOT, boxes);
			feet.push(pilot.position.y);
			eye.push(view.floor);
		}
		return { pilot, feet, eye };
	}
	const steps = (ys: readonly number[]) => ys.slice(1).map((y, i) => Math.abs(y - ys[i]!));

	for (const sprint of [false, true])
		it(`climbs and comes down a storey smoothly, the feet and the camera, ${sprint ? 'at a sprint' : 'at a jog'}`, () => {
			const inside = pick((i) => i.floors.length >= 4);
			const f = inside.stair.flights[1]!;
			const l = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]);
			const u = [(f.to[0] - f.from[0]) / l, (f.to[1] - f.from[1]) / l] as const;
			const foot = { x: f.from[0] - u[0] * 1, z: f.from[1] - u[1] * 1 };
			const head = { x: f.to[0] + u[0] * 1, z: f.to[1] + u[1] * 1 };
			const start = createPilot({ ...foot, y: f.y0 }, Math.atan2(u[0], u[1]));
			const up = climb(start, head, sprint);
			expect(up.pilot.position.y).toBeCloseTo(f.y1, 3);
			const down = climb(up.pilot, foot, sprint);
			expect(down.pilot.position.y).toBeCloseTo(f.y0, 3);
			// The steepest a real ramp of this pitch climbs in a frame, at this pace.
			const pace = (sprint ? PILOT.sprint : PILOT.jog) * (STEP_MS / 1000);
			const ramp = pace * ((f.y1 - f.y0) / l);
			for (const run of [up, down]) {
				// Never a riser (0.19 m) at a jolt: at most the ramp's own climb, and a slice (0.04 m) more.
				expect(Math.max(...steps(run.feet))).toBeLessThan(ramp + 0.045);
				// The camera, eased, smoother still.
				expect(Math.max(...steps(run.eye))).toBeLessThan(ramp + 0.02);
				// And no stall on the way: the feet rise or fall every frame of the flight's middle.
				const mid = run.feet.filter((y) => y > f.y0 + 0.6 && y < f.y1 - 0.6);
				expect(steps(mid).every((d) => d > 0.005)).toBe(true);
			}
		});
});
