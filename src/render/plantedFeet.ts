/** The Veritech's feet planted while it changes form on the ground (#4347): a typed stub, for its tests. */
export interface PlantCue {
	readonly grounded: boolean;
	readonly progress: number;
	readonly stand: number;
	readonly boost: boolean;
	readonly dtMs: number;
}
export const stepPlanted = (_was: number | null, _cue: PlantCue): number => 0;
export const plantedAmount = (_found: number, _moving: number, _stand: number): number => 0;
