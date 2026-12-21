import { describe, expect, it } from 'vitest';
import { CHAT_MAX, SAY_BURST, cleanChat, sayBucket, takeSay, type SayBucket } from './chat';

describe('chat cleaning (#2239, spec section 7.3)', () => {
	it('cuts a line to 80 characters, counting characters, not code units', () => {
		expect(cleanChat('a'.repeat(200))).toBe('a'.repeat(CHAT_MAX));
		const astral = '🚀'.repeat(100);
		expect([...cleanChat(astral)]).toHaveLength(CHAT_MAX);
	});

	it('takes the name rules on characters: NFKC, control, zero-width and direction marks gone, spaces collapsed', () => {
		expect(cleanChat('  hello\u200b \u202eworld\u0007\n\tthere  ')).toBe('hello world there');
		expect(cleanChat('ｆｏｌｌｏｗ ｍｅ')).toBe('follow me');
	});

	it('is empty for nothing, only spaces, or not a string', () => {
		expect(cleanChat('')).toBe('');
		expect(cleanChat(' \u200b\t ')).toBe('');
		expect(cleanChat(42)).toBe('');
		expect(cleanChat(null)).toBe('');
	});

	it('stars whole listed words, look-alikes too, and lets "Scunthorpe" pass', () => {
		expect(cleanChat('oh shit, watch out')).toBe('oh ****, watch out');
		expect(cleanChat('SH1T happens')).toBe('**** happens');
		expect(cleanChat('Scunthorpe and Essex')).toBe('Scunthorpe and Essex');
	});

	it('a line of nothing but listed words is stars, not "Pilot"', () => {
		expect(cleanChat('shit')).toBe('****');
	});

	it('keeps markup as plain characters: it is only ever set as text', () => {
		expect(cleanChat('<img src=x onerror=alert(1)>')).toBe('<img src=x onerror=alert(1)>');
	});
});

describe('the say bucket: one a second, a burst of two (#2239, spec section 7.3)', () => {
	const say = (b: SayBucket, tick: number) => takeSay(b, tick);

	it('takes two at once from a full bucket and refuses the third', () => {
		let b = sayBucket(0);
		const got: boolean[] = [];
		for (let i = 0; i < SAY_BURST + 1; i++) {
			const r = say(b, 0);
			got.push(r.ok);
			b = r.bucket;
		}
		expect(got).toEqual([true, true, false]);
	});

	it('refills one a second on the 60 Hz tick', () => {
		let b = sayBucket(0);
		b = say(b, 0).bucket;
		b = say(b, 0).bucket;
		expect(say(b, 59).ok).toBe(false);
		const r = say(b, 60);
		expect(r.ok).toBe(true);
		expect(say(r.bucket, 61).ok).toBe(false);
	});

	it('never holds more than the burst, however long it was quiet', () => {
		let b = sayBucket(0);
		const got: boolean[] = [];
		for (let i = 0; i < 4; i++) {
			const r = say(b, 6000);
			got.push(r.ok);
			b = r.bucket;
		}
		expect(got).toEqual([true, true, false, false]);
	});

	it('a refused say takes nothing: a flood does not push the next line further away', () => {
		let b = sayBucket(0);
		b = say(b, 0).bucket;
		b = say(b, 0).bucket;
		for (let t = 1; t < 60; t++) b = say(b, t).bucket;
		expect(say(b, 60).ok).toBe(true);
	});
});
