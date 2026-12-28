import { seeded } from '../breach/random';
import type { FloorIndex } from '../collision/floor';
import type { Vec3 } from '../math';
import { Attachments } from './attachments';
import { windowRects } from './facade';
import { facetsOf, streetDoorsOf, type Facet, type StreetDoor } from './interior';
import { wallTopAt } from './stairFrame';
import { SIDEWALK, type CityLayout, type Part } from './layout';
import { hasTallLobby } from './tallLobby';
import { storeyOpenings } from './openings';

/**
 * Breaking glass (#363): Macross City's windows burst when a mech comes close.
 * #10's model A: a pane is swapped for a broken one under an effect; nothing
 * is simulated as physics. Engine-free: which panes a hit breaks, in what
 * order, and the falling shards and the glitter they leave, as plain numbers.
 * city/glassSim asks it what each step's hits break (`Run.broken`, #2425);
 * render/city/glassView.ts draws them and ui/glassAudio.ts sounds them.
 *
 * The panes are the facade's own (facade.ts windowRects), the table the city's
 * cel shader paints its windows from, so a broken pane covers exactly the
 * glass that was drawn. None is listed ahead: a hit looks up the parts near it
 * in a coarse grid, then the panes on their walls within reach.
 *
 * A pane a door stands in is never one (#732): a shopfront's door takes its
 * bay's pane, and a double-height lobby's its tall ones (#633), and a broken
 * pane there would hang its cracks and its dark over the door.
 *
 * Broken stays broken for the run.
 */

/** What broke the glass. */
export type GlassCause =
	| 'slam'
	| 'scrape'
	| 'burner'
	| 'stomp'
	| 'landing'
	| 'round'
	| 'missile'
	/** The dumbfire's blast (#445): glass for blocks around. */
	| 'dumbfire'
	/** A driven car into a shop front (#1343): the pane or two it hits, far below a slam. */
	| 'ram'
	/**
	 * The boost wake (#2403, city/boostWake): a low afterburner pass's
	 * pressure, a beat behind the fighter. Only the panes at or below where it
	 * flew, a few a point, so a long street goes in a line, not all at once.
	 */
	| 'wake';

/** The tuning, one place. Taste call (materials, pacing): every number here is a guess. */
export const GLASS = {
	/** How fast the break runs outward from the hit, m/s: a 15 m spread takes a quarter second. */
	rippleSpeed: 60,
	/** Up to this much (ms) on top of the ripple, per pane, so a row does not tick like a clock. */
	jitterMs: 30,
	/** Metres from the hit a cause breaks glass, at full strength (0..1 scales between min and max). */
	reach: {
		slam: [7, 18],
		scrape: [3, 4],
		burner: [8, 10],
		stomp: [6, 9],
		landing: [9, 16],
		round: [0.6, 0.6],
		missile: [12, 14],
		dumbfire: [60, 72],
		ram: [1.2, 2.2],
		wake: [16, 16]
	} satisfies Record<GlassCause, readonly [number, number]>,
	/** How hard each cause throws its glass out (scales the shards' speed). */
	force: {
		slam: 1,
		scrape: 0.55,
		burner: 0.9,
		stomp: 0.7,
		landing: 1,
		round: 0.6,
		missile: 1.2,
		dumbfire: 1.5,
		ram: 0.45,
		wake: 0.8
	} satisfies Record<GlassCause, number>,
	/** Panes one hit may break, nearest first. */
	perHit: { desktop: 28, lowPower: 16 },
	/**
	 * ...and one dumbfire's blast (#445), the storm that is its payoff. Still
	 * under `maxBroken`, which holds the budget: a run's two dumbfires take
	 * at most a fifth of it on a desktop, the same on low power.
	 */
	blastPerHit: { desktop: 420, lowPower: 200 },
	/** ...and one boost wake point (#2403): a few a point, one laid every few metres. */
	wakePerHit: { desktop: 6, lowPower: 3 },
	/** ...and one building badly hurt (#454), all over it at once. */
	shatter: { desktop: 260, lowPower: 90 },
	/**
	 * Panes the run may hold broken: past this the glass holds. Two triangles
	 * each, never culled, so this is the budget's line (render/city/build.test:
	 * the heaviest city is 430,726 of 450,000 on a desktop, 224,173 of 300,000
	 * on low power); `worstTriangles` below is the effect's whole worst case.
	 */
	maxBroken: { desktop: 4096, lowPower: 2048 },
	/** Falling shards alive at once; the oldest makes room for a new one. */
	shards: { desktop: 520, lowPower: 160 },
	/** Shards a pane throws, per square metre of glass, and its least and most. */
	shardsPerM2: { desktop: 0.9, lowPower: 0.35 },
	shardsPerPane: { desktop: [4, 14], lowPower: [2, 5] },
	/** How long a shard may fall before it is gone (ms): short on low power. */
	shardLifeMs: { desktop: 6500, lowPower: 2600 },
	/**
	 * Glitter flakes left on the pavement; the oldest goes when a new one lands.
	 * A desktop's was 3,200 until #519 gave 2,000 of it to the effects' slice
	 * (core/city/fxBudget): the last few hits' glitter stays, not the last dozen.
	 * The loot beams (#556) took 64 more for the slice, and the hold's
	 * dressing (#670) 136 more for the city, the wreck scorch (#788) 48
	 * more for the slice, the hop cracks (#804) 64 more for the slice, and the
	 * ceiling dust (#806) 16 more, the car exhaust (#1334) 24 more, the
	 * damaged cars’ smoke (#1497) 96 more, and the buildings' damage stages
	 * (#1632) 192 more, and 26 on low power, the smoke and fire inside a
	 * hurt building (#1709) 128 more, and 48 on low power, and the last leg's
	 * soot streaks (#1710) 28 more, and 12 on low power, and the dust
	 * from an underground ceiling (#2460) 48 more, and 20 on low power, and
	 * the air rushing out of a raid's hole (#2583) 80 more, and 16 on low power.
	 */
	glitter: { desktop: 276, lowPower: 878 },
	/** Of the shards that land, how many leave a flake. */
	glitterShare: 0.75,
	/** m/s². The city's own gravity is the fighter's; glass falls as glass does. */
	gravity: 9.8,
	/** The sidewalk's kerb over the street (render/city/build ground): glass lands on it near the wall. */
	kerb: 0.25,
	/** Flakes lie this far over what they land on, clear of it in depth. */
	lift: 0.03,
	/**
	 * A flake's corners look for the floor from this far (m) over where its
	 * shard landed (#1039): over a kerb or a riser's lip, under a wall's foot.
	 */
	reachUp: 0.3,
	/** The steepest floor (rise over run) a flake lies tilted on: a ramp, never a riser. */
	steepest: 0.6,
	/** How far (m) a flake's spoke may stray off a straight slope: more is a step edge under it. */
	straight: 0.01,
	/** A flake that would straddle a step edge is shrunk toward its middle by these, in turn; past the last, none is left. */
	shrink: [1, 0.6, 0.35, 0.2]
} as const;

