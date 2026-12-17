/**
 * The machine's damage warning (#1173, #1269): David's veritech_damage_warning
 * (core/audio/damageWarning, played by src/ui/shieldAudio warn), once per burst
 * of trouble, on the sim clock.
 *
 * Three things raise it: a hit with the shield down (#227), the hull falling to
 * one hit from MIA (#441), and, with the pilot out, a round at the parked
 * Veritech (#451). They share one clock, `Run.alarmAt`: when a reason last
 * came, whether it sounded or not.
 *
 * Once, not repeated (#1269, David: "only play it once - not repeated"): a
 * reason sounds the warning only after ALARM.quietMs with no reason at all.
 * A burst of hits, or a sustained attack on the parked machine, plays it once
 * at its first hit; the next burst, after a quiet gap, plays it again. Nothing
 * repeats on a timer: the critical hull no longer beeps every 1.5 s.
 */
import { hullWarning, type DeathState, type DeathTuning } from './death';
import { underAttack, type Hangar, type SpareTuning } from '../spare/spare';
import { armourHits, type EconomyTuning, type Wallet } from '../economy/economy';

export const ALARM = {
	/**
	 * Ms with no reason before a new one sounds the warning again: a burst ends
	 * after this much quiet. At least the clip's 6 s (core/audio/damageWarning
	 * DAMAGE_WARNING_CLIP), so it never starts over itself. Its own number, not
	 * the clip's, so the sound's file stays out of the rules (tools/ci/scope
	 * pixelInert).
	 */
	quietMs: 6000
} as const;

/** What of the run the alarm reads. */
export interface AlarmRun {
	readonly clock: number;
	readonly death: DeathState;
	readonly foot: unknown;
	readonly hangar: Hangar | null;
	/** When a reason for the warning last came, ms of the run, sounded or not; absent, never. */
	readonly alarmAt?: number;
	/** The pilot's upgrades (#1822): armour plating adds hull hits, so one from MIA comes later. */
	readonly wallet?: Wallet | null;
}

export interface AlarmRules {
	readonly death?: DeathTuning | null;
	readonly spare?: { readonly tuning: SpareTuning } | null;
	readonly economy?: EconomyTuning | null;
}

/** The death rules with the pilot's armour plating (#1822, core/run `hullMax`). */
function platedOf(run: AlarmRun, rules: AlarmRules): DeathTuning | null {
	const t = rules.death;
	if (!t || !rules.economy) return t ?? null;
	const more = armourHits(run.wallet, rules.economy);
	return more ? { ...t, hullHits: t.hullHits + more } : t;
}

/**
 * The machine is in trouble: the hull one hit from MIA (#441), or the pilot
 * out and the parked machine under fire (#451). Never once MIA.
 */
export function alarmSounding(run: AlarmRun, rules: AlarmRules): boolean {
	if (run.death.mia) return false;
	const plated = platedOf(run, rules);
	if (plated && hullWarning(run.death, plated) === 2) return true;
	const spare = rules.spare?.tuning;
	return !!(spare && run.foot && run.hangar && underAttack(run.hangar, run.clock, spare));
}

/**
 * A reason for the warning came this step (`was` is the run before it, `run`
 * after): a shield-down hit, a round at the parked machine, or the machine
 * newly in trouble. The caller sets `alarmAt` to the clock.
 */
export function alarmCause(
	was: AlarmRun,
	run: AlarmRun,
	events: {
		readonly hit?: { readonly down: boolean } | null;
		readonly parked?: { readonly fired: boolean } | null;
	},
	rules: AlarmRules
): boolean {
	if (run.death.mia) return false;
	return (
		!!events.hit?.down ||
		!!events.parked?.fired ||
		(alarmSounding(run, rules) && !alarmSounding(was, rules))
	);
}

/**
 * A reason this step sounds the warning: none came in the ALARM.quietMs before
 * it (`run.alarmAt`, the last, not yet moved to this step).
 */
export function alarmDue(run: AlarmRun): boolean {
	return run.clock - (run.alarmAt ?? -Infinity) >= ALARM.quietMs - 1e-6;
}
