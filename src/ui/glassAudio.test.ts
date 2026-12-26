import { describe, expect, it, vi } from 'vitest';
import { createGlassAudio, glassFiles, PLACEHOLDERS, synthShatter } from './glassAudio';

describe('the glass sounds (#363)', () => {
	it('takes David’s files, when there are, one variant per name in both codecs', () => {
		expect(
			glassFiles({
				'../../assets/audio/sfx/glass_b.ogg': '/b.ogg',
				'../../assets/audio/sfx/glass_a.m4a': '/a.m4a',
				'../../assets/audio/sfx/glass_a.ogg': '/a.ogg'
			})
		).toEqual([
			{ name: 'glass_a', ogg: '/a.ogg', aac: '/a.m4a' },
			{ name: 'glass_b', ogg: '/b.ogg', aac: null }
		]);
		expect(glassFiles({})).toEqual([]);
	});

	it('makes its placeholders the same every time, each its own, never clipping', () => {
		const offenders: string[] = [];
		const made = Array.from({ length: PLACEHOLDERS }, (_, v) => synthShatter(v, 8000));
		made.forEach((data, v) => {
			let peak = 0;
			for (const x of data) peak = Math.max(peak, Math.abs(x));
			if (!(peak > 0.5 && peak <= 0.8 + 1e-6)) offenders.push(`${v}: peak ${peak}`);
			if (Math.abs(data.at(-1)!) > 1e-3) offenders.push(`${v}: ends on ${data.at(-1)}`);
			if (synthShatter(v, 8000).some((x, i) => x !== data[i]))
				offenders.push(`${v}: not repeatable`);
		});
		if (made[0]!.every((x, i) => x === made[1]![i])) offenders.push('0 and 1 are the same');
		expect(offenders).toEqual([]);
	});

	it('stays silent, and asks for nothing, until the engine’s bus exists', () => {
		const audio = createGlassAudio({ bus: () => null }, { lowPower: false });
		expect(() => audio.frame(0, [{ distance: 5, shop: true }])).not.toThrow();
	});

	it('makes its placeholders for the first break heard with no file in, not before (#3221)', () => {
		let made = 0;
		const node = () => ({
			connect: (to: unknown) => to,
			gain: {},
			playbackRate: {},
			start() {},
			stop() {}
		});
		const ctx = {
			sampleRate: 8000,
			currentTime: 0,
			createBuffer: () => (made++, { copyToChannel() {} }),
			createBufferSource: node,
			createGain: node
		};
		const bus = { ctx, out: {}, outside: {} };
		// The files never come: a page that cannot fetch them, or has not yet.
		vi.stubGlobal(
			'Audio',
			class {
				canPlayType = () => 'probably';
			}
		);
		vi.stubGlobal('fetch', () => new Promise(() => {}));
		const audio = createGlassAudio({ bus: () => bus as never }, { lowPower: false });
		audio.frame(0, []);
		audio.frame(16, []);
		expect(made).toBe(0);
		audio.frame(5000, [{ distance: 5, shop: true }]);
		expect(made).toBe(PLACEHOLDERS);
		audio.frame(9000, [{ distance: 5, shop: true }]);
		expect(made).toBe(PLACEHOLDERS);
		vi.unstubAllGlobals();
	});
});
