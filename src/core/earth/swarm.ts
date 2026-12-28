/** The swarm experiment in a run (#3507). A stub for its tests to fail against: it changes nothing yet. */
import type { RunRules } from '../run';

export const MINDS = ['shipped', 'A', 'B'] as const;
export type Mind = (typeof MINDS)[number];

export interface SwarmPlan {
	readonly mind: Mind;
	readonly table?: unknown;
	readonly orders?: 'muted';
	readonly tells?: true;
}

export const withSwarm = (
	rules: RunRules,
	_plan: SwarmPlan
): { readonly rules: RunRules; readonly why: string | null } => ({ rules, why: null });
