import { describe, expect, it } from 'vitest';
import { FAR, SHARD_POINTS, SHARDS, shardAt, shardWeb, strike, toFrame } from './shards';

/** The shader's seed from a pane's 0..1 seed, as glassView hands it over (steady steps, #486). */
const shaderSeed = (w: number) => Math.round(w * 65536) * (97 / 65536);
const seeds = Array.from({ length: 48 }, (_, i) => shaderSeed(((i * 2654435761) % 65536) / 65536));

/** The pane on a grid: 1 where a shard is gone. */
function mask(w: number, h: number, look: number, seed: number, n = 40): Uint8Array {
	const web = shardWeb(w, h, look, seed);
	const out = new Uint8Array(n * n);
	for (let j = 0; j < n; j++)
		for (let i = 0; i < n; i++)
			out[j * n + i] = shardAt(web, ((i + 0.5) / n) * w, ((j + 0.5) / n) * h).hole > 0 ? 1 : 0;
	return out;
}

describe('a broken pane cracks into shards (#565)', () => {
	it('has a strike, and rings of points inside the frame, as many as its sectors', () => {
		for (const seed of seeds) {
			const web = shardWeb(1.6, 2.2, 0, seed);
			expect(web).toHaveLength(SHARD_POINTS);
			const drawn = web.filter((p) => p.x !== FAR);
			expect(drawn.length).toBeGreaterThanOrEqual(1 + SHARDS.rings.length * SHARDS.sectors[0]);
			for (const p of drawn) {
				expect(p.x).toBeGreaterThanOrEqual(0);
				expect(p.x).toBeLessThanOrEqual(1.6);
				expect(p.y).toBeGreaterThanOrEqual(0);
				expect(p.y).toBeLessThanOrEqual(2.2);
			}
			// The strike's own shard is always gone.
			expect(web[0]!.gone).toBe(true);
		}
	});

	it('leaves a hole whose edge is not a circle: rays from the strike cross glass and hole again', () => {
		let notStar = 0;
		for (const seed of seeds) {
			const [w, h] = [1.6, 2.2];
			const web = shardWeb(w, h, 0, seed);
			const [cx, cy] = strike(w, h, 0, seed);
			const reach: number[] = [];
			let crossed = false;
			for (let r = 0; r < 64; r++) {
				const a = (r / 64) * Math.PI * 2;
				const dx = Math.cos(a),
					dy = Math.sin(a);
				const edge = toFrame(cx, cy, dx, dy, w, h);
				let first = -1,
					flips = 0,
					was = true;
				for (let t = 0; t <= 1; t += 1 / 200) {
					const hole = shardAt(web, cx + dx * edge * t, cy + dy * edge * t).hole > 0;
					if (hole !== was) {
						flips++;
						if (first < 0) first = t;
						was = hole;
					}
				}
				reach.push(first < 0 ? 1 : first);
				if (flips >= 2) crossed = true;
			}
			if (crossed) notStar++;
			// How far the hole reaches toward the frame varies a lot round the strike.
			const mean = reach.reduce((a, b) => a + b, 0) / reach.length;
			const sd = Math.sqrt(reach.reduce((a, b) => a + (b - mean) ** 2, 0) / reach.length);
			expect(sd / mean).toBeGreaterThan(0.1);
		}
		// A star-shaped hole (#363's) is crossed once by every ray; these mostly are not.
		expect(notStar / seeds.length).toBeGreaterThan(0.5);
	});

	it('loses shards of very different sizes', () => {
		for (const seed of seeds.slice(0, 16)) {
			const web = shardWeb(1.6, 2.2, 0, seed);
			const area = new Map<number, number>();
			const n = 80;
			for (let j = 0; j < n; j++)
				for (let i = 0; i < n; i++) {
					const at = shardAt(web, ((i + 0.5) / n) * 1.6, ((j + 0.5) / n) * 2.2);
					if (at.hole > 0) area.set(at.index, (area.get(at.index) ?? 0) + 1);
				}
			const sizes = [...area.values()];
			expect(sizes.length).toBeGreaterThanOrEqual(4);
			expect(Math.max(...sizes) / Math.min(...sizes)).toBeGreaterThan(3);
		}
	});

	it('never breaks two panes alike', () => {
		for (const look of [0, 1, 2, 3]) {
			const masks = seeds.slice(0, 24).map((s) => mask(1.6, 2.2, look, s));
			for (let a = 0; a < masks.length; a++)
				for (let b = a + 1; b < masks.length; b++) {
					let differ = 0;
					for (let k = 0; k < masks[a]!.length; k++) if (masks[a]![k] !== masks[b]![k]) differ++;
					expect(differ / masks[a]!.length).toBeGreaterThan(0.04);
				}
		}
	});

	it('holds its shape through the seed’s rounding (#486): a hair off is the same web', () => {
		for (const w of [0.123456, 0.5, 0.987654]) {
			const exact = Math.round(w * 65536) / 65536;
			const a = mask(1.2, 1.8, 0, shaderSeed(exact));
			const b = mask(1.2, 1.8, 0, shaderSeed(exact + 3e-7));
			expect(b).toEqual(a);
		}
	});

	it('by look: blown out loses most, punched through keeps most, daggers hang from the top, a sheet stands', () => {
		const gone = (look: number) =>
			seeds.reduce((sum, s) => sum + mask(1.6, 2.2, look, s).reduce((a, b) => a + b, 0), 0) /
			(seeds.length * 1600);
		expect(gone(0)).toBeGreaterThan(0.45);
		expect(gone(1)).toBeLessThan(0.3);
		expect(gone(1)).toBeGreaterThan(0.02);
		// Look 2: the glass left is mostly above the strike.
		let above = 0,
			below = 0;
		for (const s of seeds) {
			const m = mask(1.6, 2.2, 2, s);
			for (let j = 0; j < 40; j++)
				for (let i = 0; i < 40; i++)
					if (!m[j * 40 + i]) {
						if (j / 40 > 0.28) above++;
						else below++;
					}
		}
		expect(above).toBeGreaterThan(below);
		// Look 3 keeps more than look 0: its corner.
		expect(gone(3)).toBeLessThan(gone(0));
	});
});
