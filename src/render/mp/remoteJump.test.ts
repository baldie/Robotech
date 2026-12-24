// Two players on foot jump, each seen on the other's page (#3003): the contact
// shadow rose with the boots, the gait's floor being the soles' own height.
// Two pages in one room, stepping the real city's run as main.ts does, each
// drawing the other through the wire, the pose track and the gait.
import { expect, it } from 'vitest';
import { getOut, until } from '../../core/net/mp/carPages.checks';
import { pages } from '../../core/net/mp/passengers.checks';
import { createRemoteGait } from './remoteGait';

it.each([
	['in place', 0],
	['running', 1]
])(
	"two players jump %s: neither page draws a shadow at the other's boots in the air",
	(_, forward) => {
		const s = pages.session();
		s.a.hands = getOut;
		until(s, () => !!s.a.run.foot && !s.a.run.drive);
		s.a.hands = s.b.hands = () => ({});
		s.run(40);
		const both = [s.a, s.b] as const;
		const stood = both.map((p) => p.run.foot!.position.y);
		const gaits = [createRemoteGait(), createRemoteGait()] as const;
		const seen: { y: number; floor: number | null | undefined }[][] = [[], []];
		const from = s.h.ticks;
		s.a.hands = s.b.hands = (_run, tick) => ({ foot: { forward, jump: tick === from + 10 } });
		s.run(100, () => {
			for (const page of [0, 1] as const) {
				const pose = s.h.clients[page]!.remotes(s.h.clock.now)[0]!.pose;
				const { y, floor } = gaits[page].step(pose);
				seen[page]!.push({ y, floor });
			}
		});
		for (const page of [0, 1] as const) {
			const ground = stood[1 - page]!;
			const aloft = seen[page]!.filter((f) => f.y > ground + 0.3);
			expect(aloft.length, `page ${page}`).toBeGreaterThan(10);
			expect(aloft.filter((f) => f.floor !== null)).toEqual([]);
			// Stood before it, and landed: under the feet again.
			expect(seen[page]![0]!.floor).toBeCloseTo(ground, 3);
			expect(seen[page]!.at(-1)!.floor).toBe(seen[page]!.at(-1)!.y);
		}
	}
);
