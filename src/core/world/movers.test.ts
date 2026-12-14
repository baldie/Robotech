import { describe, expect, it } from 'vitest';
import { levelsOf, macrossCity } from '../city/levels';
import { tramFrame, tramState } from '../city/trams';
import { STEP_MS } from '../loop';
import { createPilot, PILOT, pushClear, STAND_STILL, stepPilot } from '../onfoot/pilot';
import { LAYER } from './layers';
import { aboard, boxesOfMovers, cabinAt, carried, type MoverFrame } from './movers';

/**
 * Every kind of mover with a room inside (#1137): trams' cars today, and any
 * lift added later goes in `KINDS`. A body anywhere inside a cabin, on its
 * floor or in the air, is carried exactly as its mover goes; so a pilot in
 * the air in one, stepped against its walls, floor and roof, comes down
 * inside it, never left behind for a wall to sweep into or pushed through.
 * And inside one, or on a top that carries, is aboard: no jumping.
 */
const tram = levelsOf(macrossCity(7)).tram!;

interface Kind {
	readonly name: string;
	/** The movers at `seconds`, and a moment each is moving at speed. */
	readonly frame: (seconds: number) => MoverFrame;
	readonly moving: readonly number[];
}

/** A moment the train on `track` runs at its top speed. */
function atSpeed(track: 0 | 1): number {
	let t = 0;
	while (Math.abs(tramState(tram, track, t).v) < 20) t += 0.5;
	return t;
}

/** Whether a pilot standing at `p` would be inside one of `frame`'s solids. */
function overlaps(frame: MoverFrame, p: { x: number; y: number; z: number }): boolean {
	const boxes = boxesOfMovers(frame, p.x, p.z, 2, LAYER.MOVING);
	const q = { x: p.x, z: p.z };
	pushClear(boxes, q, p.y + PILOT.stepUp, p.y + PILOT.headroom, PILOT.radius);
	return q.x !== p.x || q.z !== p.z;
}

const KINDS: readonly Kind[] = [
	{ name: 'tram cars', frame: (s) => tramFrame(tram, s), moving: [atSpeed(0), atSpeed(1)] }
];

describe('a body inside a moving cabin goes with it (#1137)', () => {
	it.each(KINDS.map((k) => [k.name, k] as const))('%s', (_, kind) => {
		let cabins = 0;
		let points = 0;
		for (const t of kind.moving) {
			const was = kind.frame(t);
			const now = kind.frame(t + STEP_MS / 1000);
			for (const cabin of was.cabins ?? []) {
				const a = was.at[cabin.mover]!,
					b = now.at[cabin.mover]!;
				if (Math.hypot(b.x - a.x, b.z - a.z) < 0.1) continue;
				cabins++;
				const { center: c, half: h } = cabin.box;
				const floor = c.y - h.y;
				const r = PILOT.radius + 0.01;
				for (const fx of [-1, 0, 1])
					for (const fz of [-1, 0, 1])
						for (const up of [0, 0.5, h.y * 2 - PILOT.headroom]) {
							const p = { x: c.x + fx * (h.x - r), y: floor + up, z: c.z + fz * (h.z - r) };
							// Only where a pilot can be: clear of its fittings (#1088's benches, poles, console).
							if (overlaps(was, p)) continue;
							points++;
							expect(cabinAt(was, p)?.mover).toBe(cabin.mover);
							expect(aboard(was, p)).toBe(true);
							expect(carried(was, now, p)).toEqual({ x: b.x - a.x, y: b.y - a.y, z: b.z - a.z });
							// The pilot there, in the air, stepped on with the mover's solids.
							for (const vy of [-8, 0, 8]) {
								let pilot = { ...createPilot(p, 0), vy, grounded: up === 0 && vy === 0 };
								let w = was;
								let s = t;
								for (let n = 0; n < 40; n++) {
									const next = kind.frame(s + STEP_MS / 1000);
									const d = carried(w, next, pilot.position, 2);
									const at = d
										? {
												x: pilot.position.x + d.x,
												y: pilot.position.y + d.y,
												z: pilot.position.z + d.z
											}
										: pilot.position;
									const boxes = boxesOfMovers(next, at.x, at.z, 4, LAYER.MOVING);
									pilot = stepPilot(
										{ ...pilot, position: at },
										STAND_STILL,
										STEP_MS,
										PILOT,
										boxes
									).pilot;
									expect(
										cabinAt(next, pilot.position)?.mover,
										`out of its cabin from ${JSON.stringify(p)}`
									).toBe(cabin.mover);
									w = next;
									s += STEP_MS / 1000;
								}
								expect(pilot.grounded).toBe(true);
							}
						}
			}
		}
		expect(cabins).toBeGreaterThan(0);
		expect(points).toBeGreaterThan(cabins * 6);
	});

	it('outside every cabin, and off every carrying top, is not aboard', () => {
		const frame = tramFrame(tram, atSpeed(0));
		expect(aboard(frame, { x: frame.at[0]!.x, y: tram.y + 20, z: tram.z })).toBe(false);
		expect(aboard(frame, { x: frame.at[0]!.x + 500, y: tram.y + 0.8, z: tram.z })).toBe(false);
	});
});
