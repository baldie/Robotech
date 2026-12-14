import { describe, expect, it } from 'vitest';
import { createDeath, DEATH } from './death';
import { DAMAGE_WARNING_CLIP } from '../audio/damageWarning';
import { createHangar, SPARE } from '../spare/spare';
import { STEP_MS } from '../loop';
import { ALARM, alarmCause, alarmDue, alarmSounding, type AlarmRun } from './alarm';

const rules = { death: DEATH, spare: { tuning: SPARE } };
const critical = { ...createDeath(), hits: DEATH.hullHits - 1, hitAt: 0 };
const mia = { atMs: 0, afoot: false, at: { x: 0, y: 0, z: 0 }, from: null };

/** One step as core/run `alarmed` takes it: every reason moves alarmAt, the first after a quiet gap sounds. */
function step(
	was: AlarmRun,
	run: AlarmRun,
	events: Parameters<typeof alarmCause>[2]
): { run: AlarmRun; plays: boolean } {
	if (!alarmCause(was, run, events, rules)) return { run, plays: false };
	return { run: { ...run, alarmAt: run.clock }, plays: alarmDue(run) };
}

/**
 * Steps `run` for `ms`: the parked machine fired at while `fire(i)` holds, a
 * shield-down hit while `hit(i)` does. The warning's clocks.
 */
function play(
	run: AlarmRun,
	ms: number,
	{
		hit = () => false,
		fire = () => false
	}: { hit?: (i: number) => boolean; fire?: (i: number) => boolean } = {}
): { run: AlarmRun; plays: number[] } {
	const plays: number[] = [];
	for (let i = 1; i <= ms / STEP_MS; i++) {
		const was = run;
		const clock = was.clock + STEP_MS;
		const fired = fire(i) && !!run.hangar && !!run.foot;
		run = { ...was, clock, ...(fired ? { hangar: { ...run.hangar!, firedAt: clock } } : {}) };
		const got = step(was, run, {
			hit: hit(i) ? { down: true } : null,
			parked: fired ? { fired: true } : null
		});
		run = got.run;
		if (got.plays) plays.push(clock);
	}
	return { run, plays };
}

const flying: AlarmRun = { clock: 0, death: createDeath(), foot: null, hangar: null };
const onFoot: AlarmRun = { clock: 10_000, death: critical, foot: {}, hangar: createHangar(SPARE) };
/** Every `n`th step of a 60 Hz run. */
const every = (n: number) => (i: number) => i % n === 0;

describe('the damage warning (#1173, #1269)', () => {
	it('waits out the whole clip before it can sound again', () => {
		expect(ALARM.quietMs).toBeGreaterThanOrEqual(DAMAGE_WARNING_CLIP.seconds * 1000);
	});

	it('knows trouble: the hull one hit from MIA, or the parked machine under fire with the pilot out', () => {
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
		expect(alarmSounding({ ...onFoot, death: { ...critical, mia } }, rules)).toBe(false);
	});

	it('a shield-down hit sounds it at once', () => {
		const { plays } = play(flying, 100, { hit: (i) => i === 1 });
		expect(plays).toHaveLength(1);
		expect(plays[0]).toBeCloseTo(STEP_MS, 6);
	});

	it('a burst of hits plays it once, not once per hit', () => {
		// A hit every half second for 20 s: one warning, at the first.
		const { plays } = play(flying, 20_000, { hit: every(30) });
		expect(plays).toHaveLength(1);
		expect(plays[0]).toBeCloseTo(30 * STEP_MS, 6);
	});

	it('never repeats on its own: the critical hull, untouched, stays quiet', () => {
		expect(play({ ...flying, death: critical }, 20_000).plays).toHaveLength(0);
		// Hit into the critical hull once: one warning, then nothing for the rest.
		const once = play({ ...flying, death: critical }, 20_000, { hit: (i) => i === 1 });
		expect(once.plays).toHaveLength(1);
	});

	it('a fresh hit after a quiet gap sounds it again; one inside the gap does not', () => {
		const gap = ALARM.quietMs / STEP_MS;
		const late = play(flying, 30_000, { hit: (i) => i === 1 || i === 1 + gap + 30 }).plays;
		expect(late).toHaveLength(2);
		const early = play(flying, 30_000, { hit: (i) => i === 1 || i === 1 + gap - 30 }).plays;
		expect(early).toHaveLength(1);
	});

	it('the gap runs from the last hit of the burst, not the first', () => {
		// Hits every second for 10 s, then one 4 s later: still the same burst.
		const { plays } = play(flying, 30_000, {
			hit: (i) => (i <= 600 && i % 60 === 0) || i === 600 + 240
		});
		expect(plays).toHaveLength(1);
	});

	it('on foot, the parked machine under sustained fire, it plays once', () => {
		const { plays } = play(onFoot, 20_000, { fire: every(20) });
		expect(plays).toHaveLength(1);
		expect(plays[0]).toBeCloseTo(onFoot.clock + 20 * STEP_MS, 6);
	});

	it('getting back in after the attack does not sound it again', () => {
		const out = play(onFoot, 3000, { fire: () => true });
		expect(out.plays).toHaveLength(1);
		expect(play({ ...out.run, foot: null }, 10_000).plays).toHaveLength(0);
	});

	it('the hull falling to one hit from MIA is a reason of its own', () => {
		const was = { ...flying, clock: 1000 };
		const now = { ...was, clock: 1000 + STEP_MS, death: critical };
		expect(alarmCause(was, now, {}, rules)).toBe(true);
		expect(alarmCause(now, { ...now, clock: now.clock + STEP_MS }, {}, rules)).toBe(false);
	});

	it('is silent once MIA', () => {
		const dead = { ...flying, death: { ...critical, mia } };
		const next = { ...dead, clock: STEP_MS };
		expect(alarmCause(dead, next, { hit: { down: true } }, rules)).toBe(false);
	});
});
