import { describe, expect, it } from 'vitest';
import { CYCLONE_FLAT_OUT, engineOn } from '../drive';
import { ARMOUR, createArmour } from '../drive/armour';
import { CYCLONE_HANDLING } from '../drive/cyclone';
import { riding, stick, stormRules } from '../earth/storm.checks';
import { stepRun } from '../run';
import {
	CYCLONE_ENGINE,
	CYCLONE_ENGINE_CLIPS,
	CYCLONE_LOOPS,
	ENGINE_OFF,
	UNHEARD,
	engineBlend,
	engineHeard,
	engineMix,
	failEngine,
	isSilent,
	revEngine,
	revsNow,
	stepEngine,
	type EngineHeard,
	type EngineSound
} from './cycloneEngine';
import { HUM } from './cycloneHum';

const DT = 1 / 60;
const FLAT_OUT = CYCLONE_FLAT_OUT / CYCLONE_HANDLING.top;
const IDLE: EngineHeard = { ...ENGINE_OFF, engine: 'on' };
const DYING: EngineHeard = { ...ENGINE_OFF, engine: 'dying' };
const OFF = stepEngine(UNHEARD, ENGINE_OFF, DT);

/** `s` after `seconds` of `heard`. */
function after(s: EngineSound, heard: EngineHeard, seconds: number): EngineSound {
	for (let i = 0; i < Math.round(seconds * 60); i++) s = stepEngine(s, heard, DT);
	return s;
}
/** What the loops come to, LUFS on two speakers: they are unlike enough to add as noise does. */
function loudness(s: EngineSound): number {
	const { loops } = engineMix(s);
	return (
		10 *
		Math.log10(
			CYCLONE_LOOPS.reduce(
				(sum, c) => sum + loops[c].gain ** 2 * 10 ** (CYCLONE_ENGINE_CLIPS[c].lufs / 10),
				0
			)
		)
	);
}
const level = (s: EngineSound) =>
	CYCLONE_LOOPS.reduce((sum, c) => sum + engineMix(s).loops[c].gain, 0);
const running = after(OFF, IDLE, 3);

