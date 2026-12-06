import { describe, expect, it } from 'vitest';
import { Tools } from '@babylonjs/core/Misc/tools';
import config from '../../vitest.config';

/**
 * Issue #15. `tools/assets/babylon.ts` installs process-wide shims for the asset
 * pipeline (a `file://` XMLHttpRequest, a `Tools.LoadScript` that refuses every
 * URL, quieter logging) and leaves them in place on purpose. The only thing
 * keeping them out of render tests is Vitest's per-file isolation, so this
 * pins both the setting and its effect.
 */
describe('test isolation', () => {
	it('is not switched off in vitest.config.ts', () => {
		const test = config.test ?? {};
		expect(test.isolate).not.toBe(false);
	});

	it('keeps the asset pipeline shims out of render tests', () => {
		// Node has no XMLHttpRequest of its own; one here leaked from tools/assets.
		expect((globalThis as { XMLHttpRequest?: unknown }).XMLHttpRequest).toBeUndefined();
		expect(Tools.LoadScript.name).not.toBe('loadLocalScript');
	});
});
