/**
 * The validation split's script of each kind (#3512, ./protocol `KINDS`), laid out
 * by the ground alone, as ./scenarios.sites does for development. They were written
 * and tried on development towns: no validation town was opened to make them fit.
 */
import { DECOY } from '../../../src/core/earth/decoy';
import { FLOWERS } from '../../../src/core/earth/flowers';
import type { Spot } from '../../../src/core/earth/openGround';
import { SCOUT, scoutAt } from '../../../src/core/earth/scout';
import { STORM, stormOut, stormSight } from '../../../src/core/earth/storm';
import { apart, cm, crowd, from, toward } from './scenarios.ground';
import {
	blocked,
	cascade,
	choke,
	CROWD,
	DUST,
	EAST,
	enough,
	escape,
	facing,
	JOG,
	jog,
	least,
	mainStreet,
	most,
	routes,
	sealed,
	SEALED,
	streetSpots,
	THROW,
	ticks,
	turned,
	type Builder
} from './scenarios.sites';
import type { Beat } from './cases';

/** Jogs `metres`, turns `by`, and so on, from tick `at`. */
export function legs(
	at: number,
	...list: readonly (readonly [metres: number, turn: number])[]
): Beat[] {
	let t = at;
	return list.flatMap(([metres, by]) => {
		const out: Beat[] = [];
		if (metres) {
			const on = jog(t, metres);
			out.push(on);
			t += on.ticks + 5;
		}
		if (by) {
			out.push(turned(t, by));
			t += 35;
		}
		return out;
	});
}

/** Down a side street, and round the corner on to the main one. */
const CORNER = { side: 30, main: 40 } as const;
const pursuit: Builder<Spot & { readonly yaw: number }> = {
	places(t) {
		const main = mainStreet(t);
		if (!main) return [];
		const across = streetSpots(t).filter((p) => p.yaw === 0);
		return [...new Set(across.map((p) => p.x))]
			.filter((x) => x > main.from && x < main.to)
			.flatMap((x) => [0, Math.PI].map((yaw) => ({ x, z: main.at, yaw })));
	},
	lay(t, { yaw, ...corner }, hand) {
		const p = from(corner, yaw, -CORNER.side);
		const end = from(corner, yaw + hand * EAST, CORNER.main);
		if (!t.lane(p, corner) || !t.lane(corner, end) || !t.way(p, end).there) return null;
		const starts = crowd(t, p, { near: 25, far: 68 }, (o) => {
			const behind = Math.cos(toward(p, o) - yaw) < 0;
			return behind && t.spies(o, p);
		});
		if (!enough(starts)) return null;
		return {
			player: { ...p, yaw: cm(yaw) },
			starts: facing(starts, p),
			script: legs(0, [CORNER.side, hand * EAST], [CORNER.main, 0]),
			ends: end,
			proof: { open: CORNER.side + CORNER.main, nearest: least(starts.map((o) => apart(o, p))) }
		};
	}
};

/** In behind the house as in development, on out at its other end, and back. */
const routesStep: typeof routes = {
	places: routes.places,
	lay(t, front, hand) {
		const site = routes.lay(t, front, hand);
		if (!site) return null;
		const { yaw, deep, wide, ...mid } = front;
		const hid = from(mid, yaw, deep + 4);
		const out = from(mid, yaw, deep + 4, -hand * (wide + 5));
		if (!t.stands(out) || !t.lane(hid, out)) return null;
		const step = apart(hid, out);
		const first = apart(site.player, hid);
		return {
			...site,
			script: legs(60, [first, 0], [step, Math.PI], [step, 0]),
			ends: hid
		};
	}
};

/** Backs away from the opening, by this much (m), and the nearest of them can still see it there. The rest have to come round to. */
const BACK = { far: 4, seen: 3 } as const;
const chokeBack: typeof choke = {
	places: choke.places,
	lay(t, place, hand) {
		const site = choke.lay(t, place, hand);
		if (!site) return null;
		const q = site.player;
		const end = from(q, q.yaw, -BACK.far);
		if (!t.stands(end) || !t.lane(q, end)) return null;
		if (site.starts.slice(0, BACK.seen).some((o) => !t.spies(o, end))) return null;
		const back: Beat = { from: 60, ticks: ticks(BACK.far / JOG), foot: { forward: -1 } };
		return { ...site, script: [back], ends: end };
	}
};

