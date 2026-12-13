/**
 * What the client tells the server happened between steps (#835, the
 * no-amends slice; #813: state in core).
 *
 * Some of what changes the run is found on the client's side: the street's
 * breakables, the falling buildings and the protoculture's pickup are render
 * kits today, and a pause is the page's. Before this slice main.ts wrote the
 * changed run itself and the loopback sent it whole (an `amend`, same thread
 * only). Now the client sends what happened, as plain data, and core applies
 * it on both sides the same way: `applyAct` is the one place each rule lives.
 */
import { collectProtoculture, suspendRun, type Run, type RunRules } from '../run';
import { buildingDownAt, knockedThrough, type FallenBox, type StreetKnocked } from '../worldStep';

export type RunAct =
	/** Protoculture `id` picked up (#361, #444): a tick more on every bar. */
	| { readonly kind: 'collect'; readonly id: string }
	/** The street's breakables knocked over these masses (#413): the speed it cost. */
	| ({ readonly kind: 'through' } & StreetKnocked)
	/** Building `building` started to come down (#454): who and what was under its roof. */
	| { readonly kind: 'fell'; readonly building: number; readonly box: FallenBox }
	/** A pause (blur, a hidden tab, the menu): the stick let go, the craft drawn where it stands. */
	| { readonly kind: 'suspend' };

export const ACTS = [
	'collect',
	'through',
	'fell',
	'suspend'
] as const satisfies readonly RunAct['kind'][];

/** The run after `act`: the same rule wherever it runs, the client's or the server's. */
export function applyAct(run: Run, rules: RunRules, act: RunAct): Run {
	switch (act.kind) {
		case 'collect':
			return collectProtoculture(run, rules);
		case 'through':
			return knockedThrough(run, rules, act);
		case 'fell':
			return buildingDownAt(run, rules, act.building, act.box);
		case 'suspend':
			return suspendRun(run);
	}
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const isNumbers = (x: unknown) =>
	Array.isArray(x) && x.every((n) => typeof n === 'number' && Number.isFinite(n));

/** True when `x` is an act of the right shape, as it comes off the wire. */
export function isRunAct(x: unknown): x is RunAct {
	if (!isRecord(x)) return false;
	switch (x['kind']) {
		case 'collect':
			return typeof x['id'] === 'string';
		case 'through':
			return isNumbers(x['craft']) && isNumbers(x['lead']);
		case 'fell': {
			const b = x['box'];
			return (
				typeof x['building'] === 'number' &&
				isRecord(b) &&
				['x0', 'x1', 'z0', 'z1', 'top'].every((k) => typeof b[k] === 'number')
			);
		}
		case 'suspend':
			return true;
		default:
			return false;
	}
}
