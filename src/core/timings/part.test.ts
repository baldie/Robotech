// What a session may hold (#3864): a fixed list, and nothing on it that could
// carry a name, chat, an address, the unlock word or typed text.
import { describe, expect, it } from 'vitest';
import {
	BODIES,
	firstFrameOf,
	browserName,
	chipName,
	dayOf,
	isPart,
	KINDS,
	optionWords,
	sharedOptions,
	TIMINGS,
	type Near
} from './part';
import { freeze, load, part, stretch } from './part.fixture';

describe('a part of a session (#3864)', () => {
	it('is the fixed list, and is refused with a field more or a field less, at any depth', () => {
		expect(isPart(part())).toBe(true);
		expect(isPart(JSON.parse(JSON.stringify(part())))).toBe(true);
		const less = Object.fromEntries(Object.entries(part()).filter(([k]) => k !== 'chip'));
		for (const bad of [
			null,
			[],
			'part',
			less,
			{ ...part(), name: 'Rick' },
			{ ...part(), v: 2 },
			part({ stretches: [{ ...stretch(), world: 'Friends' } as never] }),
			part({ stretches: [stretch({ near: { rick: 1 } as unknown as Near })] }),
			part({ freezes: [{ ...freeze(), chat: 'hello' } as never] })
		])
			expect(isPart(bad), JSON.stringify(bad)).toBe(false);
	});

	it('refuses text where a word is due: an address, a sentence, a time of day', () => {
		expect(isPart(part())).toBe(true);
		for (const over of [
			{ id: 'https://x.y' },
			{ day: '2026-12-30T21:14:00Z' },
			{ day: '2026-13-45' },
			{ build: 'my build, David' },
			{ browser: 'Mozilla/5.0 (Linux; Android 14; Pixel 7)' },
			{ chip: 'see https://evil.example/x' },
			{ chip: 'x'.repeat(200) },
			{ screen: 'big' },
			{ options: ['mpserver=wss://10.0.0.7:4188'] },
			{ options: ['just some typed words'] },
			{ device: 'tablet' as never }
		])
			expect(isPart(part(over)), JSON.stringify(over)).toBe(false);
		expect(isPart(part({ freezes: [freeze({ after: ['said: hello there'] })] }))).toBe(false);
	});

	it('refuses numbers that are no measurement, and lists past their length', () => {
		expect(isPart(part({ stretches: [stretch({ gpu: 'unknown', wave: null, fell: null })] }))).toBe(
			true
		);
		for (const s of [
			stretch({ p95: Number.NaN }),
			stretch({ p95: -1 }),
			stretch({ cpu: 'fast' as never }),
			stretch({ frames: 1.5 }),
			stretch({ seconds: 1e9 })
		])
			expect(isPart(part({ stretches: [s] }))).toBe(false);
		const many = Array.from({ length: TIMINGS.stretches + 1 }, () => stretch());
		expect(isPart(part({ stretches: many }))).toBe(false);
		expect(isPart(part({ stretches: [] }))).toBe(false);
	});

	it('says how the device paced itself, what was on screen and what plays it again (Mach, #3864)', () => {
		expect(isPart(part({ seed: 5, firstFrame: 'unknown' }))).toBe(true);
		for (const bad of [
			part({ seed: 'the shared one' as never }),
			part({ stretches: [stretch({ drawn: 'a big window' })] }),
			part({ stretches: [stretch({ shown: -1 })] }),
			part({ freezes: [freeze({ since: Number.NaN })] })
		])
			expect(isPart(bad)).toBe(false);
	});

	it('says how long each place took and what sets the supplies, as numbers and set words only (Mach, #3864)', () => {
		const { loads } = part();
		expect(isPart(part({ loads: [load({ ms: 'unknown' }), load({ from: 'join' })] }))).toBe(true);
		expect(isPart(part({ stretches: [stretch({ supply: null })] }))).toBe(true);
		for (const bad of [
			part({ loads: [load({ from: 'the shared world' as never })] }),
			part({ loads: [load({ place: 'Friends' as never })] }),
			part({ loads: [{ ...load(), world: 'Friends' } as never] }),
			part({ loads: [load({ ms: -1 })] }),
			part({ loads: Array.from({ length: TIMINGS.loads + 1 }, () => load()) }),
			part({ loads: loads![0] as never }),
			part({ stretches: [stretch({ supply: { seed: 1.5, draw: 0 } })] }),
			part({ stretches: [stretch({ supply: { seed: 5, draw: 0, world: 'x' } as never })] }),
			part({ freezes: [freeze({ supply: { seed: 5, draw: -1 } })] })
		])
			expect(isPart(bad), JSON.stringify(bad)).toBe(false);
	});

	it('still takes a part from before those were sent: one waiting on a device, or a copy kept', () => {
		// JSON leaves out what is undefined, as an older page never said it.
		const older = {
			...part(),
			loads: undefined,
			stretches: [{ ...stretch(), supply: undefined }],
			freezes: [{ ...freeze(), supply: undefined }]
		};
		const said = JSON.stringify(older);
		expect(said).not.toMatch(/loads|supply/);
		expect(isPart(JSON.parse(said))).toBe(true);
	});

	it("takes a stretch with the chip's own speed, and one from before it was sent (#4561)", () => {
		const timed = (chip: unknown) =>
			part({ stretches: [Object.assign(stretch(), { chip }) as never] });
		expect(isPart(timed(0.31))).toBe(true);
		// The fixture's stretch is one from before.
		expect(stretch()).not.toHaveProperty('chip');
		expect(isPart(part({ stretches: [stretch()] }))).toBe(true);
		for (const bad of [-1, Number.NaN, 'Adreno', 'unknown', null, 1e9])
			expect(isPart(timed(bad)), String(bad)).toBe(false);
	});

	it("leaves the link's seeds out of a shared world's options", () => {
		expect(sharedOptions(['hotwire=on', 'cityseed=5', 'supplyseed=7', 'supplydraw=2'])).toEqual([
			'hotwire=on'
		]);
	});

	it('a first frame the page waited for in the background is unknown, and never spoils the part', () => {
		expect(firstFrameOf(2140, false)).toBe(2140);
		expect(firstFrameOf(2140, true)).toBe('unknown');
		expect(firstFrameOf(null, false)).toBe('unknown');
		expect(isPart(part({ firstFrame: firstFrameOf(5e6, false) }))).toBe(true);
	});

	it('fits its limit at its largest', () => {
		const near = Object.fromEntries(KINDS.map((k) => [k, 100])) as Near;
		const big = part({
			loads: Array.from({ length: TIMINGS.loads }, () => load({ ms: 123_456 })),
			chip: 'x'.repeat(120),
			options: Array.from({ length: 40 }, (_, i) => `someswitch${i}=somevalue${i}`),
			stretches: Array.from({ length: TIMINGS.stretches }, () =>
				stretch({
					clock: 12345.6,
					near,
					bodies: BODIES,
					p99: 1234.5,
					worst: 12345.6,
					...{ chip: 123.45 },
					supply: { seed: 2 ** 32 - 1, draw: 999 }
				})
			),
			freezes: Array.from({ length: TIMINGS.freezes }, () =>
				freeze({
					near,
					supply: { seed: 2 ** 32 - 1, draw: 999 },
					after: Array.from({ length: 10 }, () => 'intruderFire')
				})
			)
		});
		expect(isPart(big)).toBe(true);
		expect(JSON.stringify(big).length).toBeLessThanOrEqual(TIMINGS.bytes);
	});

	it('keeps only link words from the options line, and says a hidden value is hidden', () => {
		expect(optionWords('all at default')).toEqual([]);
		expect(
			optionWords(
				'Hot-wire cars: On (?hotwire=on); Shadows: Off (?shadows=off&cityshadows=off); in the link: cityseed=5, mpserver=(not shown), 2 not shown'
			)
		).toEqual(['hotwire=on', 'shadows=off', 'cityshadows=off', 'cityseed=5', 'mpserver=hidden']);
	});

	it('names the browser and the chip, and never copies the whole of either', () => {
		const android =
			'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
		const iphone =
			'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1';
		const windows =
			'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0';
		expect(browserName(android)).toBe('Chrome 143 on Android');
		expect(browserName(iphone)).toBe('Safari 19 on iOS');
		expect(browserName(windows)).toBe('Edge 143 on Windows');
		expect(browserName('something odd')).toBe('unknown');
		expect(chipName('ANGLE (NVIDIA, NVIDIA GeForce RTX 3080 (0x2206) Direct3D11)')).toBe(
			'ANGLE (NVIDIA, NVIDIA GeForce RTX 3080 (0x2206) Direct3D11)'
		);
		for (const odd of ['', 'https://evil.example/"<b>', 'y'.repeat(500)])
			expect(isPart(part({ chip: chipName(odd), browser: browserName(odd) })), odd).toBe(true);
	});

	it("takes the day from the device's own calendar", () => {
		expect(dayOf(new Date(2026, 11, 30, 23, 59))).toBe('2026-12-30');
		expect(dayOf(new Date(2027, 0, 2, 0, 1))).toBe('2027-01-02');
	});
});
