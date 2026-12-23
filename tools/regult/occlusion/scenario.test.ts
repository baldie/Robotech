import { beforeAll, describe, expect, it } from 'vitest';
import { GENERATIONS, type Experiment, type Generation } from '../../../src/core/guide/regultLab';
import { createShield } from '../../../src/core/collision/shield';
import type { Box } from '../../../src/core/collision/proxy';
import type { Quarry } from '../../../src/core/guide/roam';
import type { Vec3 } from '../../../src/core/math';
import { controllers, encounter, hasLine, streetEdge, type Tick } from './scenario';

let labs: Record<Generation, Experiment | null>;
beforeAll(async () => {
	labs = await controllers();
});
const still = (position: Vec3): Quarry => ({ position, afoot: false, forward: null });
const street = streetEdge();
const mirror = streetEdge({ mirror: true });

describe('a Regult at a street edge finishes a shot it can take (#2671)', () => {
	describe.each(GENERATIONS)('%s', (g) => {
		it.each([
			['as reported', street, 4],
			['at full health', street, 6],
			['mirrored', mirror, 4]
		] as const)('shoots the still target in view, %s', (_, scene, hull) => {
			for (const salt of [0, 1]) {
				const o = encounter(scene, scene.lead(hull, salt), labs[g]);
				expect(o.legalShots, 'rounds with a clear line in 50 s').toBeGreaterThan(0);
				expect(o.emptyRun, 'looks in a row ended with no shot').toBeLessThanOrEqual(2);
			}
		});

		it('does the same twice', () => {
			const run = () => encounter(street, street.lead(), labs[g], { seconds: 12 });
			expect(run()).toEqual(run());
		});

		it('leaves for its cover when its shield is beaten down', () => {
			const ticks: Tick[] = [];
			const lead = street.lead(6);
			encounter(
				street,
				{
					...lead,
					roam: {
						...lead.roam!,
						retreat: {
							phase: 'back',
							intent: 'reset',
							ms: 0,
							coolMs: 0,
							rolled: true,
							hitAt: 0,
							sinceMs: 0
						}
					},
					shield: { ...createShield(), hitAt: 0, spent: 100, down: true }
				},
				labs[g],
				{ seconds: 3, tick: (t) => ticks.push(t) }
			);
			expect(ticks[0]!.trace.source).toBe('retreat');
			// Seen or not, its line of fire does not keep it in the open.
			expect(ticks.at(-1)!.lead.position.x).toBeGreaterThan(756);
			expect(ticks.at(-1)!.sees).toBe(false);
		});

		it('loses a target that slips away unseen, and does not follow it round the corner', () => {
			const after = (z: number) => {
				const seen: boolean[] = [];
				// It walks behind the block in view, and once hidden takes one of two ways on.
				const o = encounter(street, street.lead(), labs[g], {
					seconds: 2.5,
					quarry: (ms) =>
						still({
							x: street.target.x + 0.03 * Math.min(ms, 1200),
							y: street.target.y,
							z: ms < 1700 ? street.target.z : z
						}),
					tick: (t) => seen.push(t.sees)
				});
				expect(seen[0]).toBe(true);
				expect(seen.at(-1)).toBe(false);
				return o;
			};
			const a = after(300);
			expect(a.shots).toBe(0);
			expect(a.end).toEqual(after(400).end);
		});

		it('finds another angle when its guns are blocked where its eyes are not', () => {
			// A thin post 20 m off, square on the line from the street edge to the target.
			const lead = street.lead().position;
			const k = 20 / Math.hypot(street.target.x - lead.x, street.target.z - lead.z);
			const post: Box = {
				center: {
					x: lead.x + (street.target.x - lead.x) * k,
					y: 8,
					z: lead.z + (street.target.z - lead.z) * k
				},
				half: { x: 1, y: 8, z: 1 },
				orientation: { x: 0, y: 0, z: 0, w: 1 }
			};
			const scene = streetEdge({ blocks: [post] });
			expect(hasLine(street, street.lead(), still(street.target))).toBe(true);
			expect(hasLine(scene, scene.lead(), still(scene.target))).toBe(false);
			const ticks: Tick[] = [];
			const o = encounter(scene, scene.lead(), labs[g], { tick: (t) => ticks.push(t) });
			expect(o.legalShots).toBeGreaterThan(0);
			expect(o.emptyRun).toBeLessThanOrEqual(2);
			for (const t of ticks)
				if (t.shots) expect(hasLine(scene, t.lead, still(scene.target))).toBe(true);
		});

		it('still backs away firing down an open street', () => {
			// 45 m down its own street, nothing between.
			const pod = street.lead().position;
			const scene = streetEdge({ at: { x: pod.x - 45, y: 11.37, z: pod.z } });
			const lead = scene.lead(6);
			const ticks: Tick[] = [];
			const o = encounter(scene, lead, labs[g], {
				seconds: 8,
				tick: (t) => ticks.push(t)
			});
			expect(o.legalShots).toBeGreaterThan(0);
			expect(ticks.some((t) => t.shots > 0 && t.trace.backing)).toBe(true);
			expect(o.end.position.x - lead.position.x).toBeGreaterThan(15);
		});
	});
});
