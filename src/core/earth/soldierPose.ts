/**
 * `?shotsoldier=<m>` (#3424, capture and test only; `sim`): the pilot on foot in the
 * Earth town's main street, a Soldier that far down it that is about to see them, and
 * five Scouts round it that have not. Standard on Earth (`#3745`); `?bigger=off` turns it off.
 */
import { placePilot } from '../onfoot/placePilot';
import type { Run, RunRules } from '../run';
import { scoutAt } from './scout';
import { soldierAt } from './soldier';

export interface SoldierStage {
	readonly kind: 'soldier';
	readonly off: number;
}

/** Where the pilot stands, looking up the street; and the Scouts, from the Soldier: nearer them, across, and turned. */
const AT = { x: 0, y: 0, z: 0 } as const;
const UP = -Math.PI / 2;
const CROWD = [
	[4, -5, 0.4],
	[4, 5, 2.6],
	[8, -8, 0],
	[8, 8, Math.PI],
	[-4, -6, 0.2]
] as const;

export const isOff = (n: unknown): n is number =>
	typeof n === 'number' && Number.isFinite(n) && n >= 6 && n <= 120;

export function pickShotSoldier(search: string): SoldierStage | null {
	const off = Number(new URLSearchParams(search).get('shotsoldier') ?? NaN);
	return isOff(off) ? { kind: 'soldier', off } : null;
}

/** `run` staged so; the same run where there are no Soldiers. */
export function soldierPose(run: Run, rules: RunRules, { off }: SoldierStage): Run {
	const kit = rules.scouts;
	if (!kit?.soldiers) return run;
	const crowd = CROWD.map(([ahead, across, yaw], k) =>
		scoutAt(kit.world, { x: AT.x - off + ahead, z: AT.z + across }, yaw, k + 1)
	);
	const chief = soldierAt(kit.world, { x: AT.x - off, z: AT.z }, -UP, crowd.length + 1);
	return { ...placePilot(run, rules, AT, UP), scouts: [...crowd, chief] };
}