describe("the Cyclone's engine (#4284)", () => {
	it('blends idle, ride and boost by speed, throttle and flooring it', () => {
		const share = (speed: number, boost = 0, gas = 0) => {
			const b = engineBlend({ speed, boost, gas, armour: 0 });
			return CYCLONE_LOOPS.map((c) => b[c].share);
		};
		expect(share(0)).toEqual([1, 0, 0]);
		expect(share(1)).toEqual([0, 1, 0]);
		expect(share(FLAT_OUT, 1)).toEqual([0, 0, 1]);
		// Fast with the throttle let go, there is no boost in it.
		expect(share(FLAT_OUT, 0)).toEqual([0, 1, 0]);
		// The Accelerate button floors it from the first metre: no boost loop till it has some speed.
		expect(share(0.3, 1, 1)[2]).toBe(0);
		// Pulling winds it up more than rolling at that speed.
		expect(share(0.2, 0, 1)[1]).toBeGreaterThan(share(0.2)[1]!);
		// Never a hole or a bump on the way up.
		for (let v = 0; v <= FLAT_OUT; v += 0.02)
			for (const boost of [0, 0.5, 1])
				expect(share(v, boost, 1).reduce((sum, x) => sum + x * x, 0)).toBeCloseTo(1, 6);
	});

	it('climbs in pitch with speed, and only a little', () => {
		const rates = (speed: number) => engineBlend({ speed, boost: 1, gas: 0, armour: 0 });
		for (const clip of CYCLONE_LOOPS) {
			let last = 0;
			for (let v = 0; v <= FLAT_OUT; v += 0.05) {
				const { rate } = rates(v)[clip];
				expect(rate).toBeGreaterThanOrEqual(last);
				expect(rate).toBeGreaterThan(0.8);
				expect(rate).toBeLessThan(1.3);
				last = rate;
			}
		}
	});

	it('is as loud as the hum it replaces, which both speakers played', () => {
		const at = (speed: number, boost: number) =>
			loudness(after(running, { ...IDLE, speed, boost }, 3));
		expect(at(0, 0)).toBeCloseTo(HUM.lufs.still + 3, 1);
		expect(at(1, 0)).toBeCloseTo(HUM.lufs.top + 3, 1);
		expect(at(FLAT_OUT, 1)).toBeCloseTo(HUM.lufs.top + 3, 1);
	});

	it('starts with cyclone_start as they get on, which gives way to the idle', () => {
		const first = stepEngine(OFF, IDLE, DT);
		expect(engineMix(first).shots.cyclone_start).toMatchObject({ atS: 0, rate: 1 });
		expect(level(first)).toBe(0);
		const early = after(first, IDLE, 0.6);
		expect(level(early)).toBe(0);
		const later = after(first, IDLE, 1.2);
		expect(level(later)).toBeGreaterThan(0);
		expect(engineMix(later).shots.cyclone_start!.gain).toBeLessThan(
			engineMix(early).shots.cyclone_start!.gain
		);
		expect(engineMix(running).shots).toEqual({});
		expect(engineMix(running).loops.cyclone_idle.gain).toBeGreaterThan(0);
	});

	it('does not start again what already ran when it was first heard', () => {
		const joined = stepEngine(UNHEARD, { ...IDLE, speed: 1 }, DT);
		expect(engineMix(joined).shots).toEqual({});
		expect(level(after(joined, { ...IDLE, speed: 1 }, 0.5))).toBeGreaterThan(0);
	});

	it('drops in pitch and cuts, inside half a second, as they get off', () => {
		const going = after(running, ENGINE_OFF, 0.2);
		expect(engineMix(going).loops.cyclone_idle.rate).toBeLessThan(0.85);
		expect(level(going)).toBeLessThan(level(running));
		expect(isSilent(after(running, ENGINE_OFF, 0.5))).toBe(true);
		// Off again in the middle of its start, it still winds down.
		expect(level(after(after(OFF, IDLE, 0.3), ENGINE_OFF, 0.1))).toBeGreaterThan(0);
	});

	it('slows, falters and dies over about 3 s with the tank empty, whoever has got off', () => {
		const rode = after(running, { ...IDLE, speed: 1 }, 2);
		const levels: number[] = [];
		let last = Infinity;
		for (let t = 0.1; t < 2.9; t += 0.1) {
			const s = after(rode, DYING, t);
			levels.push(level(s));
			const { rate } = engineMix(s).loops.cyclone_idle;
			// Slower all the way, once the ride has gone out of it.
			if (t > 1) expect(rate).toBeLessThan(last);
			last = rate;
		}
		// It catches and fails: up again more than once on the way down.
		const rises = levels.filter(
			(l, i) => i > 1 && l > levels[i - 1]! && levels[i - 1]! <= levels[i - 2]!
		);
		expect(rises.length).toBeGreaterThan(1);
		expect(isSilent(after(rode, DYING, 3.1))).toBe(true);
		const dying = after(rode, DYING, 1);
		expect(isSilent(after(dying, ENGINE_OFF, 1))).toBe(false);
		// Filled, it starts again.
		expect(engineMix(stepEngine(dying, IDLE, DT)).shots.cyclone_start).toBeDefined();
	});

	it("tries an empty tank with the start's first moment, and falls back", () => {
		let s = failEngine(OFF);
		s = after(s, DYING, 0.4);
		const caught = engineMix(s).shots.cyclone_start!;
		expect(caught.rate).toBe(1);
		s = after(s, DYING, 0.4);
		const falling = engineMix(s).shots.cyclone_start!;
		expect(falling.rate).toBeLessThan(1);
		expect(falling.gain).toBeLessThan(caught.gain);
		expect(level(s)).toBe(0);
		// Sat there dry, nothing more.
		s = after(s, DYING, 0.3);
		expect(isSilent(s)).toBe(true);
		expect(isSilent(after(s, DYING, 5))).toBe(true);
	});

	it('only idles in armour, quietly, however fast its legs or hard its jets', () => {
		const d = {
			cls: 'cyclone',
			vx: CYCLONE_FLAT_OUT,
			vz: 0,
			boost: 1,
			gas: 1,
			armour: { ...createArmour(ARMOUR), up: true, k: 0.2 }
		} as const;
		const heard = engineHeard(d, true, CYCLONE_HANDLING.top);
		const s = after(running, heard, 2);
		const { loops } = engineMix(s);
		expect(loops.cyclone_ride_loop.gain).toBe(0);
		expect(loops.cyclone_boost_loop.gain).toBe(0);
		expect(loudness(s)).toBeCloseTo(CYCLONE_ENGINE.lufs.armour, 1);
		expect(loudness(s)).toBeLessThan(loudness(running) - 10);
	});

	it('follows the Cyclone alone', () => {
		const d = { vx: 3, vz: 4, boost: 0.5 };
		expect(engineHeard({ ...d, cls: 'cyclone' }, true, 10)).toMatchObject({
			engine: 'on',
			speed: 0.5,
			boost: 0.5
		});
		const dry = { ...d, cls: 'cyclone', dead: false, dry: true, seat: 'driver' } as const;
		expect(engineHeard(dry, engineOn(dry), 10).engine).toBe('dying');
		expect(engineHeard({ ...d, cls: 'car' }, true, 10)).toBe(ENGINE_OFF);
		expect(engineHeard(null, true, 10)).toBe(ENGINE_OFF);
	});
});

