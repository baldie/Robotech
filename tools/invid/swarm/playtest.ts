import type { SwarmScene } from '../../../src/core/earth/swarmPose';
import type { Beat } from './cases';

export const SETTINGS = ['current', 'a', 'b', 'c'] as const;
export type Setting = (typeof SETTINGS)[number];
/** The most lines of either kind one capture holds, and the longest it plays (s). */
export const BOUNDS = { events: 2000, seconds: 120 } as const;
export const HANDS: Readonly<Record<SwarmScene, readonly Beat[]>> = {
	gap: [],
	lure: [],
	soldier: []
};

export interface CaptureEvent {
	readonly tick: number;
	readonly id: number;
	readonly direct: string | null;
	readonly local: readonly number[];
	readonly action: string | null;
	readonly order: { readonly by: number; readonly role: string; readonly phase: string } | null;
}
export interface CaptureOrder {
	readonly tick: number;
	readonly by: number;
	readonly role: string;
	readonly delivered: boolean;
	readonly received: readonly number[];
}
export interface Capture {
	readonly link: string;
	readonly setting: Setting;
	readonly inForce: Setting;
	readonly why: string | null;
	readonly artifact: { readonly id: string; readonly sha256: string } | null;
	readonly seed: number;
	readonly hands: readonly Beat[];
	readonly start: readonly { readonly id: number; readonly role: string }[];
	readonly ticks: number;
	readonly events: readonly CaptureEvent[];
	readonly orders: readonly CaptureOrder[];
	readonly dropped: number;
	readonly final: string;
}

export function linkOf(_scene: SwarmScene, _setting: Setting, _scouts = 5, _town = 5): string {
	return '';
}
export function capture(
	link: string,
	_seconds: number,
	_options: { hands?: readonly Beat[]; table?: unknown; most?: number } = {}
): Capture {
	return {
		...{ link, setting: 'current', inForce: 'current', why: null, artifact: null, seed: 0 },
		...{ hands: [], start: [], ticks: 0, events: [], orders: [], dropped: 0, final: '' }
	};
}
