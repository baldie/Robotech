/**
 * The machine's warning alarm (#1173): the two short beeps (core/audio/shield
 * WARNING, played by src/ui/shieldAudio warn) as one cadence per craft, on the
 * sim clock.
 *
 * Three things raise it: a hit with the shield down (#227), the hull one hit
 * from MIA (#441), and, with the pilot out, the parked Veritech under fire
 * (#451). They used to be three callers in main.ts, the last two each with its
 * own frame-time 1.5 s timer; on foot, a parked Veritech one hit from MIA and
 * under fire ran both timers at once, out of phase, and the beep doubled up.
 * Here they share one clock, `Run.alarmAt`: a reason to beep sounds only if
 * the last beep is over, and the repeat runs from the last beep whoever
 * raised it, aboard or on foot.
 */
import { hullWarning, type DeathState, type DeathTuning } from './death';
import { underAttack, type Hangar, type SpareTuning } from '../spare/spare';

export const ALARM = {
	/** Ms between beeps while the alarm keeps sounding: the hull critical, or the parked machine under fire. */
	repeatMs: 1500,
	/**
	 * Ms the warning's two beeps take (core/audio/shield WARNING: beep, gap,
	 * beep): no new one starts over the last. Its own number, not WARNING's,
	 * so the sound's file stays out of the rules (tools/ci/scope pixelInert).
	 */
	beepMs: 220
} as const;

/** What of the run the alarm reads. */
export interface AlarmRun {
	readonly clock: number;
	readonly death: DeathState;
	readonly foot: unknown;
	readonly hangar: Hangar | null;
	/** When the alarm last beeped, ms of the run; absent, never. */
	readonly alarmAt?: number;
}

export interface AlarmRules {
	readonly death?: DeathTuning | null;
	readonly spare?: { readonly tuning: SpareTuning } | null;
}

/**
 * The alarm keeps sounding: the hull one hit from MIA (#441), or the pilot out
 * and the parked machine under fire (#451). Never once MIA.
 */
export function alarmSounding(run: AlarmRun, rules: AlarmRules): boolean {
	if (run.death.mia) return false;
	if (rules.death && hullWarning(run.death, rules.death) === 2) return true;
	const spare = rules.spare?.tuning;
	return !!(spare && run.foot && run.hangar && underAttack(run.hangar, run.clock, spare));
}

/**
 * The alarm beeps this step (the caller sets `alarmAt` to the clock): `was`
 * is the run before the step, `run` after it. A shield-down hit, or the first round at the parked
 * machine, beeps at once unless a beep is still sounding; while the alarm
 * keeps sounding it beeps every `repeatMs` from the last beep.
 */
export function alarmStep(
	was: AlarmRun,
	run: AlarmRun,
	events: {
		readonly hit?: { readonly down: boolean } | null;
		readonly parked?: { readonly fired: boolean } | null;
	},
	rules: AlarmRules
): boolean {
	const at = run.alarmAt ?? -Infinity;
	if (run.death.mia) return false;
	const spare = rules.spare?.tuning;
	const firstRound =
		!!events.parked?.fired && !!spare && !!was.hangar && !underAttack(was.hangar, was.clock, spare);
	const since = run.clock - at;
	return (
		((!!events.hit?.down || firstRound) && since >= ALARM.beepMs - 1e-6) ||
		(alarmSounding(run, rules) && since >= ALARM.repeatMs - 1e-6)
	);
}
