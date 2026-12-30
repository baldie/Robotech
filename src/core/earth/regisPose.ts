/**
 * `?shotregis=<kind>:<m>` (#3916, capture and test only; `sim`): the pilot on foot in the
 * Earth town's main street, and one Invid that far up it that has them in sight, the Regis
 * just come into it to say so. `<kind>`: `soldier`, `trooper`, `enforcer` or `scout`. With
 * `?regis=on`, or there is no Regis.
 */
import { placePilot } from '../onfoot/placePilot';
import type { Run, RunRules } from '../run';
import { enforcerAt } from './enforcer';
import { QUIET, type Regis } from './regis';
import { CUES } from './regisLines';
import { scoutAt, type Scout, type ScoutWorld } from './scout';
import { soldierAt } from './soldier';
import { TROOPER, trooperAt } from './trooper';

const KINDS = ['soldier', 'trooper', 'enforcer', 'scout'] as const;
type Kind = (typeof KINDS)[number];
export interface RegisStage {
	readonly kind: 'regis';
	readonly who: Kind;
	readonly off: number;
}

export const isRegisStage = (x: { readonly who?: unknown; readonly off?: unknown }): boolean =>
	KINDS.some((k) => k === x.who) && typeof x.off === 'number' && x.off >= 5 && x.off <= 60;

export function pickShotRegis(search: string): RegisStage | null {
	const [who, off, ...more] = (new URLSearchParams(search).get('shotregis') ?? '').split(':');
	const stage = { kind: 'regis', who, off: off ? Number(off) : NaN } as RegisStage;
	return !more.length && isRegisStage(stage) ? stage : null;
}

const AT = { x: 0, y: 0, z: 0 } as const;
const UP = -Math.PI / 2;

function stood(w: ScoutWorld, who: Kind, spot: { x: number; z: number }): Scout {
	if (who === 'soldier') return soldierAt(w, spot, -UP);
	if (who === 'enforcer') return enforcerAt(w, spot, -UP);
	if (who === 'scout') return scoutAt(w, spot, -UP);
	const s = trooperAt(w, spot, -UP, 1, true);
	// Out of the ground, on its feet.
	return { ...s, trooper: { ...s.trooper!, phase: 'up', restMs: TROOPER.burrow.upMs } };
}

/** `run` staged so; the same run where she never comes. */
export function regisPose(run: Run, rules: RunRules, { who, off }: RegisStage): Run {
	const kit = rules.scouts;
	if (!kit?.regis || !kit.soldiers) return run;
	const one = stood(kit.world, who, { x: AT.x - off, z: AT.z });
	const alert = { ...one.alert, state: 'spotted' as const, at: AT, sees: true };
	const { ms: lastsMs } = CUES.spotted.lines[0]!;
	const regis: Regis = {
		...QUIET,
		speaks: { who: one.id, moment: 'spotted', line: 0, at: AT, ms: 0, lastsMs },
		quietMs: 0,
		restMs: 0,
		used: { spotted: [0] },
		wave: run.waves?.index ?? -1
	};
	return { ...placePilot(run, rules, AT, UP), scouts: [{ ...one, alert }], regis };
}
