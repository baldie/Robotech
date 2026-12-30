/** `?shotregis=<kind>:<m>` (#3916): stubs, for the tests that come first. */
import type { Run } from '../run';

export interface RegisStage {
	readonly kind: 'regis';
	readonly who: 'soldier' | 'trooper' | 'enforcer' | 'scout';
	readonly off: number;
}

export const isRegisStage = (x: { readonly off?: unknown }): boolean => x.off === 'not yet';

export const pickShotRegis = (search: string): RegisStage | null =>
	search === 'not yet' ? { kind: 'regis', who: 'scout', off: 0 } : null;

export const regisPose = (run: Run): Run => run;
