/**
 * The protoculture radar (#415). David, 2026-12-09: "small radar UI when on
 * foot with pings for protoculture. If it is above the player the blip should
 * be an upwards chevron. No radar when inside veritech, but the same subtle
 * blip sfx will be used when near a building hiding the protoculture pickup."
 *
 * On foot: a heading-up scope. Every `period` a ping goes out; a pickup in
 * range lights when the ping reaches it, and sounds the blip, so two pickups
 * near are two blips, the nearer first. A pickup more than a storey's step over or under the
 * pilot's feet is a chevron, up or down. Buildings further than the scope's
 * range but within `rim` show as a dim pip on its edge, so there is always a
 * way to go.
 *
 * In the Veritech: no scope, only the blip, once as a building that still
 * hides one comes within `craftRange`.
 *
 * The blip is sparing (#654). David, 2026-12-10: "theres too much protoculture
 * spread around the city causing the radar to constantly be going off." It
 * sounds for a new contact only: the first ping to reach a building's
 * protoculture (or the tape) blips, and that building is then heard until the
 * pilot is `forget` metres past the scope's range from it. Two blips are never
 * nearer than `quiet`, and the ping goes out from the pilot, so a ping finding
 * several new contacts at once sounds the nearest. The scope still lights every
 * contact on every ping: the eye has it all, the ear only what is new.
 *
 * The enemy is on it too (#654: "the enemy should appear on the radar"): each
 * standing foe a red-pink wedge (loot FOE_LOOK, the colour of the HUD's
 * spotted `!`), on the scope within range and a pip on its edge out to
 * `foeRim`. Its height never makes it a chevron (a pod's body rides 13 m over
 * the street), and it never blips: the blip is for what is hidden.
 * `?radarfoes=off` is the debug kill switch.
 *
 * The spare Veritech is on it too (#676), from when it is up at its bay until
 * the pilot is in it: a contact on the scope within range, and held on its edge
 * in its direction however far off it is (the bay is 450 to 800 m away), so
 * there is always a way back into the air. Like a foe it is never a chevron and
 * never blips: it is not new, the pilot knows it is there. `?spareradar=off` is
 * the debug kill switch.
 *
 * Only the nearest protoculture, the disc and the stereo always (#690). David,
 * 2026-12-10: "With the city being so huge it's hard to find the disc and
 * radio. Moreover the radar is constantly going off because there's so much
 * protoculture spread around." So the scope draws the protoculture of the
 * `nearest` buildings that still hide some, and no others, and the blip
 * sounds only for those. Minmei's tape (in the record store) and the stereo
 * (in the radio shop) each have a steady mark, held on the edge in their
 * direction at any distance as the spare is, on the scope like any contact
 * within range: always lit, never blinking, never a blip. The boomboxes are
 * marked only while a disc is carried (#2312, core/cassette boomboxesMarked:
 * first the disc, then where to play it; kept by David, #2414). Standard since #1082:
 * the #654 radar is gone.
 *
 * Always shown is one property of a kind (#998, loot ALWAYS_SHOWN): the
 * spare, the disc, the stereo and the targeting beacon (#927) are each held
 * on the edge at any distance, steady and silent, by the same rule. The
 * beacon is marked on its shelf, lying where it was dropped, and planted on
 * its roof until the strike is over; carried, it is with the pilot.
 *
 * Placing a building's pickups exactly takes hundreds of milliseconds
 * (city/protoculture pickupsFor), so the radar never asks for it: it uses the
 * building's own once on foot has placed them (the building at hand), and
 * until then a guess from the roll alone (city/protoculture pickupGuess, a few
 * ms, handed in as `guess`), one new building a frame, nearest first: the
 * floors are right, the spot is the lot's middle. A fallen building's dolls
 * are found where they lie on its rubble (#3328). Engine-free, and free of the
 * city's code, so the HUD can import it without pulling the city into the boot.
 */
