import type { CityPlan } from '../city/simCity';
import type { ClientMessage } from './messages';
import type { RulesData } from './rules';

/** What the page built its rules from: their data, and in the city its plan. */
export interface BuiltFrom {
	readonly world: RulesData;
	readonly plan?: CityPlan;
}

export function createWorldMessages(): (from: BuiltFrom) => ClientMessage {
	return ({ world }) => ({ kind: 'world', world });
}
