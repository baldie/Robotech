/**
 * The numbers of Protoculture on Earth (#2897; how they are used is ./cells): on
 * their own, for what the town's own making reads of them (./trucks). Every one
 * is Scout's pick or the builder's guess (taste:pacing), to change by playing it.
 */
export const CELLS = {
	/** What the tank holds, in ticks of its bar (David's example). */
	tank: 10,
	/** ...and has in it as a run starts: about a third. */
	start: 3.5,
	/** What one cell fills. */
	cell: 3,
	/**
	 * How long a full tank rides (ms), however hard: just over three minutes, for
	 * 0.65 of the drain it had at two (#4043). Armour's thirst (drive/armour `burn`)
	 * multiplies this, so it drinks 0.65 of what it did too.
	 */
	rideMs: 120_000 / 0.65,
	/** Cells lying about the town as a run starts, and the most there ever are. */
	out: 5,
	most: 6,
	/** With fewer than that, another turns up this often (ms). */
	everyMs: 40_000,
	/** Never nearer the pilot than this (m)... */
	away: 60,
	/** ...nor another cell than this, where the town has room. */
	apart: 45
} as const;