import type { CityLayout } from '../city/layout';
import type { PlayerContact } from '../net/radarMark';
import { ALWAYS_SHOWN, type LootPoint, type LootShape, type RadarKind } from './loot';
import type { Protoculture } from './protoculture';
import type { RadarPlan, RadarPlanner } from './radarPlan';

/*
 * Taste call (taste:ui and taste:audio, #415 card): the scope's reach and its
 * rhythm. David chose the pulse look on the card (#434, A). 60 m is the street and the buildings either side of it, deep lots
 * included (a 58 m lot's far pickups were off a 40 m scope from the kerb); a
 * ping every 2 s is calm (the HUD blinks no faster than once a second, theme.css).
 *
 * Taste call (taste:pacing, #654; a guess, not yet seen by David): the blip
 * for new contacts only, never two within 8 s, a contact heard until the pilot
 * is 20 m past range from it; the rim out to 150 m, as the thinner protoculture
 * (city/protoculture PROTOCULTURE_SPREAD) leaves the nearest up to about 140 m
 * off; foes on the edge out to 400 m.
 */
export const RADAR = {
	/** The scope's radius on foot (m, on plan). */
	range: 60,
	/** Buildings out to here show as pips on the scope's edge (m, on plan). */
	rim: 150,
	/** Foes out to here show as pips on the scope's edge (m, on plan). */
	foeRim: 400,
	/** Milliseconds from one ping to the next. */
	period: 2000,
	/** Milliseconds the pulse ring takes to reach the edge. */
	travel: 1200,
	/** More than this over or under the pilot's feet is a chevron (m): a storey is 3.2. */
	storey: 1.5,
	/** In the Veritech: a building nearer than this blips (m). */
	craftRange: 60,
	/** The least time from one blip to the next (ms), on foot or in the Veritech. */
	quiet: 8000,
	/** A heard contact is new again once the pilot is this far past the range from it (m). */
	forget: 20,
	/** Buildings guessed a frame: each is an interior build, about 3 ms. */
	budget: 1,
	/** The buildings hiding protoculture the scope draws (#690): the nearest this many. */
	nearest: 3
} as const;

export interface Contact {
	/** A pickup's id, or `<building>.guess` while its spot is only guessed. */
	readonly id: string;
	/** Heading-up, in scope radii: to the right and ahead. A rim pip has length 1. */
	readonly right: number;
	readonly ahead: number;
	/** 1 a storey or more over the pilot (an up chevron), -1 under, else 0. */
	readonly level: -1 | 0 | 1;
	/** Beyond the scope's range: a pip on its edge, never pinged. */
	readonly rim: boolean;
	/** 1 the moment a ping reaches it, fading to 0 over a period. */
	readonly lit: number;
	/** What it is (#556): its colour and shape on the scope; `foe` an enemy (#654), `spare` the spare Veritech (#676). */
	readonly kind: RadarKind;
	/** Drawn as this and not its kind's own shape: the garage a spare Cyclone waits in (#2902) or a parked Cyclone (#3730). */
	readonly shape?: LootShape;
	/** Drawn in this colour rather than its kind's own: the parked Cyclone (#3730). */
	readonly colour?: string;
	/**
	 * Held on the edge in its direction at any distance, solid where the other
	 * pips are dim, and steady: a kind always shown (#998, loot ALWAYS_SHOWN).
	 */
	readonly held: boolean;
	/** Under attack: flashes urgently on the scope and its edge (#4369, Alpha hangar raid). */
	readonly alert?: true;
}

export interface RadarFrame {
	readonly contacts: readonly Contact[];
	/** Where the ping is: 0 to 1 through the period. */
	readonly phase: number;
	/** A ping reached a new contact this frame, and the radar has been quiet long enough: play the blip. */
	readonly blip: boolean;
	/** The other players in multiplayer (#1592, core/net/radarMark): none in single player. */
	readonly players?: readonly PlayerContact[];
}

/** A standing foe, where it is: its body. */
export interface FoeAt {
	readonly x: number;
	readonly y: number;
	readonly z: number;
}

