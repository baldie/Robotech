/**
 * Gathers every self-registering `*Audio.wire.ts` beside its sound (#3721).
 * Adding a new Earth or Cyclone sound that reacts to `step`, `frame` or `reset`
 * is adding its `<name>Audio.wire.ts` file with a default `SoundWireFactory`
 * export — no edit to `src/main.ts` required.
 */
/// <reference types="vite/client" />
import type {
	SoundFootstep,
	SoundFrameCtx,
	SoundStepCtx,
	SoundWire,
	SoundWireDeps,
	SoundWireModule
} from './soundWire';

const MODULES = import.meta.glob<SoundWireModule>('./**/*Audio.wire.ts', { eager: true });

/** Builds every wire from `modules` in sorted path order so registration is deterministic. */
export function assembleSoundWires(
	modules: Readonly<Record<string, SoundWireModule>>,
	deps: SoundWireDeps
): SoundWire[] {
	return Object.entries(modules)
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
		.flatMap(([, mod]) => (mod.default ? [mod.default(deps)] : []));
}

export function wireSounds(
	deps: SoundWireDeps,
	extra: readonly SoundWire[] = []
): Required<SoundWire> {
	const wires = [...assembleSoundWires(MODULES, deps), ...extra];
	return {
		step(ctx: SoundStepCtx) {
			for (const wire of wires) wire.step?.(ctx);
		},
		frame(ctx: SoundFrameCtx) {
			for (const wire of wires) wire.frame?.(ctx);
		},
		reset() {
			for (const wire of wires) wire.reset?.();
		},
		footstep(foot: SoundFootstep) {
			return wires.some((wire) => wire.footstep?.(foot) ?? false);
		}
	};
}
