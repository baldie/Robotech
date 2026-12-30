/**
 * Where in a town each kind of scenario (./scenarios, #3504) can be played, by
 * the ground alone: nothing here has seen anybody move, so a site is fit or not
 * for every arm and every size alike (./protocol.md, "Eligibility").
 *
 * A builder is given a place to try and a hand, 1 as drawn or -1 left for right,
 * and gives back the encounter laid out there, or null. What it promises of the
 * ground is in `proof`, in metres unless it says otherwise.
 */
import { seeded } from '../../../src/core/breach/random';
import { DECOY } from '../../../src/core/earth/decoy';
import { FLOWERS } from '../../../src/core/earth/flowers';
import { NEIGHBORS } from '../../../src/core/earth/neighbors';
import type { Spot } from '../../../src/core/earth/openGround';
import { SCOUT, scoutAt } from '../../../src/core/earth/scout';
import { STORM, stormOut, stormSight } from '../../../src/core/earth/storm';
import { TOWN } from '../../../src/core/earth/town';
import { STEP_MS } from '../../../src/core/loop';
import { BLASTER } from '../../../src/core/onfoot/blaster';
import type { Beat, SwarmCase } from './cases';
import { apart, cm, crowd, from, gapsOf, toward, type Gap, type Town } from './scenarios.ground';

/** 1 as drawn, -1 left for right. */
export type Hand = 1 | -1;

/** Where one starts, and which way it faces. */
export interface Start extends Spot {
	readonly heading: number;
}

/** An encounter on a town's own ground, for as many as come. */
export interface Site {
	readonly player: SwarmCase['player'];
	/** In the order they are taken: five are the first five of sixteen. */
	readonly starts: readonly Start[];
	readonly script: readonly Beat[];
	readonly proof: Readonly<Record<string, number>>;
	/** Where the quarry leaves the Cyclone, if it rides one. */
	readonly stop?: Spot;
	/** Where the script leaves them, within `NEAR_ENOUGH`, if that hangs on more than a straight walk. */
	readonly ends?: Spot;
	/** Ground that shuts to all of the Invid on this tick (#3513, `blocked-late`). */
	readonly shuts?: SwarmCase['shuts'];
	/** A thrown cell has to crack this far from the quarry (m): asked of the script before it is a site. */
	readonly lands?: { readonly near: number; readonly far: number };
	/** How far the quarry goes to and fro where it is sealed in (m). */
	readonly paces?: number;
}

/** A script that ends this near where it was to (m) went as laid: they get off a Cyclone to one side of it. */
export const NEAR_ENOUGH = 6;

/** The most there are in the game at once (./cases `isStress`): a site without room for these is no site. */
export const CROWD = 16;

type Lay<P> = (t: Town, place: P, hand: Hand) => Site | null;
export interface Builder<P = unknown> {
	/** Everywhere to try, in the town's own order. */
	readonly places: (t: Town) => readonly P[];
	readonly lay: Lay<P>;
}

/** A pilot's jog, m/s (onfoot `jog`): what `forward: 1` alone does. */
export const JOG = 5.2;
export const ticks = (seconds: number) => Math.round((seconds * 1000) / STEP_MS);
/** Jogging straight on for `metres`, from tick `at`. */
export const jog = (at: number, metres: number): Beat => ({
	...{ from: at, ticks: ticks(metres / JOG), foot: { forward: 1 } }
});
/** Turned `by` radians to the right over half a second. */
export const turned = (at: number, by: number): Beat => ({
	...{ from: at, ticks: 30, foot: { turn: by / 30 } }
});
export const EAST = Math.PI / 2;
export const least = (list: readonly number[]) => cm(Math.min(...list));
export const most = (list: readonly number[]) => cm(Math.max(...list));
export const facing = (list: readonly Spot[], q: Spot): Start[] =>
	list.map((o) => ({ ...o, heading: cm(toward(o, q)) }));
export const enough = (list: readonly Spot[]) => list.length >= CROWD;
/** Up to 50 of `list` that `ok` takes, given up on as soon as there cannot be enough: for what is slow to ask. */
export function those(list: readonly Spot[], ok: (o: Spot) => boolean): Spot[] {
	const out: Spot[] = [];
	for (const [k, o] of list.entries()) {
		if (out.length === 50 || out.length + list.length - k < CROWD) break;
		if (ok(o)) out.push(o);
	}
	return out;
}

