/**
 * One holder at a time in a hosted room (#3033; multiplayer spec section 7.4):
 * two players reach for the one kit, disc or beacon on the same tick over a
 * slow pipe, and one has it on every page; it lies where they leave the world.
 */
import { describe, expect, it } from 'vitest';
import { createBeacon } from '../../beacon/beacon';
import { heldOf, type Dropped, type Item, type ItemKind } from '../../hand/hand';
import { STAND_STILL } from '../../onfoot';
import { afoot, calm } from '../../players/stepWorld.checks';
import { playerIdOf } from '../../players/world';
import type { Run } from '../../run';
import { record } from './script.checks';
import { createSharedRoom } from './sharedRoom.checks';

const bare: Run = { ...afoot(calm), lead: null, waves: null };
const ITEMS: Readonly<Record<ItemKind, Item>> = {
	kit: { kind: 'kit', heldMs: 0, rack: calm.repair!.racks[0]!.building },
	tape: { kind: 'tape' },
	beacon: { kind: 'beacon' }
};

/** `kind` lying at their feet, nobody's. */
function lying(kind: ItemKind): Run {
	const { position } = bare.foot!;
	const { yaw } = bare.foot!;
	const at = {
		...position,
		x: position.x + Math.sin(yaw) * 0.6,
		z: position.z + Math.cos(yaw) * 0.6
	};
	const item: Dropped = { id: 0, item: ITEMS[kind], at, yaw: 0 };
	return {
		...bare,
		hand: { dropped: [item], next: 1 },
		...(kind === 'tape' ? { cassette: { ...bare.cassette!, phase: 'dropped' as const } } : {}),
		...(kind === 'beacon' ? { beacon: { ...createBeacon(), phase: 'dropped' as const } } : {})
	};
}
const PRESS = 30;
const mine = (run: Pick<Run, 'repair' | 'cassette' | 'beacon'>) =>
	heldOf(run.repair, run.cassette, run.beacon)?.kind;

describe.each(['kit', 'tape', 'beacon'] as const)(
	'the one %s in a shared world (#3033)',
	(kind) => {
		it('two reach for it at once on a slow pipe: one has it, on both pages, and leaving puts it down', () => {
			const h = createSharedRoom({
				rules: calm,
				pipe: { delay: 100, jitter: 20 },
				world: { start: () => lying(kind) },
				alive: false,
				script: (_, tick) =>
					record(tick, { foot: STAND_STILL, presses: tick === PRESS ? ['exit'] : [] })
			});
			h.run(PRESS + 60);
			const ids = h.pages.map((p) => p.mp.you!);
			const has = ids.map((id) => mine(h.inside.truth(id)!));
			expect(has.filter(Boolean)).toEqual([kind]);
			expect(h.inside.world!.hand!.dropped).toEqual([]);
			// Each page has its own hand, and the other's, as the room does.
			expect(h.pages.map((p) => mine(p.run!))).toEqual(has);
			h.pages.forEach((p, i) => {
				const other = playerIdOf(h.pages[1 - i]!.mp.token!);
				const seen = p.run!.players![other]!;
				expect('held' in seen ? seen.held : undefined).toBe(has[1 - i]);
			});
			const holder = has.findIndex(Boolean);
			h.pages[holder]!.mp.close();
			h.run(30);
			expect(h.inside.world!.hand!.dropped.map((d) => d.item.kind)).toEqual([kind]);
			expect(h.pages[1 - holder]!.run!.hand!.dropped.map((d) => d.item.kind)).toEqual([kind]);
		});
	}
);
