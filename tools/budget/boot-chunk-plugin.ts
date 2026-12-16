/* eslint-disable @typescript-eslint/no-unused-vars -- typed stubs for the test-only commit (#1557) */
// The boot-chunk guard in the build (#1559): a typed stub until the code lands.
import type { Plugin } from 'vite';
import type { BootBudget } from './bootChunk.ts';

export interface BootGuardOptions {
	readonly budget?: BootBudget;
	readonly update?: boolean;
	readonly file?: string;
}

export function bootChunkGuard(_options: BootGuardOptions = {}): Plugin {
	return { name: 'robotech-boot-chunk-guard', apply: 'build', generateBundle() {} };
}