/** How far to the right (+) or left (-) of the straight line `a` to `b` the way there goes, at its furthest (m). */
export function swing(a: Spot, b: Spot, way: readonly Spot[]): number {
	const yaw = toward(a, b);
	const off = way.map((p) => (p.x - a.x) * Math.cos(yaw) - (p.z - a.z) * Math.sin(yaw));
	return off.reduce((far, d) => (Math.abs(d) > Math.abs(far) ? d : far), 0);
}

export const mainStreet = (t: Town) =>
	t.world.layout.streets
		.filter((s) => s.axis === 'x')
		.sort((a, b) => Math.abs(a.at) - Math.abs(b.at))[0];

/** Spots down every street, 5 m apart, with which way it runs. */
export function streetSpots(t: Town): (Spot & { readonly yaw: number })[] {
	return t.world.layout.streets.flatMap((s) => {
		const n = Math.floor((s.to - s.from) / 5);
		return Array.from({ length: n }, (_, k) => {
			const a = s.from + 5 * k;
			return s.axis === 'x' ? { x: a, z: s.at, yaw: EAST } : { x: s.at, z: a, yaw: 0 };
		});
	});
}

/** The four fronts of every house: its middle, which way its back lies from there, and half its size that way and across. */
export interface Front extends Spot {
	readonly yaw: number;
	readonly deep: number;
	readonly wide: number;
}
export const fronts = (t: Town): Front[] =>
	t.world.layout.buildings.flatMap(({ lot }) => {
		const mid = { x: (lot.x0 + lot.x1) / 2, z: (lot.z0 + lot.z1) / 2 };
		const [x, z] = [(lot.x1 - lot.x0) / 2, (lot.z1 - lot.z0) / 2];
		return [0, 1, 2, 3].map((k) => ({
			...{ ...mid, yaw: (k * Math.PI) / 2 },
			...(k % 2 ? { deep: x, wide: z } : { deep: z, wide: x })
		}));
	});

// ---- Contact ----

/** The quarry jogs away down the main street, in sight, and stands. */
const OPEN = 60;
const pursuit: Builder<Spot> = {
	places: (t) => {
		const main = mainStreet(t);
		return main ? streetSpots(t).filter((p) => p.yaw === EAST && p.z === main.at) : [];
	},
	lay(t, p, hand) {
		const yaw = hand * EAST;
		const end = from(p, yaw, OPEN);
		if (!t.lane(p, end) || !t.way(p, end).there) return null;
		const starts = crowd(
			t,
			p,
			{ near: 25, far: 68 },
			(o) => (o.x - p.x) * hand < 0 && t.spies(o, p)
		);
		if (!enough(starts)) return null;
		return {
			player: { ...p, yaw: cm(yaw) },
			starts: facing(starts, p),
			script: [jog(0, OPEN)],
			proof: { open: OPEN, nearest: least(starts.map((o) => apart(o, p))) }
		};
	}
};

/** They see the quarry beside a house; it goes in behind, and stands there. */
export const routes: Builder<Front> = {
	places: fronts,
	lay(t, { yaw, deep, wide, ...mid }, hand) {
		const hid = from(mid, yaw, deep + 4);
		const seen = from(mid, yaw, deep + 4, hand * (wide + 7));
		if (!t.stands(hid) || !t.stands(seen) || !t.lane(seen, hid)) return null;
		const [left, right] = [-1, 1].map((s) => from(mid, yaw, 0, s * (wide + 4))) as [Spot, Spot];
		if (!t.stands(left) || !t.stands(right)) return null;
		const ratio = (o: Spot) => {
			const [l, r] = [left, right].map((by) => t.way(o, by).long + t.way(by, hid).long);
			return Math.max(l!, r!) / Math.min(l!, r!);
		};
		const starts = crowd(t, seen, { near: 18, far: 68 }, (o) => {
			// In front of the house, and it between them and where the quarry goes.
			const ahead = (o.x - mid.x) * Math.sin(yaw) + (o.z - mid.z) * Math.cos(yaw);
			return ahead < -deep - 3 && t.spies(o, seen) && !t.spies(o, hid) && ratio(o) <= 2;
		});
		if (!enough(starts)) return null;
		return {
			player: { ...seen, yaw: cm(toward(seen, hid)) },
			starts: facing(starts, seen),
			script: [jog(60, apart(seen, hid))],
			proof: { longer: most(starts.map(ratio)) }
		};
	}
};

/**
 * One Scout wide: past the first of these (m) it can go through, and short of the
 * second no two of them abreast. The town is open ground, so there is always a way
 * round: it is this many times as long, at the least, for every one of them.
 */
