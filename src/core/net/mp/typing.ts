/**
 * The typing marker (#2240, spec section 7.3). Stub for the failing tests.
 */
import type { SayBucket } from './chat';

export const TYPING_IDLE_MS = 10_000;
export const TYPING_PER_SECOND = 2;
export const TYPING_BURST = 2;

export function isTyping(_open: boolean, _lastKeyMs: number | null, _nowMs: number): boolean {
	return false;
}

export function typingBucket(tick: number): SayBucket {
	return { tokens: 0, at: tick };
}

export function takeTyping(bucket: SayBucket, _tick: number): { ok: boolean; bucket: SayBucket } {
	return { ok: false, bucket };
}

export interface TypingSender {
	update(on: boolean, nowMs: number): boolean | null;
	reset(): void;
}

export function createTypingSender(): TypingSender {
	return { update: () => null, reset: () => {} };
}