/** Up and down along the far side of the block, this far each way (m), so many times. */
const ALONG = { far: 3, times: 5 } as const;
const blockedWalk: typeof blocked = {
	places: blocked.places,
	lay(t, place, hand) {
		const site = blocked.lay(t, place, hand);
		if (!site) return null;
		const q = site.player;
		const yaw = [hand, -hand]
			.map((k) => q.yaw + k * EAST)
			.find((y) => t.stands(from(q, y, ALONG.far)) && t.lane(q, from(q, y, ALONG.far)));
		if (yaw === undefined) return null;
		const turns = Array.from({ length: 2 * ALONG.times }, () => [ALONG.far, Math.PI] as const);
		return { ...site, player: { ...q, yaw: cm(yaw) }, script: legs(60, ...turns), ends: q };
	}
};

/** One shot, this far (m) from a Flower of Life that one of them is bent over, away from it and from all of them. */
const NEAR_PLANT = 14;
const tend: Builder<Spot & { readonly plant: number; readonly yaw: number }> = {
	places: (t) =>
		(t.world.layout.flowers ?? []).flatMap(({ x, z }, plant) =>
			Array.from({ length: 24 }, (_, k) => ({ x, z, plant, yaw: (k * Math.PI) / 12 }))
		),
	lay(t, { plant, yaw, ...flower }, hand) {
		const at = from(flower, yaw, -SCOUT.tend.off);
		const q = from(flower, yaw, 0, hand * NEAR_PLANT);
		const aim = toward(flower, q);
		if (!t.stands(at) || !t.stands(q) || !t.ground.straight(at, q)) return null;
		if (!t.lane(q, from(q, aim, 3))) return null;
		const tender = scoutAt(t.world, at, yaw, 1);
		if (t.world.places.rounds[tender.mind.next]?.plant !== plant) return null;
		const rest = crowd(
			t,
			flower,
			{ near: 15, far: 68, most: 49 },
			(o) => apart(o, q) > 25 && Math.cos(toward(q, o) - aim) < 0.8
		);
		if (rest.length < CROWD - 1) return null;
		const away = rest.map((o) => ({ ...o, heading: cm(toward(q, o)) }));
		return {
			player: { ...q, yaw: cm(aim) },
			starts: [{ ...at, heading: cm(yaw) }, ...away],
			script: [{ from: 60, ticks: 1, press: ['shoot'] }],
			proof: { open: 25, plant }
		};
	}
};

/** Straight out into the dust, and a right angle once nobody can see them in it (m). */
const TURN = { out: 45, on: 55 } as const;
const lost: Builder<number> = {
	places: () => Array.from({ length: 72 }, (_, k) => (k * Math.PI) / 36),
	lay(t, a, hand) {
		const q: Spot = {
			x: cm((Math.sin(a) * DUST.from) / STORM.squash),
			z: cm(Math.cos(a) * DUST.from)
		};
		const yaw = toward({ x: 0, z: 0 }, q);
		const corner = from(q, yaw, TURN.out);
		const end = from(corner, yaw + hand * EAST, TURN.on);
		if (!t.lane(q, corner) || !t.lane(corner, end)) return null;
		if ([corner, end].some((p) => stormOut(p.x, p.z) >= STORM.turn)) return null;
		const cover = from(q, yaw, DUST.thick);
		const starts = crowd(t, q, { near: 40, far: 68 }, (o) => {
			const behind = Math.cos(toward(q, o) - yaw) < -0.3;
			return behind && stormOut(o.x, o.z) < DUST.from;
		});
		if (!enough(starts) || !t.spies(starts[0]!, q)) return null;
		if (starts.some((o) => t.spies(o, cover) || t.spies(o, corner))) return null;
		const run = (at: number, metres: number): Beat => ({
			...{ from: at, ticks: ticks(metres / 5), foot: { forward: 1, sprint: true } }
		});
		const out = run(0, TURN.out);
		return {
			player: { ...q, yaw: cm(yaw) },
			starts: facing(starts, q),
			script: [out, turned(out.ticks, hand * EAST), run(out.ticks + 30, TURN.on)],
			proof: { sees: cm(stormSight(q.x, q.z)), seesFurtherIn: cm(stormSight(cover.x, cover.z)) }
		};
	}
};