export const CHOKE = { least: 5.1, most: 8.4, round: 1.3 } as const;
/** The mirror comes at the same opening from its other end. */
export const choke: Builder<Gap & { readonly back: number; readonly side: number }> = {
	places: (t) =>
		gapsOf(t, CHOKE.least, CHOKE.most).flatMap((g) =>
			[4, 6].flatMap((back) => [0, -2, 2].map((side) => ({ ...g, back, side })))
		),
	lay(t, { yaw, deep, wide, rect, back, side, ...mid }, hand) {
		const on = hand > 0 ? yaw : yaw + Math.PI;
		const q = from(mid, on, deep / 2 + back, side);
		if (!t.stands(q)) return null;
		if (!t.ground.straight(from(mid, on, -deep / 2 - 3), from(mid, on, deep / 2 + 3))) return null;
		const see = crowd(t, q, { near: deep + 7, far: 45, most: Infinity }, (o) => {
			const ahead = (o.x - mid.x) * Math.sin(on) + (o.z - mid.z) * Math.cos(on);
			return ahead < -deep / 2 && t.spies(o, q);
		});
		if (!enough(see)) return null;
		const shut = t.plugged(rect);
		const round = (o: Spot) => {
			const [by, through] = [t.way(o, q, shut), t.way(o, q)];
			if (!through.there) return 0;
			return by.there ? by.long / through.long : Infinity;
		};
		const starts = those(see, (o) => round(o) >= CHOKE.round);
		if (!enough(starts)) return null;
		return {
			player: { ...q, yaw: cm(toward(q, mid)) },
			starts: facing(starts, q),
			script: [],
			proof: { wide: cm(wide), round: least(starts.map(round)) }
		};
	}
};

/** The straight way to the quarry is shut to them all, and there is another: this many times as long. */
export const BLOCKED = { least: 1.15, most: 3 } as const;
/**
 * The block is something they see past and cannot walk past: a barricade, a trunk, a
 * post, and what stands too near it to squeeze between. The mirror is the other side of it.
 */
export const blocked: Builder<Spot & { readonly half: number; readonly yaw: number }> = {
	places: (t) =>
		t.ground.standing.flatMap(({ x0, x1, z0, z1, building, plan }) => {
			const mid = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
			const out = Math.abs(mid.x) > TOWN.mainReach + 10 || Math.abs(mid.z) > TOWN.sideReach + 10;
			if (building !== undefined || plan || out) return [];
			const half = Math.max(x1 - x0, z1 - z0) / 2;
			return Array.from({ length: 8 }, (_, k) => ({ ...mid, half, yaw: (k * Math.PI) / 4 }));
		}),
	lay(t, { half, yaw, ...mid }, hand) {
		const q = from(mid, yaw, hand * (half + 3.2));
		if (!t.stands(q)) return null;
		const longer = (o: Spot) => t.way(o, q).long / apart(o, q);
		const see = crowd(
			t,
			q,
			{ near: 6, far: 36, most: Infinity },
			(o) => !t.ground.straight(o, q) && t.spies(o, q)
		);
		const starts = those(see, (o) => {
			const { long, there } = t.way(o, q);
			const k = long / apart(o, q);
			return there && k >= BLOCKED.least && k <= BLOCKED.most;
		});
		if (!enough(starts)) return null;
		return {
			player: { ...q, yaw: cm(toward(q, mid)) },
			starts: facing(starts, q),
			script: [],
			proof: { shortest: least(starts.map(longer)), longest: most(starts.map(longer)) }
		};
	}
};

/** One is bent over a Flower of Life as the quarry walks in, from the side, to stand in front of it. */
const tend: Builder<Spot & { readonly plant: number; readonly yaw: number }> = {
	places: (t) =>
		(t.world.layout.flowers ?? []).flatMap(({ x, z }, plant) =>
			Array.from({ length: 24 }, (_, k) => ({ x, z, plant, yaw: (k * Math.PI) / 12 }))
		),
	lay(t, { plant, yaw, ...flower }, hand) {
		const at = from(flower, yaw, -SCOUT.tend.off);
		const end = from(flower, yaw, 9);
		const far = from(end, yaw, 0, hand * 27);
		if (!t.stands(at) || !t.ground.straight(far, end) || !t.lane(far, end)) return null;
		// The first of them has this plant next on its rounds, by its own memory of them.
		const tender = scoutAt(t.world, at, yaw, 1);
		if (t.world.places.rounds[tender.mind.next]?.plant !== plant) return null;
		const rest = crowd(t, flower, { near: 15, far: 68, most: 49 }, (o) => apart(o, far) > 25);
		if (rest.length < CROWD - 1) return null;
		const away = rest.map((o) => ({ ...o, heading: cm(toward(far, o)) }));
		return {
			player: { ...far, yaw: cm(toward(far, end)) },
			starts: [{ ...at, heading: cm(yaw) }, ...away],
			script: [jog(60, apart(far, end))],
			proof: { open: cm(apart(far, end)), plant }
		};
	}
};

