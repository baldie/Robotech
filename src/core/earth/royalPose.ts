/**
 * `?shotroyal=<m>` (#3432, capture and test only; `sim`): the pilot on foot in the Earth
 * town's main street, the pink Royal Command Battloid hanging that far up it, and five
 * Scouts under it that have seen nobody. `?shotroyal=<m>:roused`: they have just fired; `:green` or `:black`: that one.
 * Standard on Earth (`#3745`); `?bigger=off` turns it off.
 */
import { placePilot } from '../onfoot/placePilot';
import type { Run, RunRules } from '../run';
import { HUES, ROYAL, royalAt, type RoyalHue } from './royal';
import { scoutAt } from './scout';

export interface RoyalStage {
	readonly kind: 'royal';
	readonly off: number;
	readonly roused: boolean;
	/** Which of them; absent, the pink one. */
	readonly hue?: RoyalHue;
}

/** Where the pilot stands, looking up the street; and the Scouts, from under it: nearer them, across, and turned. */
const AT = { x: 0, y: 0, z: 0 } as const;
const UP = -Math.PI / 2;
const CROWD = [
	[2, -5, 0.4],
	[3, 5, 2.6],
	[-6, -4, 0],
	[-7, 4, Math.PI],
	[-12, 0, 0.2]
] as const;

const isOff = (n: unknown): n is number =>
	typeof n === 'number' && Number.isFinite(n) && n >= 14 && n <= 120;
export const isRoyalStage = (x: Readonly<Record<string, unknown>>): boolean =>
	isOff(x['off']) &&
	typeof x['roused'] === 'boolean' &&
	(x['hue'] === undefined || Object.keys(HUES).includes(String(x['hue'])));

export function pickShotRoyal(search: string): RoyalStage | null {
	const [far, word, ...rest] = (new URLSearchParams(search).get('shotroyal') ?? '').split(':');
	const off = Number(far || NaN);
	const hue = word === 'green' || word === 'black' ? ({ hue: word } as const) : null;
	if (!isOff(off) || rest.length || (word !== undefined && word !== 'roused' && !hue)) return null;
	return { kind: 'royal', off, roused: word === 'roused', ...hue };
}

/** `run` staged so; the same run where there are none. */
export function royalPose(
	run: Run,
	rules: RunRules,
	{ off, roused, hue = 'pink' }: RoyalStage
): Run {
	const kit = rules.scouts;
	if (!kit?.royals) return run;
	const crowd = CROWD.map(([ahead, across, yaw], k) =>
		scoutAt(kit.world, { x: AT.x - off + ahead, z: AT.z + across }, yaw, k + 1)
	);
	const spot = { x: AT.x - off, z: AT.z };
	const one = royalAt(kit.world, spot, -UP, crowd.length + 1, ROYAL.high.watches, hue);
	const royal = { ...one.royal!, roused: roused ? { ms: 0, quietMs: 0 } : null };
	return { ...placePilot(run, rules, AT, UP), scouts: [...crowd, { ...one, royal }] };
}
