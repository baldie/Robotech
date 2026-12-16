/* eslint-disable @typescript-eslint/no-unused-vars -- typed stubs for the test-only commit (#1557) */
// The boot-chunk guard (#1559): a typed stub until the code lands.

export function isMultiplayer(_id: string): boolean {
	return false;
}

export function staticImports(_source: string): string[] {
	return [];
}

export function staticClosure(_entry: string, _read: (path: string) => string | null): string[] {
	return [];
}

export interface BuiltChunk {
	readonly fileName: string;
	readonly isEntry: boolean;
	readonly facadeModuleId: string | null;
	readonly imports: readonly string[];
	readonly moduleIds: readonly string[];
	readonly code: string;
}

export const BOOT_ROOTS: string[] = [];

export function bootChunks(_chunks: readonly BuiltChunk[]): BuiltChunk[] {
	return [];
}

export interface BootMeasure {
	readonly bytes: number;
	readonly multiplayer: readonly string[];
}

export function measureBoot(_chunks: readonly BuiltChunk[]): BootMeasure {
	return { bytes: -1, multiplayer: [] };
}

export interface BootBudget {
	readonly bytes: number;
}

export const BOOT_MARGIN = 0.1;

export function makeBootBudget(_m: BootMeasure, _margin = BOOT_MARGIN): BootBudget {
	return { bytes: 0 };
}

export interface BootVerdict {
	readonly ok: boolean;
	readonly lines: readonly string[];
}

export function judgeBoot(_m: BootMeasure, _budget: BootBudget): BootVerdict {
	return { ok: false, lines: [] };
}
