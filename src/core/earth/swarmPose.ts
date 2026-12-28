import type { Run, RunRules } from '../run';

export const SWARM_SCENES = ['gap', 'lure', 'soldier'] as const;
export type SwarmScene = (typeof SWARM_SCENES)[number];
export interface SwarmStage {
	readonly kind: 'swarm';
	readonly scene: SwarmScene;
	readonly count: number;
}
export const isSwarmStage = (_x: Record<string, unknown>): boolean => false;
export function pickShotSwarm(_search: string): SwarmStage | null {
	return null;
}
export function swarmPose(run: Run, _rules: RunRules, _stage: SwarmStage): Run {
	return run;
}
