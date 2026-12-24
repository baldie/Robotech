/** What the held throw's tests read (#2870): a car as its thrower's page draws it, and as the room has it. */
import { expect } from 'vitest';
import type { Vec3 } from '../../math';
import type { View } from '../view';
import type { createSharedRoom } from './sharedRoom.checks';

export interface CarSeen {
	/** By the run's clock, from the release on. */
	readonly page: ReadonlyMap<number, Vec3>;
	readonly room: ReadonlyMap<number, Vec3>;
	/** Ticks the room had it in the air and did not move it. */
	readonly held: number;
}

/** Runs the room of `h` on `ticks`, and what became of car `id`, hurled by its first seat. */
export function watchCar(
	h: ReturnType<typeof createSharedRoom>,
	id: number,
	ticks: number
): CarSeen {
	const page = new Map<number, Vec3>();
	const room = new Map<number, Vec3>();
	let held = 0;
	let flown: number | undefined;
	const note = (into: Map<number, Vec3>, run: View | null) => {
		if (!run?.hurled && !into.size) return;
		const { x, y, z } = run!.cars!.find((c) => c.id === id)!;
		into.set(Math.round(run!.clock), { x, y, z });
	};
	for (let t = 0; t < ticks; t++) {
		h.run(1);
		const { mp, run } = h.pages[0]!;
		const truth = mp.you === null ? null : h.inside.truth(mp.you);
		note(page, run);
		note(room, truth);
		const ms = truth?.hurled?.[0]?.flight.ms;
		if (ms !== undefined && ms === flown) held++;
		flown = ms;
	}
	return { page, room, held };
}

/** At each moment of the run both had, the page drew the car where the room had it. */
export function expectCarAsRoom({ page, room }: CarSeen): void {
	const both = [...page].filter(([clock]) => room.has(clock));
	expect(both.length).toBeGreaterThan(60);
	const off = both.map(([clock, a]) => {
		const b = room.get(clock)!;
		return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
	});
	expect(Math.max(...off)).toBeLessThan(1e-6);
}
