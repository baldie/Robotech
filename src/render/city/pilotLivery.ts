/* eslint-disable @typescript-eslint/no-unused-vars -- typed stubs; the code commit fills them in */
/**
 * The pilot's helmet stripe in the player's colour (#1578, #1550 A): the
 * shader side of core/multiplayer/livery, which it mirrors. Stub: tests first.
 */
import type { Livery } from '../../core/multiplayer/livery';

/** Declarations and the `livery()` function the prop fragment calls under `LIVERY`. */
export const LIVERY_GLSL = '';

/** What a pilot material adds for a livery: nothing for red, so today's shader is unchanged. */
export function pilotLivery(_livery: Livery): {
	defines: string[];
	uniforms: string[];
	shift: number;
} {
	return { defines: ['#define LIVERY'], uniforms: [], shift: 1 };
}
