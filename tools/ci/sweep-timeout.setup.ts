// Runs before every test file (vitest.config.ts `setupFiles`): sweep files get
// the long default limit, whichever command started Vitest (#3971).
import { expect, vi } from 'vitest';

import { isSweepFile, SWEEP_TIMEOUT_MS } from './sweep-timeout.ts';

if (isSweepFile(expect.getState().testPath)) vi.setConfig({ testTimeout: SWEEP_TIMEOUT_MS });
