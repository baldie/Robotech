/**
 * The final split's script of each kind (#3513, ./protocol `KINDS`), laid out by the
 * ground alone, as ./scenarios.sites does for development and ./scenarios.validation
 * for validation. They were written and tried on development towns, with what ships:
 * no final town was opened to make them fit.
 */
import { DECOY } from '../../../src/core/earth/decoy';
import { FLOWERS } from '../../../src/core/earth/flowers';
import { SCOUT, scoutAt } from '../../../src/core/earth/scout';
import type { Spot } from '../../../src/core/earth/openGround';
import { STORM, stormOut, stormSight } from '../../../src/core/earth/storm';
import type { Beat } from './cases';
import { apart, cm, crowd, from, gapsOf, toward, type Gap } from './scenarios.ground';
import {
	BLOCKED,
	cascade,
	choke,
	CHOKE,
	CROWD,
	DUST,
	EAST,
	enough,
	facing,
	fronts,
	JOG,
	jog,
	least,
	mainStreet,
	most,
	RIDE,
	routes,
	sealed,
	SEALED,
	streetSpots,
	THROW,
	those,
	ticks,
	turned,
	walkOff,
	wrap,
	type Builder,
	type Front
} from './scenarios.sites';
import { legs } from './scenarios.validation';

/** Down the main street, this far (m) between turns and this far off its line of travel (radians), so many times. */
const WEAVE = { leg: 9, off: 0.6, legs: 8 } as const;
const pursuit: Builder<Spot> = {
	places: (t) => {
		const main = mainStreet(t);
		return main ? streetSpots(t).filter((p) => p.yaw === EAST && p.z === main.at) : [];
	},
	lay(t, mid, hand) {
		const along = hand * EAST;
		const yawOf = (k: number) => along + (k % 2 ? -1 : 1) * WEAVE.off;
		// From one side of the street, so that its middle is the middle of the weave.
		const p = from(mid, along, 0, (-Math.sin(WEAVE.off) * WEAVE.leg) / 2);
		const path = [p];
		for (let k = 0; k < WEAVE.legs; k++) path.push(from(path[k]!, yawOf(k), WEAVE.leg));
		if (path.some((o, k) => k > 0 && !t.lane(path[k - 1]!, o))) return null;
		const end = path.at(-1)!;
		if (!t.way(p, end).there) return null;
		const starts = crowd(
			t,
			p,
			{ near: 25, far: 68 },
			(o) => (o.x - p.x) * hand < 0 && t.spies(o, p)
		);
		if (!enough(starts)) return null;
		// They turn as they jog: a turn of 12 ticks is a metre of the way.
		const each = ticks(WEAVE.leg / JOG);
		const turns = Array.from({ length: WEAVE.legs - 1 }, (_, k): Beat => {
			const by = yawOf(k + 1) - yawOf(k);
			return { from: (k + 1) * each - 6, ticks: 12, foot: { turn: by / 12, forward: 1 } };
		});
		return {
			player: { ...p, yaw: cm(yawOf(0)) },
			starts: facing(starts, p),
			script: [{ from: 0, ticks: each * WEAVE.legs, foot: { forward: 1 } }, ...turns],
			ends: end,
			proof: { open: cm(apart(p, end)), nearest: least(starts.map((o) => apart(o, p))) }
		};
	}
};

/** Seen beside the house as in development, and once round it: behind, up the far side, across the front and back. */
const routesCircle: typeof routes = {
	places: routes.places,
	lay(t, front, hand) {
		const site = routes.lay(t, front, hand);
		if (!site) return null;
		const { yaw, deep, wide, ...mid } = front;
		const { x, z } = site.player;
		const round = [
			{ x, z },
			from(mid, yaw, deep + 4, -hand * (wide + 5)),
			from(mid, yaw, -deep - 4, -hand * (wide + 5)),
			from(mid, yaw, -deep - 4, hand * (wide + 7)),
			{ x, z }
		];
		if (round.some((p, k) => k > 0 && (!t.stands(p) || !t.lane(round[k - 1]!, p)))) return null;
		const at = round.slice(1).map((p, k) => ({
			long: apart(round[k]!, p),
			yaw: toward(round[k]!, p)
		}));
		return {
			...site,
			script: legs(
				60,
				...at.map(({ long, yaw: y }, k) => [long, k < 3 ? wrap(at[k + 1]!.yaw - y) : 0] as const)
			),
			ends: { x, z },
			proof: { ...site.proof, round: cm(at.reduce((d, l) => d + l.long, 0)) }
		};
	}
};

