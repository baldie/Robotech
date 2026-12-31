/** A gas station of the Earth town that still stands whole (#4019). Stub. */
import type { PrefabBox } from '../city/prefabs';

export interface StationBox extends PrefabBox {
	readonly paint: StationPaint;
	/** Drawn, and met by nothing: trim within a hand of what is solid. */
	readonly trim?: true;
}
export type StationPaint = 'wall';
export const STATION_BOXES: readonly StationBox[] = [];