/** The most triangles the glass ever draws: every pane it may break, every shard, every flake. */
export function worstTriangles(lowPower: boolean): number {
	const power = lowPower ? 'lowPower' : 'desktop';
	return GLASS.maxBroken[power] * 2 + GLASS.shards[power] + GLASS.glitter[power];
}

/** A pane of glass, placed in the city. */
export interface Pane {
	/** Stable across hits: building, part, wall, and where on it. */
	readonly id: string;
	/** Its centre, world metres. */
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** Unit along the wall (the way its u grows) and out of it, on the ground plane. */
	readonly along: readonly [number, number];
	readonly out: readonly [number, number];
	readonly width: number;
	readonly height: number;
	/** A street-storey shopfront pane (#363: those come first). */
	readonly shop: boolean;
	/** The street under it: where its shards land. */
	readonly ground: number;
	/** Which of the broken looks (0..VARIANTS-1), and a 0..1 seed for its details. */
	readonly variant: number;
	readonly seed: number;
	/**
	 * No glass in it, ever: an opening its house was built with (#3493, a home's
	 * broken window). It is open whatever `Run.broken` says, and never in it.
	 */
	readonly open?: true;
}

/** How many broken looks a pane can take (render/city/glassView.ts draws each). */
export const VARIANTS = 4;

/** A pane breaking: which, when, and how hard it goes. */
export interface Break {
	readonly pane: Pane;
	/** When it goes, ms on the clock its hit was timed by (the run's): the ripple's, after the hit. */
	readonly at: number;
	/** 0..1.2: how hard the glass is thrown. */
	readonly force: number;
	/** Metres from the hit, for the sound's level. */
	readonly distance: number;
}

/** Breaks waiting for their moment, in the order they go. */
export class BreakQueue {
	private waiting: readonly Break[] = NONE;

	add(breaks: readonly Break[]): void {
		if (breaks.length) this.waiting = [...this.waiting, ...breaks].sort((a, b) => a.at - b.at);
	}

	/** Takes out the breaks whose time has come by `now`. */
	due(now: number): readonly Break[] {
		let i = 0;
		while (i < this.waiting.length && this.waiting[i]!.at <= now) i++;
		if (!i) return NONE;
		const out = this.waiting.slice(0, i);
		this.waiting = this.waiting.slice(i);
		return out;
	}

	/** Building `id` has fallen: what was about to break on it does not. */
	fell(id: number): void {
		this.waiting = this.waiting.filter((b) => buildingOf(b.pane) !== id);
	}

	clear(): void {
		this.waiting = NONE;
	}
}