// ---- Chances the player must keep ----

/** Seen where the dust has begun to close in, the quarry sprints straight on into the thick of it, and stands: how far out (m, `stormOut`) from and to, and how long the run. */
export const DUST = { from: STORM.from + 44, to: STORM.turn - 8, run: 100, thick: 15 } as const;
const lost: Builder<number> = {
	places: () => Array.from({ length: 72 }, (_, k) => (k * Math.PI) / 36),
	lay(t, a, hand) {
		// The ring is squashed along x (./storm `stormOut`).
		const on = (r: number, turn: number): Spot => ({
			x: cm((Math.sin(turn) * r) / STORM.squash),
			z: cm(Math.cos(turn) * r)
		});
		const q = on(DUST.from, a);
		let turn = 0;
		while (apart(q, on(DUST.to, a + hand * turn)) < DUST.run) turn += 0.002;
		const yaw = toward(q, on(DUST.to, a + hand * turn));
		const end = from(q, yaw, DUST.run);
		if (!t.lane(q, end) || stormOut(end.x, end.z) >= STORM.turn) return null;
		const starts = crowd(t, q, { near: 40, far: 68 }, (o) => {
			const behind = Math.cos(toward(q, o) - yaw) < -0.3;
			return behind && stormOut(o.x, o.z) < DUST.from;
		});
		const cover = from(q, yaw, DUST.thick);
		// The nearest see them; none would, from where it stands, once they are that far in.
		if (!enough(starts) || !t.spies(starts[0]!, q)) return null;
		if (starts.some((o) => t.spies(o, cover))) return null;
		return {
			player: { ...q, yaw: cm(yaw) },
			starts: facing(starts, q),
			script: [{ from: 0, ticks: ticks(DUST.run / 5), foot: { forward: 1, sprint: true } }],
			proof: { sees: cm(stormSight(q.x, q.z)), seesFurtherIn: cm(stormSight(cover.x, cover.z)) }
		};
	}
};

/**
 * The quarry rolls in behind a house on the Cyclone, cuts the engine, and walks
 * off: to the cover of something else, and on behind that. From where the engine
 * was last felt, the second leg of the walk is out of sight.
 */
export const RIDE = { speed: 6, roll: 4.5, cut: 95, on: 75, near: 85, far: 115 } as const;
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const escape: Builder<Front> = {
	places: fronts,
	lay(t, { yaw, deep, ...mid }, hand) {
		const stop = from(mid, yaw, deep + 6);
		const start = from(stop, yaw, 0, hand * RIDE.roll);
		if (!t.lane(start, from(stop, yaw, 0, -hand * 2), 1.2)) return null;
		const all = crowd(t, stop, RIDE, (o) => {
			const ahead = (o.x - mid.x) * Math.sin(yaw) + (o.z - mid.z) * Math.cos(yaw);
			return ahead < -deep - 3 && !t.spies(o, stop);
		});
		const off = enough(all) && walkOff(t, stop, yaw, hand, all);
		if (!off) return null;
		const { starts } = off;
		const faces = toward(start, stop);
		const one = toward(stop, off.corner);
		const first = apart(stop, off.corner);
		const turn = RIDE.cut + 25;
		const gone = turn + 35 + ticks(first / JOG);
		return {
			player: { ...start, yaw: cm(faces), ride: RIDE.speed },
			starts: facing(starts, mid),
			script: [
				{ from: RIDE.cut, ticks: 1, press: ['exit'] },
				turned(turn, wrap(one - faces)),
				jog(turn + 35, first),
				turned(gone, wrap(toward(off.corner, off.end) - one)),
				jog(gone + 35, RIDE.on)
			],
			stop,
			ends: off.end,
			proof: { nearest: least(starts.map((o) => apart(o, stop))), first: cm(first) }
		};
	}
};

