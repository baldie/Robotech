/** The colony's arms side by side (#4065). Stub. */
import type { ColonyArm } from './colony.arms';

export interface Played {
	readonly arm: ColonyArm;
	readonly digest: string;
	readonly leaks: readonly string[];
	readonly told: number;
	readonly social: number;
	readonly chose: number;
}
export const playArm = (id: string, arm: ColonyArm, seconds: number): Played => (
	void [id, seconds],
	{ arm, digest: '', leaks: [], told: 0, social: 0, chose: 0 }
);
export const links = (town?: number): readonly string[] => (void town, []);
export const key = (town?: number): readonly string[] => (void town, []);