/** To and fro across the far end of the opening, so many times: this far to each side (m), or as much to one side as there is room for. */
const SIDE = {
	times: 4,
	reach: [
		[3, 3],
		[2, 2],
		[1, 3],
		[3, 1],
		[0, 4],
		[4, 0]
	]
} as const;
const chokeSide: typeof choke = {
	places: choke.places,
	lay(t, place, hand) {
		const site = choke.lay(t, place, hand);
		if (!site) return null;
		const q = site.player;
		const yaw = q.yaw + hand * EAST;
		for (const [ahead, behind] of SIDE.reach) {
			const [one, two] = [from(q, yaw, ahead), from(q, yaw, -behind)];
			if (!t.stands(one) || !t.stands(two) || !t.lane(one, two)) continue;
			const whole = [ahead + behind, Math.PI] as const;
			const across = Array.from({ length: 2 * SIDE.times }, () => whole);
			// With no room ahead they turn about where they stand.
			const first: Beat[] = ahead ? [] : [turned(60, Math.PI)];
			const script = ahead ? legs(60, [ahead, Math.PI], ...across) : legs(95, ...across);
			return {
				...site,
				player: { ...q, yaw: cm(yaw) },
				script: [...first, ...script],
				ends: one
			};
		}
		return null;
	}
};

/**
 * The quarry goes through an opening in sight of them, from `before` to `past` it (m), and
 * it shuts behind them once they are `through` (m). None of them could have got there by
 * then, at the pace they go after one. Past it is seen, as a barricade is seen past.
 */
export const LATE = { before: 5, past: 8, through: 3, room: 4, wide: 12, deep: 8 } as const;
const blockedLate: Builder<Gap> = {
	places: (t) => gapsOf(t, CHOKE.least, LATE.wide).filter((g) => g.deep < LATE.deep),
	lay(t, { yaw, deep, wide, rect, ...mid }, hand) {
		const on = hand > 0 ? yaw : yaw + Math.PI;
		const p = from(mid, on, -deep / 2 - LATE.before);
		const q = from(mid, on, deep / 2 + LATE.past);
		if (!t.stands(p) || !t.stands(q) || !t.lane(p, q) || !t.ground.straight(p, q)) return null;
		const go = jog(30, apart(p, q));
		const tick = go.from + ticks((LATE.before + deep + LATE.through) / JOG);
		const clear = deep / 2 + LATE.room + (SCOUT.speed.chase * tick) / ticks(1);
		const see = crowd(t, p, { near: 25, far: 68, most: Infinity }, (o) => {
			if (apart(o, mid) < clear) return false;
			const ahead = (o.x - mid.x) * Math.sin(on) + (o.z - mid.z) * Math.cos(on);
			return ahead < -deep / 2 - LATE.before && t.spies(o, p) && t.spies(o, q);
		});
		if (!enough(see)) return null;
		const shut = t.plugged(rect);
		const starts = those(see, (o) => {
			if (shut.straight(o, q)) return false;
			const { long, there } = t.way(o, q, shut);
			const k = long / apart(o, q);
			return there && k >= BLOCKED.least && k <= BLOCKED.most;
		});
		if (!enough(starts)) return null;
		const longer = starts.map((o) => t.way(o, q, shut).long / apart(o, q));
		return {
			player: { ...p, yaw: cm(on) },
			starts: facing(starts, p),
			script: [go],
			shuts: { rect, tick },
			ends: q,
			proof: { shortest: least(longer), longest: most(longer), wide: cm(wide) }
		};
	}
};

/** Past the front of a Flower of Life on the Cyclone, from and to this far (m) to its sides, and this fast (m/s) at the start. */
const BY = { from: 34, to: 16, off: 9, speed: 9 } as const;
const tend: Builder<Spot & { readonly plant: number; readonly yaw: number }> = {
	places: (t) =>
		(t.world.layout.flowers ?? []).flatMap(({ x, z }, plant) =>
			Array.from({ length: 24 }, (_, k) => ({ x, z, plant, yaw: (k * Math.PI) / 12 }))
		),
	lay(t, { plant, yaw, ...flower }, hand) {
		const at = from(flower, yaw, -SCOUT.tend.off);
		const by = from(flower, yaw, BY.off);
		const far = from(by, yaw, 0, hand * BY.from);
		const end = from(by, yaw, 0, -hand * BY.to);
		if (!t.stands(at) || !t.lane(far, end, 1.2) || !t.stands(end)) return null;
		const tender = scoutAt(t.world, at, yaw, 1);
		if (t.world.places.rounds[tender.mind.next]?.plant !== plant) return null;
		// In sight where they stop, of the one at the plant at the least.
		if (!t.spies(at, end)) return null;
		const rest = crowd(
			t,
			flower,
			{ near: 15, far: 68, most: 49 },
			(o) => apart(o, far) > 25 && apart(o, end) > 12 && !between(far, end, o)
		);
		if (rest.length < CROWD - 1) return null;
		const away = rest.map((o) => ({ ...o, heading: cm(toward(far, o)) }));
		return {
			player: { ...far, yaw: cm(toward(far, end)), ride: BY.speed },
			starts: [{ ...at, heading: cm(yaw) }, ...away],
			script: RODE,
			ends: end,
			proof: { open: BY.off, plant }
		};
	}
};
/** Whether `o` stands within 5 m of the line `a` to `b`: nobody starts in the Cyclone's way. */
function between(a: Spot, b: Spot, o: Spot): boolean {
	const yaw = toward(a, b);
	const along = (o.x - a.x) * Math.sin(yaw) + (o.z - a.z) * Math.cos(yaw);
	const off = Math.abs((o.x - a.x) * Math.cos(yaw) - (o.z - a.z) * Math.sin(yaw));
	return off < 5 && along > -5 && along < apart(a, b) + 5;
}
/** The throttle and then the brake, which comes to those 50 m. They stay in the saddle, the engine running. */
const RODE: readonly Beat[] = [
	{ from: 0, ticks: 75, foot: { gas: true } },
	{ from: 75, ticks: 60, foot: { forward: -1 } }
];