/** They get off to one side of the Cyclone, and walk alongside the line laid for them: this much is clear either side of it (m). */
const ASIDE = 1.4;
/**
 * From `stop`, a corner to walk to and a way on from there that nobody at `stop`
 * would see, nor anybody looking about there where it ends: the first there is,
 * away from the front.
 */
export function walkOff(
	t: Town,
	stop: Spot,
	yaw: number,
	hand: Hand,
	all: readonly Spot[],
	/** How many headings to try for the first leg, 15 degrees apart, the nearest to `yaw` first. */
	fan = 13
) {
	const round = (k: number) => yaw + hand * (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 12);
	const about = [15, 30].flatMap((d) =>
		Array.from({ length: 8 }, (_, k) => from(stop, (k * Math.PI) / 4, d)).filter((o) => t.stands(o))
	);
	for (let i = 0; i < fan; i++)
		for (const first of [14, 20, 28, 36]) {
			const corner = from(stop, round(i), first);
			if (!t.lane(stop, corner, ASIDE)) continue;
			for (let j = 0; j < 17; j++) {
				const end = from(corner, round(j), RIDE.on);
				if (apart(end, stop) < RIDE.on || !t.lane(corner, end, ASIDE)) continue;
				if ([12, 25, 40, 55, 70].some((d) => t.spies(stop, from(corner, round(j), d)))) continue;
				if (about.some((o) => t.spies(o, end))) continue;
				const half = from(stop, round(i), first / 2);
				const starts = all.filter((o) => !t.spies(o, half) && !t.spies(o, corner));
				if (enough(starts)) return { corner, end, starts };
			}
		}
	return null;
}

/** The quarry throws a cell to one side, and walks the other way. */
export const THROW = { pitch: 0.42, lands: 30, off: 60, near: 25, far: 45 } as const;
const decoy: Builder<Spot & { readonly yaw: number }> = {
	places: streetSpots,
	lay(t, { yaw: along, ...q }, hand) {
		const yaw = hand > 0 ? along : along + Math.PI;
		const spot = from(q, yaw, THROW.lands);
		if (!t.lane(q, from(q, yaw, THROW.lands + 8)) || !t.lane(q, from(q, yaw, -THROW.off)))
			return null;
		const flowers = t.world.layout.flowers ?? [];
		if (flowers.some((f) => apart(f, q) < FLOWERS.near + DECOY.flower + 1)) return null;
		const starts = crowd(t, q, { near: 38, far: 68 }, (o) => {
			// Not down the way the quarry walks.
			const ahead = Math.cos(toward(q, o) - yaw);
			return ahead > -0.5 && t.spies(o, q) && apart(o, spot) > 22 && t.way(o, spot).there;
		});
		if (!enough(starts)) return null;
		return {
			player: { ...q, yaw: cm(yaw), cells: 1 },
			starts: facing(starts, q),
			script: [
				{ from: 0, ticks: 20, foot: { tilt: THROW.pitch / 20 } },
				{ from: 30, ticks: 1, press: ['exit'] },
				{ from: 31, ticks: 30, hold: true },
				turned(65, Math.PI),
				jog(95, THROW.off)
			],
			proof: { lands: THROW.lands, way: most(starts.map((o) => t.way(o, spot).long)) }
		};
	}
};

// ---- Reported, and the impossible ----

/** A shot from behind cover that the nearest alone is near enough to feel (m); the next is this much further than it is felt; `at` is its tick, and the nearest `goes` no further by then (m). */
export const PULSE = { near: 16, far: BLASTER.ping - 4, clear: 7, at: 30, goes: 2 } as const;
export const cascade: Builder<Front> = {
	places: fronts,
	lay(t, { yaw, deep, ...mid }, hand) {
		const q = from(mid, yaw, deep + 1.5, hand * 2);
		// Nothing to hit but the open air away from the house.
		if (!t.lane(q, from(q, yaw, 3))) return null;
		const hidden = (o: Spot) => !t.spies(o, q);
		// ...and still hidden wherever it has got to by the shot.
		const stays = (o: Spot) =>
			hidden(o) &&
			[0, 1, 2, 3, 4, 5, 6, 7].every((k) => hidden(from(o, (k * Math.PI) / 4, PULSE.goes)));
		const [first] = crowd(t, q, { near: PULSE.near, far: PULSE.far, most: 1 }, stays);
		if (!first) return null;
		const rest = crowd(t, q, { near: BLASTER.ping + PULSE.clear, far: 75, most: 49 }, hidden);
		if (rest.length < CROWD - 1) return null;
		const sees = (o: Spot) => apart(o, first) <= NEIGHBORS.range && t.spies(o, first);
		return {
			player: { ...q, yaw: cm(yaw) },
			starts: [{ ...first, heading: cm(toward(first, q)) }, ...facing(rest, first)],
			script: [{ from: PULSE.at, ticks: 1, press: ['shoot'] }],
			proof: {
				first: cm(apart(first, q)),
				next: least(rest.map((o) => apart(o, q))),
				seeFirst: rest.filter(sees).length
			}
		};
	}
};

