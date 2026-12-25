/** The other players heard from where they are (#3034). */
import { describe, expect, it } from 'vitest';
import { line } from '../net/mp/script.checks';
import type { Pose } from '../net/mp/messages';
import type { Ear } from './intruder';
import { createMateEngines, hearMates, MATES_IDLE, type MateHeard } from './mates';

/** At the origin, looking down +Z, +Y up: +X is to the right. */
const ear: Ear = {
	eye: { x: 0, y: 0, z: 0 },
	target: { x: 0, y: 0, z: 1 },
	up: { x: 0, y: 1, z: 0 }
};
const did = (kind: MateHeard['kind'], x: number, z = 0, who = 'ben'): MateHeard => ({
	kind,
	who,
	at: { x, y: 0, z }
});
const heard = (...h: MateHeard[]) => hearMates(MATES_IDLE, 0, h, ear);
/** The one thing in `list`. */
function only<T>(list: readonly T[]): T {
	expect(list).toHaveLength(1);
	return list[0]!;
}
const play = (h: MateHeard) => only(heard(h).plays);
const foot = (x: number) => only(heard(did('foot', x)).feet);

describe('another player’s guns and feet (#3034)', () => {
	it('come from the side they are on, quieter the further off, and not at all from across the city', () => {
		const [right, left] = [play(did('gun', 40)), play(did('gun', -40))];
		expect(right.pan).toBeGreaterThan(0.3);
		expect(left.pan).toBeCloseTo(-right.pan);
		const far = play(did('gun', 400));
		expect(far.gain).toBeLessThan(right.gain / 2);
		expect(heard(did('gun', 2000), did('step', 2000), did('foot', 2000))).toMatchObject({
			plays: [],
			feet: []
		});
	});

	it('a gun held down sounds on without a gap, and two players’ guns are two', () => {
		let state = MATES_IDLE;
		const played: { at: number; for: number }[] = [];
		for (let t = 0; t < 120; t++) {
			const ms = (t * 1000) / 60;
			const out = hearMates(state, ms, [did('gun', 30)], ear);
			state = out.state;
			for (const p of out.plays) played.push({ at: ms, for: p.duration! * 1000 });
		}
		expect(played.length).toBeGreaterThan(1);
		expect(played.length).toBeLessThan(12);
		for (let i = 1; i < played.length; i++)
			expect(played[i]!.at).toBeLessThanOrEqual(played[i - 1]!.at + played[i - 1]!.for);
		expect(heard(did('gun', 30), did('gun', -30, 0, 'cal')).plays).toHaveLength(2);
	});

	it('a machine’s landing is heavier than its step, and a pilot’s foot is the street’s own sound', () => {
		const [step, land] = [play(did('step', 20)), play(did('landed', 20))];
		expect(land.gain).toBeGreaterThan(step.gain);
		const { plays, feet } = heard(did('foot', 5));
		expect(plays).toEqual([]);
		expect(feet).toMatchObject([{ at: { x: 5 } }]);
		expect(feet[0]!.pan).toBeGreaterThan(0);
		expect(feet[0]!.gain).toBeGreaterThan(foot(30).gain);
	});
});

describe('another player’s engine (#3034)', () => {
	/** The engines after a second of the poses `at` gives each tick. */
	const after = (seats: readonly ((tick: number) => Pose)[], most?: number) => {
		const engines = createMateEngines();
		let out = engines.step([], ear);
		for (let t = 0; t < 60; t++)
			out = engines.step(
				seats.map((at, id) => ({ id, pose: at(t) })),
				ear,
				most
			);
		return out;
	};
	const flying = (x: number, speed: number) => (tick: number) => ({
		...line(0, tick, speed),
		x,
		y: 0
	});

	it('comes from where they fly, higher and louder the faster', () => {
		const [slow, fast] = [only(after([flying(60, 60)])), only(after([flying(60, 200)]))];
		expect(slow.pan).toBeGreaterThan(0);
		expect(fast.rate).toBeGreaterThan(slow.rate);
		expect(only(after([flying(-60, 60)])).pan).toBeLessThan(0);
		expect(only(after([flying(200, 60)])).gain).toBeLessThan(slow.gain);
	});

	it('is not there for a pilot on foot or one out of earshot, and only the nearest are', () => {
		const afoot = (tick: number): Pose => ({ ...line(0, tick, 0), y: 0, body: 'pilot' });
		const at = [afoot, flying(5000, 60), flying(300, 60), flying(90, 60), flying(60, 60)];
		expect(after(at).map((e) => e.id)).toEqual([4, 3, 2]);
		expect(after(at, 1).map((e) => e.id)).toEqual([4]);
	});
});