/** A point to find: a placed pickup, or a guess at the lot's middle. */
export interface Target {
	readonly id: string;
	readonly building: number;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly guess: boolean;
	/** What it is (#556): protoculture unless said. */
	readonly kind?: RadarKind;
}

export interface Radar {
	/**
	 * On foot: the pilot's feet at `at`, looking along `yaw` (forward is sin,
	 * cos); `foes` the enemies standing (#654), none if left out; `spare` the
	 * spare Veritech while it waits for the pilot (#676), null once boarded.
	 * `range` is the scope's radius in metres: `RADAR.range`, or further while
	 * the suit's button holds it enlarged (#1236); the edge's pips reach as
	 * much further.
	 */
	foot(
		at: { x: number; y: number; z: number },
		yaw: number,
		dtMs: number,
		foes?: readonly FoeAt[],
		spare?: (FoeAt & { readonly shape?: LootShape; readonly colour?: string }) | null,
		range?: number,
		/** Salvage points still to take (#4098, Earth): each a contact of kind `salvage`, within the rim only. */
		salvage?: readonly FoeAt[],
		/** The hangar with the Alpha Fighter in it, once its cloth is off (#4362, Earth): held on the edge however far; `alert` while raided (#4369). */
		alpha?: (FoeAt & { readonly alert?: true }) | null
	): RadarFrame;
	/**
	 * The streets and buildings under the scope (#1236, ./radarPlan), in scope
	 * radii at `range`: null without a planner.
	 */
	plan?(at: { x: number; z: number }, yaw: number, range: number): RadarPlan | null;
	/** In the Veritech at `at`: true when the blip should play this frame. */
	craft(at: { x: number; y: number; z: number }, dtMs: number): boolean;
	/** Back in the machine, out of it, or a restart: the ping starts over, and every contact is new again. */
	rest(): void;
	/** How many buildings have been guessed: for a test. */
	readonly guessed: number;
}

export interface RadarWorld {
	readonly layout: CityLayout;
	/** The buildings whose lot, grown by `margin`, holds (x, z). */
	at(x: number, z: number, margin: number): readonly number[];
}

/** Metres on plan from (x, z) to a lot: 0 on it. */
function toLot(l: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) {
	return Math.hypot(Math.max(l.x0 - x, 0, x - l.x1), Math.max(l.z0 - z, 0, z - l.z1));
}

/**
 * The kinds whose ping sounds the blip (#415): what is hidden. The rest only
 * light (#556), foes too (#654); the disc is held steady and silent (#690).
 */
const sounds = (kind: RadarKind) => kind === 'protoculture';

/** What a sounding contact is heard as (#654): its building, so a guess that becomes placed is not new. */
const heardAs = (t: Target, kind: RadarKind) =>
	t.building >= 0 ? `${kind}@${t.building}` : `${kind}:${t.id}`;

/** The point in the ping's period at which the ring reaches a contact, 0 to 1: nearer first. */
export function pingAt(right: number, ahead: number): number {
	return (Math.min(1, Math.hypot(right, ahead)) * RADAR.travel) / RADAR.period;
}

