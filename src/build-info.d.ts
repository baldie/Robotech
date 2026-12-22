import type { BuildInfo } from './core/build/builds';

declare global {
	/** Baked in by `tools/build-info-plugin.ts` (#936); undefined under Vitest. */
	const __ROBOTECH_BUILD__: BuildInfo | undefined;
}