/** FNV-1a: a pane id to 32 bits, for its look. */
export function hashId(id: string): number {
	let h = 0x811c9dc5;
	for (let i = 0; i < id.length; i++) {
		h ^= id.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return h >>> 0;
}

interface Wall {
	readonly facet: Facet;
	readonly length: number;
	readonly along: readonly [number, number];
}

interface Entry {
	readonly building: number;
	readonly part: number;
	readonly p: Part;
	/** The building's street: the shader's heights count from it. */
	readonly ground: number;
	/** A double-height lobby's ground part (#633): its two storeys one tall pane a bay. */
	readonly lobby: boolean;
	walls?: readonly Wall[];
	/** The building's doors that may stand in this part's glass, found the first time they are asked for. */
	doors?: readonly StreetDoor[];
}

/** Grid cell for the parts' lookup, metres. */
const CELL = 48;
/** More than any pane is wide or tall (facade.ts: the ribbon's 5.75 m): see `panesNear`. */
const PANE_MAX = 8;

/** The glass in a city: its panes found on demand. */
export class Panes {
	private readonly grid = new Map<number, Entry[]>();
	private readonly doorsOf: (building: number) => readonly StreetDoor[];
	/** `building:part` of each part with a door up a storey in its wall (#996, core/city/openings). */
	private readonly opened: ReadonlySet<string>;

	/**
	 * `doorsOf`: a building's doors (#732), the interiors' own street doors by
	 * default. Planning them is a ground floor's work, so it is done only for a
	 * part whose glass reaches down to a door, the first time a hit is near it.
	 */
	constructor(
		layout: CityLayout,
		doorsOf: (building: number) => readonly StreetDoor[] = (id) => streetDoorsOf(layout, id)
	) {
		this.doorsOf = doorsOf;
		this.opened = new Set(storeyOpenings(layout).map((o) => `${o.building}:${o.part}`));
		layout.buildings.forEach((b, building) => {
			const ground = b.parts[0]?.y0 ?? 0;
			b.parts.forEach((p, part) => {
				const lobby = part === 0 && hasTallLobby(b);
				if (p.facade === 'plain' && !p.shops && !lobby) return;
				const entry: Entry = { building, part, p, ground, lobby };
				for (let cx = Math.floor(p.x0 / CELL); cx <= Math.floor(p.x1 / CELL); cx++)
					for (let cz = Math.floor(p.z0 / CELL); cz <= Math.floor(p.z1 / CELL); cz++) {
						const key = this.key(cx, cz);
						const list = this.grid.get(key);
						if (list) list.push(entry);
						else this.grid.set(key, [entry]);
					}
			});
		});
	}

	private key(cx: number, cz: number) {
		return (cx + 2048) * 4096 + (cz + 2048);
	}

	private wallsOf(e: Entry): readonly Wall[] {
		if (!e.walls) {
			e.walls = facetsOf(e.p, () => false).map((facet) => {
				const dx = facet.b[0] - facet.a[0],
					dz = facet.b[1] - facet.a[1];
				const length = Math.hypot(dx, dz);
				return { facet, length, along: [dx / length, dz / length] as const };
			});
		}
		return e.walls;
	}

	/**
	 * Every pane of one building (#454: badly hurt, all its glass goes at once),
	 * low first, so a capped share still takes the shopfronts and the storeys
	 * over the street.
	 */
	ofBuilding(building: number): Pane[] {
		const out: { pane: Pane; distance: number }[] = [];
		const seen = new Set<Entry>();
		for (const list of this.grid.values())
			for (const e of list) {
				if (e.building !== building || seen.has(e)) continue;
				seen.add(e);
				this.wallsOf(e).forEach((w) => {
					const f = w.facet;
					const mid = w.length / 2;
					const at = {
						x: f.a[0] + w.along[0] * mid + f.out[0],
						y: (e.p.y0 + e.p.y1) / 2,
						z: f.a[1] + w.along[1] * mid + f.out[1]
					};
					const reach = Math.hypot(mid, (e.p.y1 - e.p.y0) / 2) + PANE_MAX + 2;
					const one: { pane: Pane; distance: number }[] = [];
					this.wallsNear(e, at, reach, one);
					out.push(...one.filter((o) => o.pane.id.startsWith(`${e.building}.${e.part}.`)));
				});
			}
		const unique = new Map(out.map((o) => [o.pane.id, o.pane]));
		return [...unique.values()].sort((a, b) => a.y - b.y || (a.id < b.id ? -1 : 1));
	}

	/** Every pane any of whose glass lies within `reach` of `at`, nearest first. */
	near(at: Vec3, reach: number): { pane: Pane; distance: number }[] {
		const seen = new Set<Entry>();
		const out: { pane: Pane; distance: number }[] = [];
		const c0x = Math.floor((at.x - reach) / CELL),
			c1x = Math.floor((at.x + reach) / CELL);
		const c0z = Math.floor((at.z - reach) / CELL),
			c1z = Math.floor((at.z + reach) / CELL);
		for (let cx = c0x; cx <= c1x; cx++)
			for (let cz = c0z; cz <= c1z; cz++) {
				for (const e of this.grid.get(this.key(cx, cz)) ?? []) {
					if (seen.has(e)) continue;
					seen.add(e);
					const p = e.p;
					if (at.y + reach < p.y0 || at.y - reach > p.y1) continue;
					const dx = Math.max(p.x0 - at.x, 0, at.x - p.x1);
					const dz = Math.max(p.z0 - at.z, 0, at.z - p.z1);
					if (dx * dx + dz * dz > reach * reach) continue;
					this.wallsNear(e, at, reach, out);
				}
			}
		return out.sort((a, b) => a.distance - b.distance || (a.pane.id < b.pane.id ? -1 : 1));
	}

	/**
	 * The doors that may stand in this part's glass (#732): a street door is at
	 * the building's foot, so only a ground part with glass that low (shopfronts,
	 * a tall lobby) can hold one. The rest of the facade glazes nothing under 4.2 m.
	 */
	private doorsIn(e: Entry): readonly StreetDoor[] {
		if (!e.doors) {
			const low = e.p.y0 <= e.ground + 1e-6 && (e.p.shops || e.lobby);
			// Or a door up a storey onto a footbridge (#996), at any height.
			e.doors = low || this.opened.has(`${e.building}:${e.part}`) ? this.doorsOf(e.building) : [];
		}
		return e.doors;
	}

	private wallsNear(
		e: Entry,
		at: Vec3,
		reach: number,
		out: { pane: Pane; distance: number }[]
	): void {
		const { p, ground, lobby } = e;
		const doors = this.doorsIn(e);
		this.wallsOf(e).forEach((w, wi) => {
			const f = w.facet;
			const rx = at.x - f.a[0],
				rz = at.z - f.a[1];
			// Only from in front: never through the building to the wall behind.
			const front = rx * f.out[0] + rz * f.out[1];
			if (front < -0.75 || front > reach) return;
			const m = rx * w.along[0] + rz * w.along[1];
			const spread = Math.sqrt(Math.max(reach * reach - front * front, 0));
			const m0 = Math.max(0, m - spread - PANE_MAX),
				m1 = Math.min(w.length, m + spread + PANE_MAX);
			if (m1 <= m0) return;
			// The shader's heights: above the building's own street.
			const y0 = Math.max(p.y0, at.y - spread - PANE_MAX) - ground;
			const y1 = Math.min(p.y1, at.y + spread + PANE_MAX) - ground;
			if (y1 <= y0) return;
			const rects = windowRects(
				p.facade,
				p.shops,
				f.u0 + m0 * f.uScale,
				f.u0 + m1 * f.uScale,
				y0,
				y1,
				f.faceTop - ground,
				lobby,
				f.uEnd
			);
			for (const r of rects) {
				const a = (r.u0 - f.u0) / f.uScale,
					b = (r.u1 - f.u0) / f.uScale;
				const width = b - a,
					height = r.y1 - r.y0;
				if (width < 0.2 || height < 0.2) continue;
				// Whole panes only, inside the wall's real outline (#437): under a wedge's
				// slope a gable's top storey is cut off by the roof. That glass stays the
				// shader's, unbreakable; a broken pane there would hang in the sky.
				const top = ground + r.y1;
				const end = (s: number) => wallTopAt(p, f.a[0] + w.along[0] * s, f.a[1] + w.along[1] * s);
				if (top > Math.min(end(a), end(b)) + 1e-6) continue;
				// Never a pane a door stands in (#732): the door is its own, not glass to break.
				if (doors.some((d) => doorIn(d, f, w.along, a, b, ground + r.y0, top))) continue;
				const mid = (a + b) / 2;
				const cy = ground + (r.y0 + r.y1) / 2;
				const da = Math.max(Math.abs(m - mid) - width / 2, 0);
				const dy = Math.max(Math.abs(at.y - cy) - height / 2, 0);
				const distance = Math.sqrt(da * da + front * front + dy * dy);
				if (distance > reach) continue;
				const id = `${e.building}.${e.part}.${wi}.${Math.round(r.u0 * 20)}.${Math.round(r.y0 * 20)}`;
				const h = hashId(id);
				out.push({
					distance,
					pane: {
						id,
						x: f.a[0] + w.along[0] * mid,
						y: cy,
						z: f.a[1] + w.along[1] * mid,
						along: w.along,
						out: f.out,
						width,
						height,
						shop: p.shops && r.y1 <= 4.3,
						ground,
						variant: h % VARIANTS,
						seed: ((h >>> 8) % 65536) / 65536
					}
				});
			}
		});
	}
}

/**
 * Does door `d` stand in the glass from `a` to `b` metres along wall `f` (from
 * its corner `a`), `y0` to `y1` high? On the wall's own plane and facing out
 * of it, and overlapping it by more than a hair.
 */
function doorIn(
	d: StreetDoor,
	f: Facet,
	along: readonly [number, number],
	a: number,
	b: number,
	y0: number,
	y1: number
): boolean {
	const eps = 1e-3;
	if (d.y0 >= y1 - eps || d.y1 <= y0 + eps) return false;
	if (d.out[0] * f.out[0] + d.out[1] * f.out[1] < 0.99) return false;
	const ox = d.a[0] - f.a[0],
		oz = d.a[1] - f.a[1];
	if (Math.abs(ox * f.out[0] + oz * f.out[1]) > 0.1) return false;
	const m = (q: readonly [number, number]) =>
		(q[0] - f.a[0]) * along[0] + (q[1] - f.a[1]) * along[1];
	const lo = Math.min(m(d.a), m(d.b)),
		hi = Math.max(m(d.a), m(d.b));
	return lo < b - eps && hi > a + eps;
}

export interface GlassOptions {
	readonly lowPower: boolean;
	/**
	 * Panes of the cap given over to something else counted in the same line
	 * (#454: the falling buildings' dust and fire, two triangles a puff as a
	 * pane is two), so the glass's share of the budget is unchanged.
	 */
	readonly cede?: number;
	/** Whose glass goes with whom (#1762): the game's shared record, else one of its own. */
	readonly attachments?: Attachments;
	/** The city's panes, where they are found already (guide/roam); absent, its own. */
	readonly panes?: Panes;
}

/** How far a cause reaches at `strength` (0..1). */
export function reachOf(cause: GlassCause, strength = 1): number {
	const [lo, hi] = GLASS.reach[cause];
	const k = Math.min(Math.max(strength, 0), 1);
	return lo + (hi - lo) * k;
}

/**
 * The rules of a run's glass: what a hit breaks, given what is broken already
 * (`stand`). Times are ms on whatever clock the caller keeps (city/glassSim:
 * the run's).
 */
export class Glass {
	readonly panes: Panes;
	private readonly broken = new Set<string>();
	/** Each building's glazing hangs on its walls (#1762): fallen (#454), it is gone and breaks no more. */
	readonly attachments: Attachments;
	private readonly pending = new BreakQueue();
	/** The list and the falls it stands at; null once it has broken more. */
	private at: readonly string[] | null = NO_IDS;
	private down: readonly number[] = [];
	private readonly perHit: number;
	private readonly blastPerHit: number;
	private readonly wakePerHit: number;
	private readonly max: number;
	private readonly shatterMost: number;

	constructor(layout: CityLayout, { lowPower, cede = 0, attachments, panes }: GlassOptions) {
		this.panes = panes ?? new Panes(layout);
		this.attachments = attachments ?? new Attachments(layout);
		layout.buildings.forEach((b, host) => {
			const p = b.parts[0];
			if (!p) return;
			const anchor = { x: (p.x0 + p.x1) / 2, y: p.y0, z: (p.z0 + p.z1) / 2 };
			this.attachments.attach({
				id: glazingOf(host),
				kind: 'glass',
				host,
				surface: 'wall',
				anchor
			});
		});
		this.perHit = lowPower ? GLASS.perHit.lowPower : GLASS.perHit.desktop;
		this.blastPerHit = lowPower ? GLASS.blastPerHit.lowPower : GLASS.blastPerHit.desktop;
		this.wakePerHit = lowPower ? GLASS.wakePerHit.lowPower : GLASS.wakePerHit.desktop;
		this.max = (lowPower ? GLASS.maxBroken.lowPower : GLASS.maxBroken.desktop) - cede;
		this.shatterMost = lowPower ? GLASS.shatter.lowPower : GLASS.shatter.desktop;
	}

	/** Stands the glass as a run left it (#2425): its panes `broken`, by id, and its buildings `fallen`. */
	stand(broken: readonly string[], fallen: readonly number[]): void {
		const same = fallen.length === this.down.length && fallen.every((id, i) => id === this.down[i]);
		if (same && broken === this.at) return;
		if (!same) {
			this.attachments.reset();
			for (const id of fallen) this.attachments.fell(id);
		}
		this.broken.clear();
		for (const id of broken) if (!this.gone(Number.parseInt(id, 10))) this.broken.add(id);
		this.pending.clear();
		this.at = broken;
		this.down = fallen;
	}

	/** Panes broken, or about to break. */
	get count(): number {
		return this.broken.size;
	}

	isBroken(id: string): boolean {
		return this.broken.has(id);
	}

	/**
	 * A hit at `at`: breaks the whole panes within its reach, nearest first,
	 * rippling outward from `now + delayMs` so a spread reads as a shockwave.
	 * Returns how many it set going.
	 */
	hit(cause: GlassCause, at: Vec3, now: number, strength = 1, delayMs = 0): number {
		const reach = reachOf(cause, strength);
		const force = GLASS.force[cause] * (0.6 + 0.4 * Math.min(Math.max(strength, 0), 1));
		const breaks: Break[] = [];
		let last = -Infinity;
		const wake = cause === 'wake';
		const most = cause === 'dumbfire' ? this.blastPerHit : wake ? this.wakePerHit : this.perHit;
		for (const { pane, distance } of this.panes.near(at, reach)) {
			if (breaks.length >= most || this.broken.size >= this.max) break;
			if (this.broken.has(pane.id)) continue;
			// The wake (#2403): only glass at or below the fighter's height.
			if (wake && pane.y - pane.height / 2 > at.y) continue;
			if (this.gone(buildingOf(pane))) continue;
			this.broken.add(pane.id);
			const jitter = pane.seed * GLASS.jitterMs;
			// Never sooner than the pane before it: nearest first, always.
			const t = Math.max(last, now + delayMs + (distance / GLASS.rippleSpeed) * 1000 + jitter);
			last = t;
			breaks.push({ at: t, pane, force, distance });
		}
		return this.breaking(breaks);
	}

	/** `breaks` on their way; how many. */
	private breaking(breaks: readonly Break[]): number {
		if (breaks.length) this.at = null;
		this.pending.add(breaks);
		return breaks.length;
	}

	/**
	 * A building badly hurt (#454): all its glass goes at once, up to `most`
	 * panes (the run's cap still holds), rippling up from the street from
	 * `now`. Returns how many it set going.
	 */
	shatter(building: number, now: number, most = this.shatterMost): number {
		if (this.gone(building)) return 0;
		const all = this.panes.ofBuilding(building).filter((p) => !this.broken.has(p.id));
		// Evenly through them, the street's first, when there are more than it may take.
		const step = Math.max(1, all.length / Math.max(1, most));
		const y0 = all[0]?.y ?? 0;
		const breaks: Break[] = [];
		for (let k = 0; k < all.length && breaks.length < most; k += step) {
			if (this.broken.size >= this.max) break;
			const pane = all[Math.floor(k)]!;
			this.broken.add(pane.id);
			const t = now + ((pane.y - y0) / GLASS.rippleSpeed) * 1000 + pane.seed * GLASS.jitterMs * 4;
			breaks.push({ at: t, pane, force: GLASS.force.missile, distance: 0 });
		}
		return this.breaking(breaks);
	}

	/**
	 * A building fallen (#454): its glass goes with it. Its broken panes leave
	 * the count (the rubble covers them), what was about to break does not, and
	 * no hit breaks its glass again this run.
	 */
	fell(building: number): void {
		this.attachments.fell(building);
		const prefix = `${building}.`;
		for (const id of [...this.broken]) if (id.startsWith(prefix)) this.broken.delete(id);
		this.pending.fell(building);
		this.at = null;
	}

	/** Whether building `id`'s glass went with it (#1762). */
	private gone(id: number): boolean {
		return this.attachments.isGone(glazingOf(id));
	}

	/** The breaks whose time has come by `now`, in the order they go. */
	due(now: number): readonly Break[] {
		return this.pending.due(now);
	}

	/** A new run: every pane whole again. */
	reset(): void {
		this.at = null;
		this.attachments.reset();
		this.stand(NO_IDS, []);
	}
}

/** The building a pane is in: its id starts with the building's index. */
export const buildingOf = (pane: Pick<Pane, 'id'>): number => Number.parseInt(pane.id, 10);
/** A building's glazing in the attachment record (#1762): one record a building, its panes cut from its walls. */
const glazingOf = (building: number): string => `glass:${building}`;

const NONE: readonly Break[] = [];
const NO_IDS: readonly string[] = [];

/** A falling shard: plain arrays, one slot each, so a burst allocates nothing. */
export class Shards {
	readonly capacity: number;
	readonly px: Float32Array;
	readonly py: Float32Array;
	readonly pz: Float32Array;
	readonly vx: Float32Array;
	readonly vy: Float32Array;
	readonly vz: Float32Array;
	/** Its spin: a unit axis and rad/s, and its turn at birth. */
	readonly ax: Float32Array;
	readonly ay: Float32Array;
	readonly az: Float32Array;
	readonly spin: Float32Array;
	readonly turn0: Float32Array;
	/** Its size (m) and its shape's seed. */
	readonly size: Float32Array;
	readonly shape: Float32Array;
	/** The street under its pane, and the pane's wall: its outward normal and offset. */
	readonly ground: Float32Array;
	readonly ox: Float32Array;
	readonly oz: Float32Array;
	readonly wall: Float32Array;
	readonly age: Float32Array;
	readonly alive: Uint8Array;
	private next = 0;
	private live = 0;
	readonly lifeMs: number;

	constructor(capacity: number, lifeMs: number) {
		this.capacity = capacity;
		this.lifeMs = lifeMs;
		const f = () => new Float32Array(capacity);
		this.px = f();
		this.py = f();
		this.pz = f();
		this.vx = f();
		this.vy = f();
		this.vz = f();
		this.ax = f();
		this.ay = f();
		this.az = f();
		this.spin = f();
		this.turn0 = f();
		this.size = f();
		this.shape = f();
		this.ground = f();
		this.ox = f();
		this.oz = f();
		this.wall = f();
		this.age = f();
		this.alive = new Uint8Array(capacity);
	}

	get count(): number {
		return this.live;
	}

	/** A slot for a new shard: the next free one, or the oldest. */
	spawn(): number {
		const i = this.next;
		this.next = (this.next + 1) % this.capacity;
		if (!this.alive[i]) this.live++;
		this.alive[i] = 1;
		this.age[i] = 0;
		return i;
	}

	kill(i: number): void {
		if (!this.alive[i]) return;
		this.alive[i] = 0;
		this.live--;
	}

	clear(): void {
		this.alive.fill(0);
		this.live = 0;
		this.next = 0;
	}
}

/** The glitter on the pavement: a ring of flakes, the oldest giving way. */
export class Glitter {
	readonly capacity: number;
	readonly x: Float32Array;
	readonly y: Float32Array;
	readonly z: Float32Array;
	readonly size: Float32Array;
	readonly seed: Float32Array;
	/** Its three corners' heights (#1039): flat on a tread, tilted to a ramp, `lift` over it. */
	readonly cy: Float32Array;
	private next = 0;
	private total = 0;
	/** Slots written since the renderer last took them. */
	private dirty: number[] = [];

	constructor(capacity: number) {
		this.capacity = capacity;
		this.x = new Float32Array(capacity);
		this.y = new Float32Array(capacity);
		this.z = new Float32Array(capacity);
		this.size = new Float32Array(capacity);
		this.seed = new Float32Array(capacity);
		this.cy = new Float32Array(capacity * 3);
	}

	get count(): number {
		return Math.min(this.total, this.capacity);
	}

	/** A flake at (x, y, z); its corners at `corners`' heights, or all at `y` (flat). */
	add(
		x: number,
		y: number,
		z: number,
		size: number,
		seed: number,
		corners: readonly number[] | null = null
	): number {
		const i = this.next;
		this.next = (this.next + 1) % this.capacity;
		this.total++;
		this.x[i] = x;
		this.y[i] = y;
		this.z[i] = z;
		this.size[i] = size;
		this.seed[i] = seed;
		for (let k = 0; k < 3; k++) this.cy[i * 3 + k] = corners?.[k] ?? y;
		this.dirty.push(i);
		return i;
	}

	/**
	 * Whether any flake lies within `reach` m of `at` on plan, and no more
	 * than half a metre under or over it (#416: a foot on broken glass).
	 */
	near(at: Vec3, reach: number): boolean {
		const r2 = reach * reach;
		for (let i = 0, n = this.count; i < n; i++) {
			const dx = this.x[i]! - at.x;
			const dz = this.z[i]! - at.z;
			if (dx * dx + dz * dz <= r2 && Math.abs(this.y[i]! - at.y) <= 0.5) return true;
		}
		return false;
	}

	/** The slots written since the last call. */
	take(): number[] {
		const d = this.dirty;
		this.dirty = [];
		return d;
	}

	clear(): void {
		this.next = 0;
		this.total = 0;
		this.dirty = [];
	}
}

/**
 * A flake's three corners on plan (#1039), as offsets from its middle: a
 * triangle turned by its seed, one spoke short. The renderer draws it from
 * these (render/city/glassView) and `settle` lays it on the floor by them.
 */
export function flakeCorners(seed: number, size: number): [number, number][] {
	const yaw = seed * Math.PI * 2;
	const out: [number, number][] = [];
	for (let k = 0; k < 3; k++) {
		const a = yaw + (k * Math.PI * 2) / 3 + (k === 1 ? 0.4 * seed : 0);
		const reach = size * (k === 2 ? 0.6 : 1);
		out.push([Math.cos(a) * reach, Math.sin(a) * reach]);
	}
	return out;
}

/**
 * A flake laid on the floor where its shard landed (#1039): its size and its
 * corners' heights, `lift` over the floor under each. Flat on a tread, tilted
 * to a ramp's slope. One that would straddle a step edge (a corner on another
 * tread, off a ledge, or a spoke bent over an edge) is shrunk toward its
 * middle until it lies on its own tread; one that is still over an edge at
 * its smallest leaves none (null), as a shard that leaves no glitter.
 */
export function settle(
	floor: FloorIndex,
	x: number,
	ground: number,
	z: number,
	size: number,
	seed: number
): { size: number; corners: [number, number, number] } | null {
	const from = ground + GLASS.reachUp;
	for (const k of GLASS.shrink) {
		const corners = flakeCorners(seed, size * k);
		const hs: number[] = [];
		let fits = true;
		for (const [dx, dz] of corners) {
			const h = floor.below(x + dx, from, z + dz);
			const run = Math.hypot(dx, dz);
			if (!(Math.abs(h - ground) <= run * GLASS.steepest)) {
				fits = false;
				break;
			}
			// Halfway out along the spoke: on a ramp, halfway up it.
			const mid = floor.below(x + dx / 2, from, z + dz / 2);
			if (!(Math.abs(mid - (ground + h) / 2) <= GLASS.straight)) {
				fits = false;
				break;
			}
			hs.push(h + GLASS.lift);
		}
		if (fits) return { size: size * k, corners: hs as [number, number, number] };
	}
	return null;
}

/**
 * Without a floor to ask (#1039 keeps it for a bare `Debris`, as the tests
 * make): what shard `i` lands on where it is: the sidewalk's kerb within a
 * sidewalk's width of its wall, the street past it. A raised building's
 * street is its terrace, sidewalks and all.
 */
function landing(s: Shards, i: number): number {
	const ground = s.ground[i]!;
	if (ground > 0) return ground;
	const front = s.ox[i]! * s.px[i]! + s.oz[i]! * s.pz[i]! - s.wall[i]!;
	return front < SIDEWALK ? GLASS.kerb : 0;
}

/** The shards and glitter a run's breaks throw: caps by power, stepped on the caller's clock. */
export class Debris {
	readonly shards: Shards;
	readonly glitter: Glitter;
	private readonly perM2: number;
	private readonly perPane: readonly [number, number];
	private readonly random: () => number;
	/**
	 * What the shards come down on (#1039): the city's floor (core/collision
	 * floorIndex over core/world/city landBoxes), the same query the pilot's
	 * feet stand by. Null, the old fixed street and kerb (`landing`).
	 */
	floor: FloorIndex | null = null;

	constructor({ lowPower }: GlassOptions, seed = 363) {
		const power = lowPower ? 'lowPower' : 'desktop';
		this.shards = new Shards(GLASS.shards[power], GLASS.shardLifeMs[power]);
		this.glitter = new Glitter(GLASS.glitter[power]);
		this.perM2 = GLASS.shardsPerM2[power];
		this.perPane = GLASS.shardsPerPane[power];
		this.random = seeded(seed);
	}

	/** How many shards a pane throws. */
	shardsFor(pane: Pane): number {
		const [lo, hi] = this.perPane;
		return Math.max(lo, Math.min(hi, Math.round(pane.width * pane.height * this.perM2)));
	}

	/** A pane bursts: its shards fly out of the frame and fall. */
	burst({ pane, force }: Break): void {
		const r = this.random;
		const s = this.shards;
		const n = this.shardsFor(pane);
		for (let k = 0; k < n; k++) {
			const i = s.spawn();
			const u = (r() - 0.5) * pane.width,
				v = (r() - 0.5) * pane.height;
			s.px[i] = pane.x + pane.along[0] * u + pane.out[0] * 0.15;
			s.py[i] = pane.y + v;
			s.pz[i] = pane.z + pane.along[1] * u + pane.out[1] * 0.15;
			// Out of the frame and a little up, fanning along the wall.
			const outward = (2.5 + 6 * r()) * force;
			const side = (r() - 0.5) * 5 * force;
			s.vx[i] = pane.out[0] * outward + pane.along[0] * side;
			s.vz[i] = pane.out[1] * outward + pane.along[1] * side;
			s.vy[i] = (0.5 + 3.5 * r()) * force;
			const ax = r() - 0.5,
				ay = r() - 0.5,
				az = r() - 0.5;
			const l = Math.hypot(ax, ay, az) || 1;
			s.ax[i] = ax / l;
			s.ay[i] = ay / l;
			s.az[i] = az / l;
			s.spin[i] = (4 + 10 * r()) * (r() < 0.5 ? -1 : 1);
			s.turn0[i] = r() * Math.PI * 2;
			s.size[i] = (pane.shop ? 0.35 : 0.3) + 0.55 * r();
			s.shape[i] = r();
			s.ground[i] = pane.ground;
			s.ox[i] = pane.out[0];
			s.oz[i] = pane.out[1];
			s.wall[i] = pane.out[0] * pane.x + pane.out[1] * pane.z;
		}
	}

	/** Falls every live shard `dtMs`; those that land leave glitter. */
	step(dtMs: number): void {
		if (dtMs <= 0) return;
		const dt = dtMs / 1000;
		const s = this.shards;
		const r = this.random;
		// A little air: flat glass flutters as it falls.
		const drag = Math.exp(-0.35 * dt);
		for (let i = 0; i < s.capacity; i++) {
			if (!s.alive[i]) continue;
			const age = s.age[i]! + dtMs;
			s.age[i] = age;
			const vy = s.vy[i]! - GLASS.gravity * dt;
			const vx = s.vx[i]! * drag,
				vz = s.vz[i]! * drag;
			s.vx[i] = vx;
			s.vy[i] = vy;
			s.vz[i] = vz;
			const was = s.py[i]!;
			const x = s.px[i]! + vx * dt,
				y = was + vy * dt,
				z = s.pz[i]! + vz * dt;
			s.px[i] = x;
			s.py[i] = y;
			s.pz[i] = z;
			// The floor under it now, found from where it was: a step's tread, a
			// ramp, a kerb, raised ground (#1039); never one it has fallen past.
			const found = this.floor?.below(x, was, z) ?? -Infinity;
			const floor = found > -Infinity ? found : landing(s, i);
			if (y <= floor) {
				if (r() < GLASS.glitterShare) {
					const size = s.size[i]! * (0.45 + 0.3 * r());
					const seed = r();
					if (this.floor && found > -Infinity) {
						const laid = settle(this.floor, x, floor, z, size, seed);
						if (laid) this.glitter.add(x, floor + GLASS.lift, z, laid.size, seed, laid.corners);
					} else this.glitter.add(x, floor + GLASS.lift, z, size, seed);
				}
				s.kill(i);
			} else if (age >= s.lifeMs) s.kill(i);
		}
	}

	clear(): void {
		this.shards.clear();
		this.glitter.clear();
	}
}