describe('the rev, pulling away hard (#4284)', () => {
	const d = { cls: 'cyclone', vx: 1.1, vz: 0, gas: 1, boost: 1 } as const;
	const rev = { rev: true } as const;

	it('is for a hard pull from a stop or nearly one, on wheels, and not again for a while', () => {
		const { gapMs } = CYCLONE_ENGINE.rev;
		expect(revsNow(rev, d, 9000, null)).toBe(true);
		expect(revsNow(undefined, d, 9000, null)).toBe(false);
		expect(revsNow(rev, { ...d, vx: 12 }, 9000, null)).toBe(false);
		expect(revsNow(rev, { ...d, gas: 0.3, boost: 0 }, 9000, null)).toBe(false);
		expect(revsNow(rev, { ...d, armour: { ...createArmour(ARMOUR), up: true } }, 9000, null)).toBe(
			false
		);
		expect(revsNow(rev, { ...d, cls: 'car' }, 9000, null)).toBe(false);
		expect(revsNow(rev, d, 9000, 9000 - gapMs + 1)).toBe(false);
		expect(revsNow(rev, d, 9000, 9000 - gapMs)).toBe(true);
	});

	it('comes once as it is really ridden away, and not with the throttle tapped at speed', () => {
		const rules = stormRules();
		let run = riding(rules, 0, 0, 0, 0);
		const revs: number[] = [];
		const drive = (gas: boolean, ticks: number) => {
			for (let i = 0; i < ticks; i++) {
				const step = stepRun(run, stick(gas ? 1 : 0), rules);
				run = step.run;
				if (revsNow(step.drive?.step, run.drive, run.clock, null))
					revs.push(Math.hypot(run.drive!.vx, run.drive!.vz));
			}
		};
		// The press that got them on is let go first.
		drive(false, 5);
		drive(true, 60);
		expect(revs).toHaveLength(1);
		drive(false, 30);
		drive(true, 30);
		expect(revs).toHaveLength(1);
	});

	it('leads the loops, which come back up under its tail, and goes when the engine does', () => {
		const s = after(revEngine(running), IDLE, 0.1);
		expect(engineMix(s).shots.cyclone_rev!.gain).toBeGreaterThan(0);
		expect(level(s)).toBeLessThan(level(running) * 0.7);
		const done = after(s, IDLE, 2);
		expect(engineMix(done).shots).toEqual({});
		expect(level(done)).toBeCloseTo(level(running), 3);
		expect(engineMix(stepEngine(s, ENGINE_OFF, DT)).shots).toEqual({});
		expect(revEngine(OFF)).toBe(OFF);
	});
});
