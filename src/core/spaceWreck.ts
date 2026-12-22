// Stub, so the tests written first fail on what is missing and not on an import (#2456).
import type { Graze, GrazeTuning } from './collision/graze';
import { box, type Box } from './collision/proxy';
import type { ItemRef } from './city/kits';
import type { Quat, Vec3 } from './math';

export interface WreckPiece {
	readonly item: ItemRef;
	readonly scale: number;
	readonly radius: number;
	readonly solid: boolean;
	readonly axis: Vec3;
	readonly spin: number;
}
export interface WreckPose {
	readonly position: Vec3;
	readonly orientation: Quat;
}
export const WRECK_LOOK = { count: 150 };
export const WRECK_EXTENT: Readonly<
	Record<ItemRef, { readonly min: readonly number[]; readonly max: readonly number[] }>
> = {};
export const wreckPieces = (seed = 0): readonly WreckPiece[] => (seed < 0 ? [] : []);
export const wreckDrawn = (lowPower: boolean) => wreckPieces(lowPower ? 1 : 0);
export const wreckPose = (piece: WreckPiece, sinceMs: number | null): WreckPose | null =>
	piece && sinceMs === null ? null : null;
export const wreckBox = (piece: WreckPiece, pose: WreckPose): Box =>
	box(pose.position, { x: piece.radius, y: 0, z: 0 });
export const wreckOrigin = (piece: WreckPiece, pose: WreckPose): Vec3 =>
	piece ? pose.position : pose.position;
export const withWreck = (base: Graze, sinceMs: number | null, tuning: GrazeTuning): Graze =>
	sinceMs === null && tuning ? base : base;
