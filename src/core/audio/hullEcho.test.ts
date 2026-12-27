import { describe, expect, it } from 'vitest';
import { CITY } from '../city/layout';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import type { Ear } from './intruder';
import {
	HULL_ECHO,
	HULL_ECHO_IDLE,
	pickHullEcho,
	stepHullEcho,
	type Bang,
	type HullEcho
} from './hullEcho';

/** Looking down +x, so +z is on the left. */
const earAt = (at: Vec3): Ear => ({
	eye: at,
	target: { ...at, x: at.x + 1 },
	up: { x: 0, y: 1, z: 0 }
});
const STREET = { x: 0, y: 2, z: 0 };
const kill = (at: Vec3 = STREET): Bang => ({ of: 'kill', at });

/** `seconds` of ticks, `bangs` as each comes: the echoes, with when each was heard (s). */
function play(
	seconds: number,
	bangs: (tick: number) => readonly Bang[],
	{ ear = earAt(STREET), inHold = true }: { ear?: Ear | null; inHold?: boolean } = {}
) {
	let state = HULL_ECHO_IDLE;
	const heard: (HullEcho & { s: number })[] = [];
	for (let tick = 0; tick < seconds * 60; tick++) {
		const next = stepHullEcho(state, bangs(tick), inHold, ear, STEP_MS);
		state = next.state;
		for (const e of next.echoes) heard.push({ ...e, s: tick / 60 });
	}
	return heard;
}
const once =
	(...b: Bang[]) =>
	(tick: number) =>
		tick === 0 ? b : [];

describe("the blasts coming back off the SDF-1's hull (#3129)", () => {
	it('from mid-city: the ceiling about 2.6 s on, then the side walls at about 4 s', () => {
		const heard = play(10, once(kill()));
		expect(heard.map((e) => e.s.toFixed(1))).toEqual(['2.6', '4.1', '4.1']);
		expect(heard[0]!.pan).toBeCloseTo(0, 6);
		expect(Math.sign(heard[1]!.pan)).toBe(-Math.sign(heard[2]!.pan));
	});

	it('each later one is quieter and duller, and none as loud as the use allows', () => {
		const heard = play(12, once(kill({ x: 0, y: 2, z: 250 })), {
			ear: earAt({ x: 0, y: 2, z: 250 })
		});
		expect(heard).toHaveLength(3);
		for (const [i, e] of heard.entries()) {
			expect(e.level).toBeLessThanOrEqual(1);
			if (!i) continue;
			expect(e.s).toBeGreaterThan(heard[i - 1]!.s);
			expect(e.level).toBeLessThanOrEqual(heard[i - 1]!.level);
			expect(e.cutoffHz).toBeLessThanOrEqual(heard[i - 1]!.cutoffHz);
		}
		expect(heard[2]!.level).toBeLessThan(heard[0]!.level);
	});

	it('comes from the side its wall is on as it arrives', () => {
		// By the +z wall, on the left: that wall is too near to answer, the far one is on the right.
		const at = { x: 0, y: 2, z: CITY.z1 - 100 };
		const heard = play(12, once(kill(at)), { ear: earAt(at) });
		expect(heard).toHaveLength(2);
		expect(heard[1]!.pan).toBeGreaterThan(0.3);
	});

	it('never answers so soon it would pass for a second blast', () => {
		const high = { x: 0, y: CITY.ceiling - 60, z: 0 };
		for (const e of play(12, once(kill(high)), { ear: earAt(high) }))
			expect(e.s).toBeGreaterThan(HULL_ECHO.soonestS);
	});

	it('is one set at a time, however many go off, and answers again once it has died away', () => {
		expect(play(10, once(kill(), kill()))).toHaveLength(3);
		expect(play(6, () => [kill()])).toHaveLength(3);
		expect(play(20, (tick) => (tick === 0 || tick === 600 ? [kill()] : []))).toHaveLength(6);
	});

	it("a building's fall comes back by how loud it was here, and not at all from out of earshot", () => {
		const fall = (x: number): Bang => ({ of: 'buildingBlast', at: { x, y: 20, z: 0 } });
		const [near] = play(12, once(fall(50)));
		const [far] = play(12, once(fall(500)));
		expect(near!.of).toBe('buildingBlast');
		expect(far!.level).toBeLessThan(near!.level / 2);
		expect(play(12, once(fall(900)))).toEqual([]);
		// Out of earshot, it does not take the echo from a kill beside you.
		expect(play(12, once(fall(900), kill())).map((e) => e.of)).toContain('kill');
	});

	it('is silent off the ship, with nobody listening, and with `?hullecho=off` (#3289)', () => {
		expect(play(10, once(kill()), { inHold: false })).toEqual([]);
		expect(play(10, once(kill()), { ear: null })).toEqual([]);
		expect(['', '?hullecho=off', '?hullecho=on'].map(pickHullEcho)).toEqual([true, false, true]);
	});
});
