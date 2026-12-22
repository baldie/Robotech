import { describe, expect, it } from 'vitest';
import {
	BOLT_CORE,
	BOLT_RIM,
	BURST_POINTS,
	BURSTS,
	boltOutline,
	burstOutline,
	createDrawingClock,
	KANADA,
	killPhase,
	noise,
	pickGunFx,
	tickDrawing
} from './fx';

describe('pickGunFx (#588)', () => {
	it('draws the Kanada way by default, and today clean only when asked', () => {
		expect(pickGunFx('')).toBe('kanada');
		expect(pickGunFx('?gunfx=kanada')).toBe('kanada');
		expect(pickGunFx('?gunfx=Clean')).toBe('clean');
		expect(pickGunFx('?gunfx=nonsense')).toBe('kanada');
	});
});

describe('noise', () => {
	it('is the same for the same numbers, in [0, 1), and spread', () => {
		expect(noise(3, 9)).toBe(noise(3, 9));
		let lo = 1;
		let hi = 0;
		const seen = new Set<number>();
		for (let i = 0; i < 400; i++) {
			const n = noise(i, 17);
			expect(n).toBeGreaterThanOrEqual(0);
			expect(n).toBeLessThan(1);
			lo = Math.min(lo, n);
			hi = Math.max(hi, n);
			seen.add(Math.floor(n * 10));
		}
		expect(lo).toBeLessThan(0.05);
		expect(hi).toBeGreaterThan(0.95);
		expect(seen.size).toBe(10);
	});
});

describe('the drawing clock: ones and twos, never a pattern', () => {
	const run = (reduced: boolean) => {
		const clock = createDrawingClock();
		const holds: number[] = [];
		let last = clock.drawing;
		let held = 0;
		for (let f = 0; f < 600; f++) {
			tickDrawing(clock, 1000 / 60, reduced);
			held += 1000 / 60;
			if (clock.drawing !== last) {
				holds.push(Math.round(held / KANADA.frameMs));
				held = 0;
				last = clock.drawing;
			}
		}
		return holds;
	};
	it('changes drawing on ones and on twos, mixed, at about 24 drawings a second or under', () => {
		const holds = run(false);
		expect(holds.length).toBeGreaterThan(150);
		expect(holds.length).toBeLessThan(241);
		expect(holds.filter((h) => h === 1).length).toBeGreaterThan(30);
		expect(holds.filter((h) => h === 2).length).toBeGreaterThan(20);
	});
	it('holds on twos and threes under reduced motion: fewer, slower changes', () => {
		const holds = run(true);
		expect(holds.length).toBeLessThan(130);
		// The first drawing is up before the clock knows; every one after holds two or three.
		expect(Math.min(...holds.slice(1))).toBeGreaterThanOrEqual(2);
	});
	it('stands still while nothing moves (a hit-stop freeze is a hold)', () => {
		const clock = createDrawingClock();
		tickDrawing(clock, 0, false);
		tickDrawing(clock, Number.NaN, false);
		expect(clock.drawing).toBe(0);
	});
	it('never spins on a huge frame', () => {
		const clock = createDrawingClock();
		tickDrawing(clock, 60_000, false);
		expect(clock.drawing).toBeLessThan(40);
	});
});

describe('a bolt: uneven, ragged, a new drawing each time', () => {
	const out = new Float32Array((BOLT_RIM + BOLT_CORE) * 2);
	it('has a pointed tail and head, and sides that stay sides', () => {
		for (let seed = 0; seed < 50; seed++) {
			boltOutline(out, seed);
			for (let v = 0; v < BOLT_RIM; v++) {
				const along = out[v * 2]!;
				const across = out[v * 2 + 1]!;
				expect(Math.abs(along)).toBeLessThanOrEqual(0.5 + 1e-6);
				if (v > 0 && v < BOLT_RIM / 2) expect(across).toBeGreaterThan(0);
				if (v > BOLT_RIM / 2) expect(across).toBeLessThan(0);
			}
			expect(out[0]).toBeLessThan(-0.45);
			expect(out[(BOLT_RIM / 2) * 2]).toBeGreaterThan(0.45);
		}
	});
	it('keeps its core inside the rim', () => {
		for (let seed = 0; seed < 50; seed++) {
			boltOutline(out, seed);
			let rim = 0;
			for (let v = 0; v < BOLT_RIM; v++) rim = Math.max(rim, Math.abs(out[v * 2 + 1]!));
			for (let v = BOLT_RIM; v < BOLT_RIM + BOLT_CORE; v++) {
				expect(Math.abs(out[v * 2]!)).toBeLessThan(0.5);
				expect(Math.abs(out[v * 2 + 1]!)).toBeLessThan(rim);
			}
		}
	});
	it('is redrawn: two seeds never draw the same bolt', () => {
		boltOutline(out, 1);
		const a = Array.from(out);
		boltOutline(out, 2);
		expect(Array.from(out)).not.toEqual(a);
	});
});

describe('a burst: a lopsided star with a few long spikes', () => {
	const out = new Float32Array(BURST_POINTS * 2);
	for (const kind of Object.keys(BURSTS) as (keyof typeof BURSTS)[]) {
		it(`draws ${kind} round the turn, in order, never a regular star`, () => {
			const longest: number[] = [];
			for (let seed = 0; seed < 40; seed++) {
				burstOutline(out, seed, BURSTS[kind]);
				let prev = -Infinity;
				const spikes: number[] = [];
				for (let i = 0; i < BURST_POINTS; i++) {
					const angle = out[i * 2]!;
					expect(angle).toBeGreaterThan(prev);
					prev = angle;
					const r = out[i * 2 + 1]!;
					expect(r).toBeGreaterThan(0);
					if (i % 2 === 0) spikes.push(r);
					else
						expect(r).toBeLessThan(
							Math.min(out[i * 2 - 1]!, out[((i + 1) % BURST_POINTS) * 2 + 1]!)
						);
				}
				expect(prev - out[0]!).toBeLessThan(Math.PI * 2);
				// Lopsided: its longest spike is well past its shortest.
				expect(Math.max(...spikes) / Math.min(...spikes)).toBeGreaterThan(1.25);
				longest.push(Math.max(...spikes));
			}
			// And each drawing is its own.
			expect(new Set(longest.map((l) => l.toFixed(3))).size).toBeGreaterThan(10);
		});
	}
});

describe('the kill: a hold on a strong shape, then the release', () => {
	it('holds small, bursts big, then thins as it goes', () => {
		const hold = killPhase(0);
		expect(hold.phase).toBe('hold');
		expect(killPhase(KANADA.killHoldMs - 1).phase).toBe('hold');
		const burst = killPhase(KANADA.killHoldMs + 1, 600);
		expect(burst.phase).toBe('release');
		expect(burst.radius).toBeGreaterThan(1);
		expect(hold.radius).toBeLessThan(burst.radius / 2);
		const late = killPhase(590, 600);
		expect(late.radius).toBeLessThan(1);
		expect(late.thin).toBe(true);
		expect(burst.thin).toBe(false);
	});
	it('steps, never tweens: a handful of sizes over the whole life', () => {
		const sizes = new Set<number>();
		for (let ms = 0; ms < 600; ms += 1) sizes.add(killPhase(ms, 600).radius);
		expect(sizes.size).toBeLessThanOrEqual(4);
	});
});
