// The swarm course (#3510) with the ground broken under the Scouts: each break fails for its own reason, and the same again.
import { afterEach, expect, it, vi } from 'vitest';
import type * as Ground from '../../../src/core/earth/openGround';
import { judge, replayFor } from './course';
import { casesOf, seedsOf } from './protocol';
import { groundOf, siteFor } from './scenarios';

/** Round the quarry: a `wall` no way knows of, or ground that `throws` whoever steps on it 9 m off. */
const broken = vi.hoisted(() => ({ x: 0, z: 0, how: null as null | 'wall' | 'throws' }));

vi.mock('../../../src/core/earth/openGround', async (load) => {
	const real = await load<typeof Ground>();
	const made = new WeakMap<Ground.OpenGround, Ground.OpenGround>();
	const R = 7;
	/** `p`, or if it is within `R` of the quarry, `to` metres from them. */
	const off = (p: Ground.Spot, to: number) => {
		const [dx, dz] = [p.x - broken.x, p.z - broken.z];
		const d = Math.hypot(dx, dz);
		if (d >= R || d < 1e-6) return p;
		return { x: broken.x + (dx / d) * to, z: broken.z + (dz / d) * to };
	};
	const walled = (g: Ground.OpenGround): Ground.OpenGround => ({
		...g,
		out(...args) {
			const at = g.out(...args);
			return broken.how === 'wall' ? off(at, R) : at;
		}
	});
	return {
		...real,
		stepOn(...args: Parameters<typeof real.stepOn>) {
			const at = real.stepOn(...args);
			return broken.how === 'throws' ? off(at, R + 9) : at;
		},
		openGroundOf(...args: Parameters<typeof real.openGroundOf>) {
			const g = real.openGroundOf(...args);
			if (!made.has(g)) made.set(g, walled(g));
			return made.get(g)!;
		}
	};
});
afterEach(() => void (broken.how = null));

const TOWN = 'development-01';
const town = seedsOf('development', { purpose: 'course' }).get(TOWN)!;
const caseOf = (total: number) =>
	casesOf('development', [TOWN], [{ total, leaders: 0 }]).find((o) => o.kind === 'choke')!;
/** The ground is found and proved while it is whole; it breaks where the quarry stands. */
const { site } = siteFor(caseOf(1), 'main', groundOf(town));
const judged = (how: typeof broken.how, total = 1) => {
	Object.assign(broken, { x: site!.player.x, z: site!.player.z, how });
	return judge(caseOf(total), 'shipped');
};

it('passes whole', () => {
	expect(judged(null)).toMatchObject({ outcome: 'played', failures: [], advice: [] });
});

it('fails for a loop, and nothing else, at a wall it cannot see; and again when replayed', () => {
	const first = judged('wall');
	expect(first).toMatchObject({ outcome: 'failed', plays: 4 });
	expect(first.failures).toHaveLength(1);
	const [f] = first.failures;
	const { id, rng } = caseOf(1);
	expect(f).toMatchObject({ cause: 'loop', case: id, mode: 'shipped', town, rng, ids: [1] });
	expect(f!.evidence).toMatch(/^stuck of a straggler/);
	expect(f!.ticks![1] - f!.ticks![0]).toBeGreaterThan(1200);
	expect(f!.replay).toBe(replayFor(id, 'shipped'));
	expect(judged('wall')).toEqual(first);
});

it('fails for the jam of a whole wave at that wall', () => {
	const { failures } = judged('wall', 16);
	expect(new Set(failures.map((f) => f.cause))).toEqual(new Set(['loop']));
	const jam = failures.find((f) => f.evidence.startsWith('jam of a wave'));
	expect(jam!.ids.length).toBeGreaterThanOrEqual(3);
}, 60_000);

it('fails for an illegal step where it is thrown further than legs go', () => {
	const { failures } = judged('throws');
	expect(failures[0]).toMatchObject({ cause: 'illegal', ids: [1] });
	expect(failures[0]!.evidence).toContain('m in a tick');
	expect(failures.map((f) => f.cause)).not.toContain('nondeterminism');
});
