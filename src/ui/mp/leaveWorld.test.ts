import { afterEach, describe, expect, it, vi } from 'vitest';
import { TOKEN_STORAGE_KEY, type MpClient } from '../../core/net/mp/client';
import { leaveWorld } from './titleJoin';

afterEach(() => vi.unstubAllGlobals());

describe('Leave world (#2213)', () => {
	it('gives up the seat but keeps the token: back in the same wave, whoever was missing in action still is (#3032)', () => {
		const kept = new Map([[TOKEN_STORAGE_KEY, 'a-secret']]);
		vi.stubGlobal('sessionStorage', {
			getItem: (k: string) => kept.get(k) ?? null,
			setItem: (k: string, v: string) => void kept.set(k, v),
			removeItem: (k: string) => void kept.delete(k)
		});
		const did: string[] = [];
		leaveWorld({ close: () => did.push('bye') } as unknown as MpClient, () => did.push('title'));
		expect(did).toEqual(['bye', 'title']);
		expect(kept.get(TOKEN_STORAGE_KEY)).toBe('a-secret');
	});
});
