import { afterEach, describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import { shieldState } from './audio-check';

/**
 * A page whose scripts run in this process: what the check evaluates in the
 * browser reads the stub probe on globalThis instead.
 */
function fakePage(): Page {
	const run = (expr: string): unknown => (0, eval)(expr);
	return {
		evaluate: async (expr: string) => run(expr),
		waitForFunction: async (expr: string, _arg: unknown, { timeout }: { timeout: number }) => {
			const end = Date.now() + timeout;
			while (!run(expr)) {
				if (Date.now() > end) throw new Error('timeout');
				await new Promise((r) => setTimeout(r, 10));
			}
		}
	} as unknown as Page;
}

const g = globalThis as { __robotechShield?: unknown };

describe('shieldState (#246 review)', () => {
	afterEach(() => delete g.__robotechShield);

	it("waits for the shield's context to run, as the launch waits for the engine's", async () => {
		let state = 'suspended';
		setTimeout(() => (state = 'running'), 50);
		g.__robotechShield = {
			files: { 'shield_hit.ogg': 'a.ogg', 'shield_hit.m4a': 'a.m4a' },
			state: () => state,
			codec: () => 'ogg'
		};
		const { shield, files } = await shieldState(fakePage());
		expect(shield).toEqual({ state: 'running', codec: 'ogg' });
		expect(Object.keys(files)).toHaveLength(2);
	});

	it('is null when the build exposes no shield probe', async () => {
		expect((await shieldState(fakePage())).shield).toBeNull();
	});
});