/** As in development, but they stay in cover this long (ticks) with the engine cut before they walk off. */
const WAIT = 600;
const escapeWait: typeof escape = {
	places: escape.places,
	lay(t, front, hand) {
		const site = escape.lay(t, front, hand);
		if (!site) return null;
		const [cut, ...walk] = site.script;
		return { ...site, script: [cut!, ...walk.map((b) => ({ ...b, from: b.from + WAIT }))] };
	}
};

/** It cracks no further than this (m) from who dropped it: thrown at their own feet. */
export const DROPPED = 6;
const decoy: Builder<Spot & { readonly yaw: number }> = {
	places: streetSpots,
	lay(t, { yaw: along, ...q }, hand) {
		const yaw = hand > 0 ? along : along + Math.PI;
		if (!t.lane(q, from(q, yaw, DROPPED)) || !t.lane(q, from(q, yaw, -THROW.off))) return null;
		const flowers = t.world.layout.flowers ?? [];
		if (flowers.some((f) => apart(f, q) < FLOWERS.near + DECOY.flower + 1)) return null;
		const starts = crowd(t, q, { near: 38, far: 68 }, (o) => {
			const ahead = Math.cos(toward(q, o) - yaw);
			return ahead > -0.5 && t.spies(o, q) && t.way(o, q).there;
		});
		if (!enough(starts)) return null;
		return {
			player: { ...q, yaw: cm(yaw), cells: 1 },
			starts: facing(starts, q),
			script: [
				{ from: 0, ticks: 20, foot: { tilt: -1.1 / 20 } },
				{ from: 30, ticks: 1, press: ['exit'] },
				{ from: 31, ticks: 30, hold: true },
				turned(65, Math.PI),
				jog(95, THROW.off)
			],
			proof: { way: most(starts.map((o) => t.way(o, q).long)) }
		};
	}
};

/** The shot is behind the crowd: they face away from it, and the last of them alone is near enough to feel it. */
const cascadeLast: typeof cascade = {
	places: cascade.places,
	lay(t, front, hand) {
		const site = cascade.lay(t, front, hand);
		return (
			site && {
				...site,
				starts: site.starts.map((o) => ({ ...o, heading: cm(toward(site.player, o)) }))
			}
		);
	}
};

/** To and fro in the room, this far (m), if its furniture lets them. */
export const PACE = 1.5;
const sealedWalk: typeof sealed = {
	places: sealed.places,
	lay(t, place, hand) {
		const site = sealed.lay(t, place, hand);
		if (!site) return null;
		const q = site.player;
		// Towards the middle of the front: there is more of the room that way.
		const yaw = place.yaw - hand * EAST;
		const safe = [0.5, 1].every((k) => {
			const p = from(q, yaw, PACE * k);
			return apart(t.ground.free(p), p) >= SEALED.least;
		});
		if (!safe) return null;
		const turns = Array.from({ length: 6 }, () => [PACE, Math.PI] as const);
		return { ...site, player: { ...q, yaw: cm(yaw) }, script: legs(60, ...turns) };
	}
};

export const VALIDATION: Readonly<Record<string, Builder<never>>> = {
	...{ pursuit, routes: routesStep, choke: chokeBack, blocked: blockedWalk, tend },
	...{ lost, escape: escapeWait, decoy, cascade: cascadeLast, sealed: sealedWalk }
} as unknown as Record<string, Builder<never>>;
