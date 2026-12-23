/**
 * What the page tells its own background server of the rules (#2768; core/net
 * `world`): their data and, the first time a city is played, the city's plan as
 * the page laid it out (core/city/simCity `CityPlan`), so it is laid out once.
 *
 * The server's thread keeps the last city it built (core/net/server.worker), so
 * a replay in it sends the data alone: both ends tell one city from another by
 * `cityKey`.
 */
import type { CityPlan } from '../city/simCity';
import type { ClientMessage } from './messages';
import type { CityRulesData, RulesData } from './rules';

/** What the page built its rules from: their data, and in the city its plan. */
export interface BuiltFrom {
	readonly world: RulesData;
	readonly plan?: CityPlan;
}

/** The city these data build, as text: the same key, the same city. */
export function cityKey({ search, seed, lowPower, graze }: CityRulesData): string {
	return JSON.stringify([search, seed, lowPower, graze]);
}

/** The `world` message for each rules in turn, its plan only for a city the server does not hold. */
export function createWorldMessages(): (from: BuiltFrom) => ClientMessage {
	let held: { readonly key: string; readonly plan: CityPlan } | null = null;
	return ({ world, plan }) => {
		// One laid out from anything else would be refused at the wire, rules and all.
		if (world.world !== 'city' || !isPlanOf(plan, world)) return { kind: 'world', world };
		const key = cityKey(world);
		if (held?.key === key && held.plan === plan) return { kind: 'world', world };
		held = { key, plan };
		return { kind: 'world', world, plan };
	};
}

/** True when `x`, off the wire, is a plan of the city `world` builds: its shape, and what it was laid out from. */
export function isPlanOf(x: unknown, world: RulesData): x is CityPlan {
	if (typeof x !== 'object' || x === null || world.world !== 'city') return false;
	const plan = x as Partial<Record<keyof CityPlan, unknown>>;
	const isObject = (v: unknown) => typeof v === 'object' && v !== null;
	return (
		plan.search === world.search &&
		plan.seed === world.seed &&
		plan.lowPower === world.lowPower &&
		isObject(plan.layout) &&
		Array.isArray(plan.dressing) &&
		isObject(plan.evacuation)
	);
}
