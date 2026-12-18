/**
 * The foes' shields (#796, core/combat/foeShield): the player's own bubble
 * (render/shield) around each city foe whose shield a hit has lit, flaring
 * on the side the fire came from, blue, yellow or red by charge. Sized to
 * wrap the whole mech, legs and all: the foe's position is its body
 * (core/foes/pods), so a walker's bubble reaches down past its feet, where
 * the street hides it.
 *
 * Bubbles are made the first time a foe of that model needs one and kept
 * for the run: a wave is a handful of foes. A dark bubble is disabled, so a
 * fight without hits draws none.
 */
import type { Scene } from '@babylonjs/core/scene';
import type { ShieldState, ShieldTuning } from '../core/collision/shield';
import type { FoeModelId } from '../core/foes/pods';
import type { Vec3 } from '../core/math';
import { createShieldBubble, type ShieldBubble } from './shield';

/** Each model's bubble radius, metres: its body to its furthest part (Canon.md heights). */
export const FOE_SHIELD_RADIUS: Readonly<Record<FoeModelId, number>> = {
	// Its body rides 13 m up on its legs (core/foes/pods FOE_LOOKS); the launchers top it at 18.67 m.
	regult: 13.5,
	// 10.5 m up, 16.55 m tall.
	glaug: 11.5,
	// The power armour, 16.75 m, flying: its body near the middle.
	queadluun: 10,
	// Miriya (#1289), 18.67 m, flying: her pivot 8.4 m over her soles, her crest 10.3 m over it.
	miriya: 11,
	// The Torrak (#1836), 18.67 m: its torso 11.1 m up, its arms 8 m out each side.
	torrak: 13,
	// The Male Power Armor (#2047), 16.4 m: its torso 10.5 m up, its gun arm 7.9 m out.
	battlesuit: 10
};

/** Where the flare's core sits on a foe's bubble (render/shield spotWindow): on the side that was hit. */
const SPOT = { from: 0.6, peak: 0.9 } as const;

export interface FoeShieldDraw {
	/** The foe's body, drawn where it is this frame. */
	readonly position: Vec3;
	readonly shield: ShieldState;
	readonly model: FoeModelId;
}

export interface FoeShieldView {
	/** Draws every foe's shield as it is at `atMs` (the run's clock); the rest go dark. */
	frame(foes: readonly FoeShieldDraw[], atMs: number): void;
	/** Every bubble dark. */
	reset(): void;
}

export function createFoeShieldView(
	scene: Scene,
	tuning: ShieldTuning,
	{ tinted = true }: { tinted?: boolean } = {}
): FoeShieldView {
	const pools: Record<FoeModelId, ShieldBubble[]> = {
		regult: [],
		glaug: [],
		queadluun: [],
		miriya: [],
		torrak: [],
		battlesuit: []
	};
	const used: Record<FoeModelId, number> = {
		regult: 0,
		glaug: 0,
		queadluun: 0,
		miriya: 0,
		torrak: 0,
		battlesuit: 0
	};
	const bubble = (model: FoeModelId, i: number): ShieldBubble => {
		const pool = pools[model];
		while (pool.length <= i) {
			pool.push(
				createShieldBubble(scene, tuning, 0, {
					tinted,
					radius: FOE_SHIELD_RADIUS[model],
					spot: SPOT,
					name: `Foe shield ${model} ${pool.length}`
				})
			);
		}
		return pool[i]!;
	};
	const reset = () => {
		for (const pool of Object.values(pools)) for (const b of pool) b.reset();
	};
	return {
		frame(foes, atMs) {
			// Every model's count back to zero, so a new model can't leak a bubble a frame.
			for (const model of Object.keys(used) as FoeModelId[]) used[model] = 0;
			for (const foe of foes)
				bubble(foe.model, used[foe.model]++).frame(foe.position, foe.shield, atMs);
			for (const model of Object.keys(pools) as FoeModelId[]) {
				const pool = pools[model];
				for (let i = used[model]; i < pool.length; i++) pool[i]!.reset();
			}
		},
		reset
	};
}
