import { describe, expect, it } from 'vitest';
import { createDeath, DEATH } from './death';
import { WARNING } from '../audio/shield';
import { createHangar, SPARE } from '../spare/spare';
import { STEP_MS } from '../loop';
import { ALARM, alarmSounding, alarmStep, type AlarmRun } from './alarm';

const rules = { death: DEATH, spare: { tuning: SPARE } };
const critical = { ...createDeath(), hits: DEATH.hullHits - 1, hitAt: 0 };

/** Steps `run` for `ms`, the parked machine fired on every step, a shield-down hit on `hitEvery`th step: the beeps' clocks. */
function play(
	run: AlarmRun,
	ms: number,
	{ hitEvery = 0, fire = true }: { hitEvery?: number; fire?: boolean } = {}
): { run: AlarmRun; beeps: number[] } {
	const beeps: number[] = [];
	for (let i = 1; i <= ms / STEP_MS; i++) {
		const was = run;
		const clock = was.clock + STEP_MS;
		run = {
			...was,
			clock,
			...(fire && run.hangar ? { hangar: { ...run.hangar, firedAt: clock } } : {})
		};
		const events = {
			hit: hitEvery && i % hitEvery === 0 ? { down: true } : null,
			parked: fire && run.foot ? { fired: true } : null
		};
		if (alarmStep(was, run, events, rules)) {
			beeps.push(clock);
			run = { ...run, alarmAt: clock };
		}
	}
	return { run, beeps };
}

const gaps = (beeps: number[]) => beeps.slice(1).map((at, i) => at - beeps[i]!);

describe('the warning alarm (#1173)', () => {
	it('waits out the two beeps the warning plays', () => {
		expect(ALARM.beepMs).toBeCloseTo((2 * WARNING.beep + WARNING.gap) * 1000, 6);
	});

	const onFoot: AlarmRun = {
		clock: 10_000,
		death: critical,
		foot: {},
		hangar: createHangar(SPARE)
	};

	it('sounds for the hull one hit from MIA, or the parked machine under fire with the pilot out', () => {
		expect(alarmSounding(onFoot, rules)).toBe(true);
		const sound = { ...onFoot, death: createDeath() };
		expect(alarmSounding(sound, rules)).toBe(false);
		expect(
			alarmSounding({ ...sound, hangar: { ...sound.hangar!, firedAt: sound.clock } }, rules)
		).toBe(true);
		// Aboard, the parked alarm is not the pilot's: only the hull's.
		expect(
			alarmSounding(
				{ ...sound, foot: null, hangar: { ...sound.hangar!, firedAt: sound.clock } },
				rules
			)
		).toBe(false);
		expect(
			alarmSounding(
				{
					...onFoot,
					death: {
						...critical,
						mia: { atMs: 0, afoot: false, at: { x: 0, y: 0, z: 0 }, from: null }
					}
				},
				rules
			)
		).toBe(false);
	});

	it('on foot, one hit from MIA and under a burst of fire, beeps once per repeat: one alarm, not two', () => {
		// Rounds land every step; on foot they reach the parked machine, never as a shield-down hit of the pilot's.
		const { beeps } = play(onFoot, 9000);
		// The first round beeps at once, then every repeat from it.
		expect(beeps[0]).toBe(onFoot.clock + STEP_MS);
		expect(gaps(beeps).every((g) => Math.abs(g - ALARM.repeatMs) < STEP_MS)).toBe(true);
		expect(beeps).toHaveLength(Math.floor(9000 / ALARM.repeatMs));
	});

	it('getting back in keeps the one cadence', () => {
		const out = play(onFoot, 2000);
		const last = out.beeps.at(-1)!;
		const back = play({ ...out.run, foot: null }, 4000, { fire: false });
		// The hull alarm carries on from the last beep: no fresh one on boarding.
		expect(back.beeps[0]! - last).toBeGreaterThanOrEqual(ALARM.repeatMs - 1e-6);
		expect(gaps([last, ...back.beeps]).every((g) => Math.abs(g - ALARM.repeatMs) < STEP_MS)).toBe(
			true
		);
	});

	it('a shield-down hit beeps at once, but never over a beep still sounding', () => {
		const flying: AlarmRun = { clock: 0, death: createDeath(), foot: null, hangar: null };
		const was = { ...flying, alarmAt: -1000 };
		const now = { ...was, clock: STEP_MS };
		expect(alarmStep(was, now, { hit: { down: true } }, rules)).toBe(true);
		const soon = { ...now, alarmAt: now.clock, clock: now.clock + ALARM.beepMs / 2 };
		expect(alarmStep(now, soon, { hit: { down: true } }, rules)).toBe(false);
		// The hull not critical, nothing repeats.
		expect(play(flying, 5000, { fire: false }).beeps).toHaveLength(0);
	});
});