/** The enemy on the scope (#654): standard; `?radarfoes=off` is the debug kill switch. */
export function pickRadarFoes(search: string): boolean {
	const raw = new URLSearchParams(search).get('radarfoes')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** The spare Veritech on the scope (#676): standard; `?spareradar=off` is the debug kill switch. */
export function pickSpareRadar(search: string): boolean {
	const raw = new URLSearchParams(search).get('spareradar')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * The Veritech the radar marks while the pilot is out of it (#676, #1507): the
 * spare staged at its bay, or the machine the pilot got out of, where it was
 * left. Both are `run.craft` then, so one contact, the spare's kind and mark.
 * Null when boarded, off (`?spareradar=off`), or no machine is left (MIA).
 */
export function veritechOnRadar(a: {
	enabled: boolean;
	onFoot: boolean;
	mia: boolean;
	craft: { x: number; y: number; z: number };
}): FoeAt | null {
	return a.enabled && a.onFoot && !a.mia ? a.craft : null;
}

/**
 * The kinds held on the edge at any distance, steady and silent (#998): every
 * kind loot ALWAYS_SHOWN names.
 */
export const heldKind = (kind: RadarKind) => ALWAYS_SHOWN[kind];

/** Only the targets of the `n` buildings hiding protoculture nearest (x, z); every other kind kept (#690). */
function nearestHolders<T extends Target>(ts: readonly T[], x: number, z: number, n: number): T[] {
	const by = new Map<number, number>();
	for (const t of ts) {
		if ((t.kind ?? 'protoculture') !== 'protoculture') continue;
		const d = Math.hypot(t.x - x, t.z - z);
		if (d < (by.get(t.building) ?? Infinity)) by.set(t.building, d);
	}
	if (by.size <= n) return [...ts];
	const keep = new Set(
		[...by]
			.sort((a, b) => a[1] - b[1])
			.slice(0, n)
			.map(([b]) => b)
	);
	return ts.filter((t) => (t.kind ?? 'protoculture') !== 'protoculture' || keep.has(t.building));
}

export function createRadar(
	protoculture: Pick<Protoculture, 'known' | 'collected'> &
		Partial<Pick<Protoculture, 'shown' | 'loose'>>,
	world: RadarWorld,
	/** A building's floors that hide one, by the roll alone, and their heights. */
	guessFloors: (id: number) => readonly { readonly floor: number; readonly y: number }[],
	/**
	 * More to find, placed (#450): Minmei's cassette on its shelf, and the
	 * stereo (#690: from the start, kind `stereo`). None if absent.
	 */
	extra: () => readonly Target[] = () => [],
	/**
	 * The rest of the pickups (#556): the run's supplies and the depots'
	 * toolkits. On the scope in their own colours, lit by the ping but never
	 * blipping (the blip is protoculture's and the tape's), and never heard
	 * from the Veritech.
	 */
	loot: () => readonly LootPoint[] = () => [],
	/** The map under the enlarged scope (#1236, ./radarPlan); none if absent. */
	planner: RadarPlanner | null = null
): Radar {
	const held = heldKind;
	const guesses = new Map<number, Target[]>();
	/** Milliseconds since each contact was last pinged. */
	const since = new Map<string, number>();
	/** The contacts already blipped for (#654), by `heardAs`. */
	const heard = new Set<string>();
	let clock = 0;
	/** Milliseconds since the last blip. */
	let hush = Infinity;

	/** May a new contact blip now? If so it is heard, and the radar goes quiet. */
	function announce(key: string): boolean {
		if (heard.has(key) || hush < RADAR.quiet) return false;
		heard.add(key);
		hush = 0;
		return true;
	}

	function guess(id: number): Target[] {
		const l = world.layout.buildings[id]!.lot;
		const x = (l.x0 + l.x1) / 2,
			z = (l.z0 + l.z1) / 2;
		return guessFloors(id).map((f) => ({
			id: `${id}.${f.floor}`,
			building: id,
			x,
			y: f.y,
			z,
			guess: true
		}));
	}

	/** What is still to find in the buildings within `reach` of (x, z), guessing one more if it may. */
	/**
	 * Still to find: not collected, and (#1822, the Endless economy's dolls
	 * arriving over time) come already. A guess has no doll to say so, so its
	 * building and floor stand for one.
	 */
	const open = (t: Target) =>
		!protoculture.collected.has(t.id) &&
		(!t.guess || !protoculture.shown || protoculture.shown({ id: t.id, building: t.building }));

	function targets(x: number, z: number, reach: number): Target[] {
		const ids = world.at(x, z, reach);
		let next = -1,
			nextD = Infinity;
		const out: Target[] = [];
		for (const id of ids) {
			const placed = protoculture.known(id);
			if (placed) {
				for (const p of placed)
					if (!protoculture.collected.has(p.id))
						out.push({ id: p.id, building: id, x: p.x, y: p.y, z: p.z, guess: false });
				continue;
			}
			const g = guesses.get(id);
			if (g) {
				for (const t of g) if (open(t)) out.push(t);
				continue;
			}
			const d = toLot(world.layout.buildings[id]!.lot, x, z);
			if (d < nextD) {
				nextD = d;
				next = id;
			}
		}
		// A fallen building is out of `world.at`: what it threw onto its rubble is found there (#3328),
		// by its lot's distance, as a standing one's is.
		for (const p of protoculture.loose?.(x, z, Infinity) ?? [])
			if (toLot(world.layout.buildings[p.building]!.lot, x, z) <= reach)
				out.push({ id: p.id, building: p.building, x: p.x, y: p.y, z: p.z, guess: false });
		// The kinds always shown are held at any distance (#690, #998).
		for (const t of extra())
			if (held(t.kind ?? 'protoculture') || Math.hypot(t.x - x, t.z - z) <= reach + 60) out.push(t);
		for (let n = 0; n < RADAR.budget && next >= 0; n++) {
			const g = guess(next);
			guesses.set(next, g);
			for (const t of g) if (open(t)) out.push(t);
			next = -1;
		}
		return out;
	}

	return {
		get guessed() {
			return guesses.size;
		},
		rest() {
			clock = 0;
			hush = Infinity;
			since.clear();
			heard.clear();
		},
		plan(at, yaw, range) {
			return planner ? planner(at, yaw, range) : null;
		},
		foot(at, yaw, dtMs, foes = [], spare = null, scope = RADAR.range, salvage = [], alpha = null) {
			// Enlarged (#1236): the scope reaches `scope`, and the edge as much further.
			const range = Math.max(RADAR.range, scope);
			const grown = range - RADAR.range;
			const rimReach = RADAR.rim + grown;
			const foeRim = RADAR.foeRim + grown;
			hush += Math.max(0, dtMs);
			const before = clock;
			clock += Math.max(0, dtMs);
			const wraps = Math.floor(clock / RADAR.period) > Math.floor(before / RADAR.period);
			const from = (before % RADAR.period) / RADAR.period;
			const to = (clock % RADAR.period) / RADAR.period;
			/** The ping passed `p` (0-1 of the period) this frame. */
			const passed = (p: number) =>
				dtMs >= RADAR.period ||
				(before === 0 && p === 0) ||
				(wraps ? p > from || p <= to : p > from && p <= to);
			const fwdX = Math.sin(yaw),
				fwdZ = Math.cos(yaw);
			const ts = targets(at.x, at.z, rimReach);
			for (const p of loot())
				if (held(p.kind) || Math.hypot(p.x - at.x, p.z - at.z) <= rimReach)
					ts.push({ ...p, building: -1, guess: false });
			// One contact per guessed building: the floor nearest the pilot's.
			const best = new Map<number, Target>();
			const all: Target[] = [];
			for (const t of ts) {
				if (!t.guess) {
					all.push(t);
					continue;
				}
				const b = best.get(t.building);
				if (!b || Math.abs(t.y - at.y) < Math.abs(b.y - at.y)) best.set(t.building, t);
			}
			all.push(...best.values());
			const listed = nearestHolders(all, at.x, at.z, RADAR.nearest);
			foes.forEach((f, i) =>
				listed.push({
					id: `foe.${i}`,
					building: -1,
					x: f.x,
					y: f.y,
					z: f.z,
					guess: false,
					kind: 'foe'
				})
			);
			salvage.forEach((s, i) => {
				if (Math.hypot(s.x - at.x, s.z - at.z) <= rimReach)
					listed.push({
						id: `salvage.${i}`,
						building: -1,
						x: s.x,
						y: s.y,
						z: s.z,
						guess: false,
						kind: 'salvage'
					});
			});
			// The Alpha Fighter's hangar (#4362), once found.
			if (alpha) {
				const { x, y, z } = alpha;
				listed.push({ id: 'alpha', building: -1, x, y, z, guess: false, kind: 'alpha' });
			}
			if (spare)
				listed.push({
					id: 'spare',
					building: -1,
					x: spare.x,
					y: spare.y,
					z: spare.z,
					guess: false,
					kind: 'spare'
				});
			const contacts: Contact[] = [];
			let blip = false;
			const seen = new Set<string>();
			/** The heard contacts still near enough to stay heard. */
			const near = new Set<string>();
			// Nearest first, so a ping that finds two new contacts in one frame names the nearer.
			const order = listed
				.map((t) => ({ t, d: Math.hypot(t.x - at.x, t.z - at.z) }))
				.sort((a, b) => a.d - b.d);
			for (const { t, d } of order) {
				const kind = t.kind ?? 'protoculture';
				const foe = kind === 'foe';
				const spareIt = kind === 'spare';
				// Always shown (#998): the spare (#676), the disc and the stereo (#690), the beacon.
				const still = held(kind);
				const dx = t.x - at.x,
					dz = t.z - at.z;
				// Held on the edge however far.
				if (!still && d > (foe ? foeRim : rimReach)) continue;
				let right = (dx * fwdZ - dz * fwdX) / range;
				let ahead = (dx * fwdX + dz * fwdZ) / range;
				const rim = d > range;
				if (rim) {
					right /= d / range;
					ahead /= d / range;
				}
				const dy = t.y - at.y;
				const level = foe || spareIt ? 0 : dy > RADAR.storey ? 1 : dy < -RADAR.storey ? -1 : 0;
				const id = t.guess ? `${t.building}.guess` : t.id;
				seen.add(id);
				const key = sounds(kind) && !still ? heardAs(t, kind) : null;
				if (key && d <= range + RADAR.forget) near.add(key);
				let ms = (since.get(id) ?? Infinity) + Math.max(0, dtMs);
				if (!rim && passed(pingAt(right, ahead))) {
					ms = 0;
					if (key && announce(key)) blip = true;
				}
				since.set(id, ms);
				// Steady (#690, #998): always lit, never blinking with the ping.
				const lit = still ? 1 : rim ? 0 : Math.max(0, 1 - ms / RADAR.period);
				contacts.push({
					id,
					right,
					ahead,
					level,
					rim,
					lit,
					kind,
					held: still,
					...(spareIt && spare?.shape ? { shape: spare.shape } : {}),
					...(spareIt && spare?.colour ? { colour: spare.colour } : {}),
					...(kind === 'alpha' && alpha?.alert ? { alert: true as const } : {})
				});
			}
			for (const id of [...since.keys()]) if (!seen.has(id)) since.delete(id);
			for (const key of [...heard]) if (!near.has(key)) heard.delete(key);
			return { contacts, phase: to, blip };
		},
		craft(at, dtMs) {
			clock = 0;
			since.clear();
			hush += Math.max(0, dtMs);
			const reach = RADAR.craftRange + RADAR.forget;
			/** The nearest building not yet heard, within range; and every one near enough to stay heard. */
			let fresh: string | null = null,
				freshD = Infinity;
			const near = new Set<string>();
			const found = targets(at.x, at.z, reach).filter((t) => !held(t.kind ?? 'protoculture'));
			// Only the nearest few buildings are heard on the near radar (#690).
			for (const t of nearestHolders(found, at.x, at.z, RADAR.nearest)) {
				const l = world.layout.buildings[t.building]!.lot;
				const d = Math.hypot(toLot(l, at.x, at.z), at.y - t.y);
				if (d > reach) continue;
				const key = heardAs(t, t.kind ?? 'protoculture');
				near.add(key);
				if (d <= RADAR.craftRange && !heard.has(key) && d < freshD) {
					freshD = d;
					fresh = key;
				}
			}
			for (const key of [...heard]) if (!near.has(key)) heard.delete(key);
			return fresh !== null && announce(fresh);
		}
	};
}
