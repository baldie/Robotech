/**
 * `?shotregis=<kind>:<m>` (#3916, capture and test only; `sim`): the pilot on foot in the
 * Earth town's main street, and one Invid that far up it that has them in sight, the Regis
 * just come into it to say so. `<kind>`: `soldier`, `trooper`, `enforcer` or `scout`. With
 * `?regis=on`, or there is no Regis.
 * `first`: a Soldier, three Scouts round it, and her first line of the run a tick off, to see it shown (#4164).
 */
import { placePilot } from '../onfoot/placePilot';
import type { Run, RunRules } from '../run';
import { enforcerAt } from './enforcer';
import { QUIET, type Regis } from './regis';
import { CUES } from './regisLines';
import { scoutAt, type Scout, type ScoutWorld } from './scout';
import { soldierAt } from './soldier';
import { TROOPER, trooperAt } from './trooper';

const KINDS = ['soldier', 'trooper', 'enforcer', 'scout', 'first'] as const;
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
	if (who === 'soldier' || who === 'first') return soldierAt(w, spot, -UP);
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
	const staged = placePilot(run, rules, AT, UP);
	// None of them has the player yet: one that does is busy with it before she can speak.
	if (who === 'first') {
		const round = [
			[-off + 7, 4],
			[-off + 5, -5],
			[-off - 4, 6]
		] as const;
		const rest = round.map(([x, z], k) => scoutAt(kit.world, { x, z }, -UP, one.id + 1 + k));
		const wait = { moment: 'attack', at: AT, ms: 0, sort: 0.5, which: 0 } as const;
		const wave = run.waves?.index ?? -1;
		const regis: Regis = { ...QUIET, quietMs: 0, restMs: 0, waits: [wait], wave };
		return { ...staged, scouts: [one, ...rest], regis };
	}
	const { ms: lastsMs } = CUES.spotted.lines[0]!;
	const regis: Regis = {
		...QUIET,
		speaks: { who: one.id, moment: 'spotted', line: 0, at: AT, ms: 0, lastsMs },
		quietMs: 0,
		restMs: 0,
		used: { spotted: [0] },
		wave: run.waves?.index ?? -1
	};
	return { ...staged, scouts: [{ ...one, alert }], regis };
}