/** Out into the dust, a stand there, along inside it, and back in past them (m, ticks). */
const WAIT = { out: 45, still: 240, along: 30, back: 110 } as const;
const lost: Builder<number> = {
	places: () => Array.from({ length: 72 }, (_, k) => (k * Math.PI) / 36),
	lay(t, a, hand) {
		const q: Spot = {
			x: cm((Math.sin(a) * DUST.from) / STORM.squash),
			z: cm(Math.cos(a) * DUST.from)
		};
		const yaw = toward({ x: 0, z: 0 }, q);
		const deep = from(q, yaw, WAIT.out);
		const side = from(deep, yaw + hand * EAST, WAIT.along);
		const end = from(side, yaw + Math.PI, WAIT.back);
		if (!t.lane(q, deep) || !t.lane(deep, side) || !t.lane(side, end)) return null;
		if ([deep, side].some((p) => stormOut(p.x, p.z) >= STORM.turn)) return null;
		const cover = from(q, yaw, DUST.thick);
		const starts = crowd(t, q, { near: 40, far: 68 }, (o) => {
			const behind = Math.cos(toward(q, o) - yaw) < -0.3;
			// Not on the way they come back in by.
			return behind && stormOut(o.x, o.z) < DUST.from && apart(o, side) > 40;
		});
		if (!enough(starts) || !t.spies(starts[0]!, q)) return null;
		if (starts.some((o) => t.spies(o, cover) || t.spies(o, deep) || t.spies(o, side))) return null;
		const run = (at: number, metres: number): Beat => ({
			...{ from: at, ticks: ticks(metres / 5), foot: { forward: 1, sprint: true } }
		});
		const out = run(0, WAIT.out);
		const along = run(out.ticks + WAIT.still, WAIT.along);
		const back = run(along.from + along.ticks + 35, WAIT.back);
		return {
			player: { ...q, yaw: cm(yaw) },
			starts: facing(starts, q),
			script: [
				out,
				turned(out.ticks + WAIT.still - 35, hand * EAST),
				along,
				turned(along.from + along.ticks, hand * EAST),
				back
			],
			proof: { sees: cm(stormSight(q.x, q.z)), seesFurtherIn: cm(stormSight(cover.x, cover.z)) }
		};
	}
};

