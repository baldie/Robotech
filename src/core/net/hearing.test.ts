import { describe, expect, it } from 'vitest';
import type { ToldEvent } from '../players/events';
import { SOLO } from '../players/id';
import { createHearing } from './hearing';

/** Something that happened to `player` (this page's own by default). */
const event = (kind: string, player: string = SOLO) =>
	({ kind, who: { player }, at: null, said: { kind } }) as unknown as ToldEvent;

/** One step of a page: what it did, and all it hears of it. */
function step(hearing: ReturnType<typeof createHearing>, tick: number, did: ToldEvent[] = []) {
	const fresh = hearing.stepped(tick, did);
	hearing.given(tick, fresh);
	return [...hearing.take(), ...fresh].map((e) => e.kind);
}

describe('what a page that predicts hears of its steps (#2432)', () => {
	it('its own doing at once, before the server has said a word, and never twice', () => {
		const hearing = createHearing(SOLO);
		expect(step(hearing, 0, [event('form')])).toEqual(['form']);
		expect(step(hearing, 1)).toEqual([]);
		hearing.told(0, [event('form')]);
		expect(step(hearing, 2)).toEqual([]);
	});

	it('what only the server could know, when it is told', () => {
		const hearing = createHearing(SOLO);
		step(hearing, 0);
		hearing.told(0, [event('shield')]);
		expect(step(hearing, 1)).toEqual(['shield']);
		expect(step(hearing, 2)).toEqual([]);
	});

	it('its own doing told by the server first is not heard again when the page gets there', () => {
		const hearing = createHearing(SOLO);
		hearing.told(3, [event('form')]);
		expect(step(hearing, 2)).toEqual(['form']);
		expect(step(hearing, 3, [event('form')])).toEqual([]);
	});

	it("a teammate's doing is never taken for its own", () => {
		const hearing = createHearing(SOLO);
		expect(step(hearing, 0, [event('form')])).toEqual(['form']);
		hearing.told(0, [event('form', 'p7')]);
		expect(step(hearing, 1)).toEqual(['form']);
	});

	it('a new run is not told what the last one did', () => {
		const hearing = createHearing(SOLO);
		hearing.told(0, [event('shield')]);
		hearing.clear();
		expect(step(hearing, 0)).toEqual([]);
	});
});
