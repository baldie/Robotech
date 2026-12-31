/**
 * `?shotscrap=<kind>[:<state>]` (#3438, capture and test only; `sim`): the pilot before
 * the town's first part of that kind, shining, nothing of it worked out. `held`: half
 * worked out; `out`: its pieces just out; `empty`: emptied; `far`: across the room or
 * the street from it. `cyclone`, with `?lastwreck=on`: your last wreck (./lastWreck),
 * left up the street.
 */
import { placePilot } from '../onfoot/placePilot';
import type { Run, RunRules } from '../run';
import { piecesOf, SCRAP_WORTH, type ScrapKind, type ScrapSpot } from './scrap';

const STATES = ['near', 'held', 'out', 'empty', 'far'] as const;
export type ScrapState = (typeof STATES)[number];

export interface ScrapStage {
	readonly kind: 'scrap';
	readonly part: ScrapKind;
	readonly state: ScrapState;
}

const isKind = (x: unknown): x is ScrapKind =>
	typeof x === 'string' && Object.hasOwn(SCRAP_WORTH, x);
const isState = (x: unknown): x is ScrapState => STATES.some((s) => s === x);

export function pickShotScrap(search: string): ScrapStage | null {
	const [part, state = 'near', more] = (new URLSearchParams(search).get('shotscrap') ?? '').split(
		':'
	);
	return isKind(part) && isState(state) && more === undefined
		? { kind: 'scrap', part, state }
		: null;
}

export const isScrapStage = (x: Readonly<Record<string, unknown>>): boolean =>
	isKind(x['part']) && isState(x['state']);

/** How far off the pilot stands (m): at it, or for `far`. */
const OFF = { near: 0.95, far: 5 } as const;

export function scrapPose(run: Run, rules: RunRules, { part: kind, state }: ScrapStage): Run {
	const kit = rules.scrap;
	if (kind === 'cyclone' && kit)
		run = kit.code.layWreck(run, rules, { x: -60, z: 0, heading: 1.2, scrap: 7 });
	if (!kit || !run.scrap) return run;
	const partAt = (n: number) => kit.code.partNow(run, rules, n, true);
	const place = kit.places.findIndex((_, n) => partAt(n)?.kind === kind);
	const part = partAt(place);
	if (!part) return run;
	const spot: ScrapSpot =
		state === 'held'
			? { place, heldMs: 1300 }
			: state === 'empty' || state === 'out'
				? { place, emptiedAt: run.clock }
				: { place };
	const spots = [...run.scrap.spots.filter((s) => s.place !== place), spot];
	const loose =
		state === 'out'
			? { loose: piecesOf(part, SCRAP_WORTH[kind] || (run.scrap.wreck ?? 0), run.clock) }
			: {};
	const off = state === 'far' ? OFF.far : OFF.near;
	const at = {
		x: part.x + Math.sin(part.yaw) * off,
		y: part.floor,
		z: part.z + Math.cos(part.yaw) * off
	};
	const lit = { ...run, scrap: { ...run.scrap, spots, ...loose } };
	return placePilot(lit, rules, at, part.yaw + Math.PI);
}