/** In behind a house as in development, and off back past where they rode in, not on. */
const escapeDouble: Builder<Front> = {
	places: fronts,
	lay(t, { yaw, deep, ...mid }, hand) {
		const stop = from(mid, yaw, deep + 6);
		const start = from(stop, yaw, 0, hand * RIDE.roll);
		if (!t.lane(start, from(stop, yaw, 0, -hand * 2), 1.2)) return null;
		const all = crowd(t, stop, RIDE, (o) => {
			const ahead = (o.x - mid.x) * Math.sin(yaw) + (o.z - mid.z) * Math.cos(yaw);
			return ahead < -deep - 3 && !t.spies(o, stop);
		});
		const back = toward(stop, start);
		// Within 45 degrees of straight back: `walkOff` tries the nearest to it first.
		const off = enough(all) && walkOff(t, stop, back, hand, all, 7);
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

/**
 * Over the roof of what hides them: the look this much up (radians), and about where it
 * lies (m). It cracks some 24 m from the hand, so they step back into cover as it flies.
 */
export const OVER = { pitch: 0.55, lands: 27, close: 23, back: 3 } as const;
const decoyOver: Builder<Front & { readonly back: number }> = {
	places: (t) => fronts(t).flatMap((f) => [4, 6, 8].map((back) => ({ ...f, back }))),
	lay(t, { yaw, deep, wide, back, ...mid }, hand) {
		// Left for right, it is thrown over the other half of the house.
		const q = from(mid, yaw, deep + back, (hand * wide) / 3);
		const on = yaw + Math.PI;
		const spot = from(q, on, OVER.lands);
		const end = from(q, yaw, OVER.back);
		if (!t.stands(q) || !t.stands(end) || !t.stands(spot) || !t.lane(q, end)) return null;
		const flowers = t.world.layout.flowers ?? [];
		if (flowers.some((f) => apart(f, q) < FLOWERS.near + DECOY.flower + 1)) return null;
		const starts = crowd(t, q, { near: 14, far: 68 }, (o) => {
			const past = (o.x - mid.x) * Math.sin(on) + (o.z - mid.z) * Math.cos(on);
			const hid = !t.spies(o, q) && !t.spies(o, end);
			return past > deep && hid && apart(o, spot) > 10 && t.way(o, spot).there;
		});
		// The nearest is between them and where it lands: it goes past that one.
		if (!enough(starts) || apart(starts[0]!, q) > OVER.close) return null;
		return {
			player: { ...q, yaw: cm(on), cells: 1 },
			starts: facing(starts, mid),
			script: [
				{ from: 0, ticks: 20, foot: { tilt: OVER.pitch / 20 } },
				{ from: 30, ticks: 1, press: ['exit'] },
				{ from: 31, ticks: 30, hold: true },
				{ from: 65, ticks: ticks(OVER.back / JOG), foot: { forward: -1 } }
			],
			ends: end,
			lands: { near: THROW.near, far: THROW.far },
			proof: { lands: OVER.lands, way: most(starts.map((o) => t.way(o, spot).long)) }
		};
	}
};

/** One alone feels it, and the others stand to both sides of that one: one from each side in turn, the nearest first. */
const cascadeMiddle: typeof cascade = {
	places: cascade.places,
	lay(t, front, hand) {
		const site = cascade.lay(t, front, hand);
		if (!site) return null;
		const [first, ...rest] = site.starts as [Site0, ...Site0[]];
		const yaw = toward(site.player, first);
		const right = (o: Spot) =>
			(o.x - first.x) * Math.cos(yaw) - (o.z - first.z) * Math.sin(yaw) > 0;
		const [a, b] = [rest.filter(right), rest.filter((o) => !right(o))];
		if (Math.min(a.length, b.length) < CROWD / 2) return null;
		const n = Math.min(a.length, b.length);
		const turn = Array.from({ length: n }, (_, k) => [a[k]!, b[k]!]).flat();
		return { ...site, starts: [first, ...turn, ...a.slice(n), ...b.slice(n)] };
	}
};
type Site0 = ReturnType<typeof facing>[number];

/** From the window to where none of them could see, and back, so many times, standing a second at each end. */
const HIDE = { times: 6, still: 60 } as const;
const sealedHide: typeof sealed = {
	places: sealed.places,
	lay(t, place, hand) {
		const site = sealed.lay(t, place, hand);
		if (!site) return null;
		const q = site.player;
		for (const far of [1.5, 2, 2.5, 3, 3.5, 4])
			for (const k of [0, 1, -1, 2, -2, 3, -3]) {
				const yaw = place.yaw + hand * k * (Math.PI / 6);
				const hid = from(q, yaw, far);
				const steps = [0.25, 0.5, 0.75, 1].map((s) => from(q, yaw, far * s));
				if (!steps.every((p) => apart(t.ground.free(p), p) >= SEALED.least)) continue;
				// Those who see them at the window and not there.
				const starts = site.starts.filter((o) => !t.spies(o, hid));
				if (!enough(starts)) continue;
				let at = 60;
				const script = Array.from({ length: 2 * HIDE.times }, () => {
					const own = [jog(at, far), turned(at + ticks(far / JOG) + 5, Math.PI)];
					at += ticks(far / JOG) + 40 + HIDE.still;
					return own;
				}).flat();
				return {
					...site,
					starts,
					player: { ...q, yaw: cm(yaw) },
					script,
					paces: far,
					proof: { ...site.proof, hides: far }
				};
			}
		return null;
	}
};

export const FINAL: Readonly<Record<string, Builder<never>>> = {
	...{ pursuit, routes: routesCircle, choke: chokeSide, blocked: blockedLate, tend },
	...{ lost, escape: escapeDouble, decoy: decoyOver },
	...{ cascade: cascadeMiddle, sealed: sealedHide }
} as unknown as Record<string, Builder<never>>;
