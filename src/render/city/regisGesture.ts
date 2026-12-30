// The Regis's gestures (#3916): stubs, for the tests that come first.
export const GESTURE = { easeMs: 450, beatMs: 2200 } as const;
export interface Says {
	k: number;
	ms: number;
}
export const saysNothing = (): Says => ({ k: 0, ms: 0 });
export const followSays = (says: Says, ..._: unknown[]): number => says.k;
export const armsOf = (says: Says): { readonly L: number; readonly R: number } => ({
	L: says.k,
	R: says.k
});
