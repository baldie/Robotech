/** The colony's arms, for the tools alone (#4065). Stub. */
import type { RunRules } from '../../../src/core/run';
import type { SwarmPlan } from '../../../src/core/earth/swarm';

export const COLONY_ARMS = {
	directed: '',
	reference: '',
	senses: '',
	'social-muted': '',
	'orders-muted': '',
	'both-muted': '',
	'no-sight': '',
	'no-flash': '',
	'no-pulse': '',
	'no-sound': '',
	'no-shake': ''
} as const;
export type ColonyArm = keyof typeof COLONY_ARMS;
export const ARM_NAMES = Object.keys(COLONY_ARMS) as ColonyArm[];
export type ArmTells = Pick<SwarmPlan, 'tells' | 'orderLog' | 'profile'>;
export const armRules = (base: RunRules, arm: ColonyArm, more: ArmTells = {}): RunRules => (
	void [arm, more],
	base
);