/** In a house's front room, seen through its window, and further from any ground they can stand on than a claw reaches. */
export const SEALED = { least: SCOUT.claw.reach + SCOUT.claw.slack + 0.2 } as const;
export const sealed: Builder<Spot & { readonly yaw: number; readonly wide: number }> = {
	places: (t) =>
		fronts(t)
			.filter((_, k) => !t.world.layout.buildings[Math.floor(k / 4)]!.prefab)
			.flatMap(({ deep, wide, yaw, x, z }) =>
				[2.2, 3, 4].map((off) => ({ ...from({ x, z }, yaw, off - deep), yaw, wide }))
			),
	lay(t, { yaw, wide, ...mid }, hand) {
		for (let side = wide - 2; side > 1; side -= 1) {
			const q = from(mid, yaw, 0, hand * side);
			if (apart(t.ground.free(q), q) < SEALED.least) continue;
			const starts = crowd(t, q, { near: 8, far: 60 }, (o) => t.spies(o, q));
			if (!enough(starts)) continue;
			return {
				player: { ...q, yaw: cm(yaw + Math.PI) },
				starts: facing(starts, q),
				script: [],
				proof: { off: cm(apart(t.ground.free(q), q)) }
			};
		}
		return null;
	}
};

/** By kind (./protocol `KINDS`), the development family's own. ./scenarios.validation has validation's and ./scenarios.final the final towns'; the reserve's are not written. */
export const BUILDERS: Readonly<Record<string, Builder<never>>> = {
	...{ pursuit, routes, choke, blocked, tend },
	...{ lost, escape, decoy, cascade, sealed }
} as unknown as Record<string, Builder<never>>;

export interface Found {
	readonly site: Site | null;
	/** Places tried until then, of how many there were. */
	readonly tried: number;
	readonly places: number;
}

/** Whether the script has to come off, played, before `site` is one. */
export const asksRehearsal = (site: Site) => !!(site.ends || site.lands || site.paces);

/** `list` in an order of `rnd`'s. */
function shuffled<T>(list: readonly T[], rnd: () => number): T[] {
	const out = [...list];
	for (let k = out.length - 1; k > 0; k--) {
		const j = Math.floor(rnd() * (k + 1));
		[out[k], out[j]] = [out[j]!, out[k]!];
	}
	return out;
}

/**
 * The first place of `kind` in `t`, in `rng`'s own order, that lays out by both
 * hands; failing that, the first by each. A hand with none is unfit.
 */
export function findSites(
	kind: string,
	t: Town,
	rng: number,
	/** Whether the script goes as laid with nobody about: the last thing asked of a site, and only of one that says where it ends. */
	rehearsed: (site: Site) => boolean = () => true,
	{ places, lay }: Builder<never> = BUILDERS[kind]!
): Readonly<Record<Hand, Found>> {
	const all = shuffled(places(t), seeded(rng));
	const got = new Map<Hand, Found>();
	for (const [k, p] of all.entries()) {
		const laid = ([1, -1] as const).map((hand) => [hand, lay(t, p, hand)] as const);
		// A rehearsal builds a town: none for a site that could change nothing, its hand having one already.
		let both = laid.every(([, site]) => site);
		const two = laid.map(([hand, site]) => {
			if (!site || (!both && got.has(hand))) return [hand, null] as const;
			if (!asksRehearsal(site) || rehearsed(site)) return [hand, site] as const;
			both = false;
			return [hand, null] as const;
		});
		const found = (site: Site) => ({ site, tried: k + 1, places: all.length });
		if (two.every(([, site]) => site)) {
			for (const [hand, site] of two) got.set(hand, found(site!));
			break;
		}
		for (const [hand, site] of two) if (site && !got.has(hand)) got.set(hand, found(site));
	}
	const none = { site: null, tried: all.length, places: all.length };
	return { 1: got.get(1) ?? none, [-1]: got.get(-1) ?? none } as Record<Hand, Found>;
}
