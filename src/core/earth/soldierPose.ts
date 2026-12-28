import type { Run, RunRules } from '../run';
export interface SoldierStage {
	readonly kind: 'soldier';
	readonly off: number;
}
export const pickShotSoldier = (_search: string): SoldierStage | null => null;
export const soldierPose = (run: Run, _rules: RunRules, _stage: SoldierStage): Run => run;
