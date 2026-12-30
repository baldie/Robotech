import { expect, it } from 'vitest';

import { SWEEP_TIMEOUT_MS } from './sweep-timeout.ts';

// Proves the setup file reached a real sweep file, under every command that runs one.
it('a sweep file with no limit of its own runs under 120 s (#3971)', ({ task }) => {
	expect(task.timeout).toBe(SWEEP_TIMEOUT_MS);
});
