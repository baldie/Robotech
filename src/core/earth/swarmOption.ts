import type { RunRules } from '../run';
import { REFERENCE, type InstinctTable } from './instincts';
import type { SwarmPlan } from './swarm';

export type SwarmMode = 'A' | 'B' | 'C';
export const SWARM_TABLE: InstinctTable = REFERENCE;

export function pickSwarm(_search: string): SwarmMode | null {
	return null;
}
export function swarmPlan(_search: string, _table: unknown = SWARM_TABLE): SwarmPlan | null {
	return null;
}
export function swarmed(rules: RunRules, _search: string, _table: unknown = SWARM_TABLE): RunRules {
	return rules;
}
