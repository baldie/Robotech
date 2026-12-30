// The jam observer (#3503) on the real runner, with a wall put in that nobody's way knows of, and taken out again.
import { afterEach, expect, it, vi } from 'vitest';
import type * as Ground from '../../../src/core/earth/openGround';
import type { SwarmCase } from './cases';
import { watchCase } from './jams.frame';
import { make } from './runner';

/** A ring round the player no Invid gets into, while it is up. */
const ring = vi.hoisted(() => ({ x: 0, z: 0, r: 7, up: false }));

vi.mock('../../../src/core/earth/openGround', async (load) => {
	const real = await load<typeof Ground>();
	const made = new WeakMap<Ground.OpenGround, Ground.OpenGround>();
	const walled = (g: Ground.OpenGround): Ground.OpenGround => ({
		...g,
		out(p, reach) {
			const at = g.out(p, reach);
			const [dx, dz] = [at.x - ring.x, at.z - ring.z];
			const d = Math.hypot(dx, dz);
			if (!ring.up || d >= ring.r) return at;
			return { x: ring.x + (dx / d) * ring.r, z: ring.z + (dz / d) * ring.r };
		}
	});
	return {
		...real,
		openGroundOf(...args: Parameters<typeof real.openGroundOf>) {
			const g = real.openGroundOf(...args);
			if (!made.has(g)) made.set(g, walled(g));
			return made.get(g)!;
		}
	};
});
afterEach(() => void (ring.up = false));

const c = make({ scenario: 'stand', town: 5, rng: 1, scouts: 10, seconds: 45 });
const OPENS = 1500;
/** `c` with the ring up from the start till tick `opens`. */
function walledTill(c: SwarmCase, opens: number) {
	Object.assign(ring, { x: c.player.x, z: c.player.z, up: true });
	return watchCase(c, ({ tick }) => {
		if (tick === opens) ring.up = false;
	});
}

it('says nothing of the game as it is', () => {
	const { summary, report } = watchCase(c);
	expect(summary.touched).toBe(10);
	expect(report.suspects).toEqual([]);
});

it('tells the wave held up at the wall, and that it is over once the wall is gone', () => {
	const { summary, report } = walledTill(c, OPENS);
	const opened = (OPENS * 1000) / 60;
	const jam = report.suspects.find((s) => s.cause === 'jam')!;
	expect(jam).toMatchObject({ scope: 'wave', up: 10, goals: ['quarry'], later: 0 });
	expect(jam.toMs).toBeLessThan(opened);
	expect(jam.overMs).toBeGreaterThan(opened);
	expect(jam.overMs).toBeLessThan(opened + 5000);
	expect(Math.hypot(jam.region.x - ring.x, jam.region.z - ring.z)).toBeLessThan(ring.r + 1);
	// They get there after all, though in 20 s not all find room by the player.
	expect(summary.firstContactMs).toBeGreaterThan(opened);
	expect(summary.touched).toBeGreaterThan(5);
	expect(report.suspects.every((s) => s.overMs !== null)).toBe(true);
});
