/**
 * Tells a swarm that is stuck from one that is only being an insect (#3503). It is
 * handed what each Invid was doing, a frame at a time, and reads nothing else: no
 * game, no random stream, and nothing here can change a run. ./jams.frame makes the
 * frames from the runner, ./jams.run is the command, ./jams.md says what it looks for.
 *
 * Time only counts against a Scout while it is trying to go somewhere it could get
 * to. All else it does (`Doing`) stops its clock and does not set it back, so
 * neither a change of mind nor a glance about hides that it is getting nowhere.
 */
export interface Spot {
	readonly x: number;
	readonly z: number;
}

export const DOINGS = [
	/** Off to somewhere it can get to. The only one that can be held against it. */
	'move',
	/** Its claw is out: going up, coming down or on its way back. */
	'claw',
	/** Bent over a plant of its own. */
	'tend',
	/** Where it was making for, looking about, or peeking into a house. */
	'look',
	/** Stopped for something: turned to an engine or a glimpse, or its thrust swelling. */
	'wait',
	/** Stopped by a Soldier's call, or lost without the Soldier. */
	'called',
	/** Watching a door it was told to. */
	'post',
	'fly',
	/** Its way ends short of where it wants to be: there is none, or it found none. */
	'blocked',
	/** Nowhere to go: right by its quarry between claws, or as good as there. */
	'idle'
] as const;
export type Doing = (typeof DOINGS)[number];

/** One Invid in one frame. */
export interface Seen {
	/** Its own, from start to end. */
	readonly id: number;
	readonly up: boolean;
	/** Whether it is judged. A Soldier is not: it is a body in the way. */
	readonly judged: boolean;
	readonly x: number;
	readonly z: number;
	readonly doing: Doing;
	/** A name for where it is going, the same whenever it is the same place, and where that is now. */
	readonly goal: string | null;
	readonly to: Spot | null;
	/** Metres of its own way left. */
	readonly left: number;
	/** Its claw went up at its quarry in this frame. */
	readonly contact: boolean;
}

export interface Frame {
	readonly ms: number;
	/** Which wave this is: with another one, all that was known of the last is dropped. */
	readonly wave?: number;
	readonly invid: readonly Seen[];
}

/** Every bar. Set on development towns alone (./jams.md). */
export const JAMS = {
	/** Its record is kept in stretches this long, and looked over this often, ms. */
	everyMs: 100,
	checkMs: 500,
	/** One that last tried longer ago than this (ms) has turned to something else. */
	pauseMs: 2000,
	/** `ms` of trying must fit in this many times as long, or what it did between was the point. */
	span: 2.5,
	/** It tried for this long (ms), got no nearer than `gain` and stayed within `radius` (m). */
	stuck: { ms: 8000, gain: 1, radius: 1 },
	/** Shoved about in a pack one covers more ground. This many of them, each this near the next (m), are one. */
	pack: { radius: 3, least: 3, near: 5 },
	/** One that was as near as `pack.near` to them, went the same way, and is this far on since (m), got through. */
	through: { gain: 4, alike: Math.PI / 4 },
	/** It walked this fast (m/s), over as long as this, and turned back this often, for no more than `gain` of what it walked. */
	shuttle: { ms: [12_000, 30_000], pace: 1.5, turns: 4, gain: 0.2 },
	/** A frame later than this (ms), or a step faster than this (m/s), is a cut. */
	cut: { ms: 250, speed: 40 },
	/** A goal it has not made for in this long (ms) is new to it again. */
	forgetMs: 60_000,
	/** No more names than this in what is written out. */
	names: 6
} as const;

export const CAUSES = ['stuck', 'jam', 'shuttle'] as const;
/** One or two held fast; a pack of which nobody gets through; back and forth. */
export type Cause = (typeof CAUSES)[number];

export type Scope = 'straggler' | 'pack' | 'wave';
const scopeOf = (n: number, up: number): Scope =>
	n < JAMS.pack.least ? 'straggler' : n * 2 >= up ? 'wave' : 'pack';

/** The first window of its cause in a run. All in metres and ms. */
export interface Suspect {
	readonly cause: Cause;
	/** At its worst. `wave`: three or more, and half of all there are. `pack`: three or more. */
	scope: Scope;
	readonly fromMs: number;
	readonly toMs: number;
	readonly ids: readonly number[];
	/** How many Scouts were up. */
	readonly up: number;
	readonly region: Spot & { readonly r: number };
	/** Where they were going. */
	readonly goals: readonly string[];
	/** Each one's own over the window, on average. */
	readonly progress: { readonly gained: number; readonly walked: number; readonly turns: number };
	/** What all the Scouts up gained in that time, m a second each. */
	readonly swarm: number;
	/** When none was left of it; null if it lasted to the end. */
	overMs: number | null;
	/** The most there were in it at once, and how often it came back: the same cause is not told twice. */
	most: number;
	later: number;
}

export interface Report {
	/** One a cause at the most, in the order they came. */
	readonly suspects: readonly Suspect[];
	/** Scout-ms up, and the share of it spent on each. */
	readonly liveMs: number;
	readonly doing: Readonly<Record<Doing, number>>;
	/** The share of it one was in a suspect window of any cause. */
	readonly suspectShare: number;
	/** The share of it one was held up in a pack that was getting through: a queue, and no fault. */
	readonly queuedShare: number;
	/** Metres gained toward its goals, a second for each Scout up. */
	readonly pace: number;
}

/** A stretch of one's trying to get somewhere. */
interface Stretch {
	readonly fromMs: number;
	toMs: number;
	ms: number;
	x: number;
	z: number;
	walked: number;
	gained: number;
	/** How far its goal itself went. */
	fled: number;
}

interface Track {
	last: Seen;
	/** The nearest it has been to each goal by its own way, and when it last made for it. */
	readonly best: Map<string, { left: number; ms: number }>;
	tried: Stretch[];
	/** What it had tried when it last made contact, and when that was. */
	came: readonly Stretch[];
	contactMs: number;
}

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const total = <T>(list: readonly T[], of: (t: T) => number) => list.reduce((n, t) => n + of(t), 0);

/** The end of `t`'s trying that comes to `ms`; null while there is not that much, or it is spread too thin. */
function lately({ tried }: Track, ms: number, now: number): Stretch[] | null {
	let had = 0;
	for (let k = tried.length - 1; k >= 0; k--) {
		const s = tried[k]!;
		if (now - s.fromMs > ms * JAMS.span) return null;
		had += s.ms;
		if (had >= ms) return tried.slice(k);
	}
	return null;
}

/** How often it turned back on itself, a step of under a metre being no step. */
function turnsIn(list: readonly Stretch[]): number {
	let from: Spot = list[0]!;
	let [dx, dz, turns] = [0, 0, 0];
	for (const p of list) {
		const [x, z] = [p.x - from.x, p.z - from.z];
		const d = Math.hypot(x, z);
		if (d < 1) continue;
		if (x * dx + z * dz < -0.7 * d * Math.hypot(dx, dz)) turns++;
		[dx, dz, from] = [x, z, p];
	}
	return turns;
}

/** One with its window, as a check has it. */
interface Held {
	readonly t: Track;
	readonly list: readonly Stretch[];
}

export function watchJams() {
	const tracks = new Map<number, Track>();
	const suspects = new Map<Cause, Suspect>();
	const spent = Object.fromEntries(DOINGS.map((d) => [d, 0])) as Record<Doing, number>;
	let before: { ms: number; wave: number | undefined } | null = null;
	let check = 0;
	let [liveMs, gained, suspectMs, queuedMs] = [0, 0, 0, 0];

	/** One frame of `t`'s going somewhere, `walked` m of it. */
	function went(t: Track, s: Seen, ms: number, dt: number, walked: number) {
		const { last } = t;
		const goal = s.goal ?? '';
		for (const [k, b] of t.best) if (ms - b.ms > JAMS.forgetMs) t.best.delete(k);
		let fled = 0;
		const b = t.best.get(goal);
		let gain = 0;
		if (!b) t.best.set(goal, { left: s.left, ms });
		else {
			if (last.goal === s.goal && last.to && s.to) {
				fled = apart(last.to, s.to);
				// As much as it went away from it, or came to meet it, is none of its own doing.
				const d = apart(last, last.to);
				if (d > 1e-6)
					b.left +=
						((s.to.x - last.to.x) * (last.to.x - last.x) +
							(s.to.z - last.to.z) * (last.to.z - last.z)) /
						d;
			}
			// Nobody is brought nearer by more than it walked: a wall came down.
			gain = Math.min(walked, Math.max(0, b.left - s.left));
			b.left = Math.min(b.left, s.left);
			b.ms = ms;
		}
		const open = t.tried.at(-1);
		if (open && open.ms < JAMS.everyMs && ms - open.fromMs < 2 * JAMS.everyMs) {
			open.ms += dt;
			open.toMs = ms;
			[open.x, open.z] = [s.x, s.z];
			open.walked += walked;
			open.gained += gain;
			open.fled += fled;
		} else {
			t.tried.push({
				...{ fromMs: ms - dt, toMs: ms, ms: dt, x: s.x, z: s.z },
				...{ walked, gained: gain, fled }
			});
			const oldest = ms - Math.max(...JAMS.shuttle.ms) * JAMS.span;
			while (t.tried[0]!.fromMs < oldest) t.tried.shift();
		}
		gained += gain;
	}

	/** All that touch one of `held`, and all that touch those: a pack, to its edges. */
	function packOf(of: Track, all: readonly Track[]): Track[] {
		const pack = [of];
		for (let k = 0; k < pack.length; k++)
			for (const o of all)
				if (!pack.includes(o) && apart(o.last, pack[k]!.last) <= JAMS.pack.near) pack.push(o);
		return pack;
	}

	/** Whether what `held` of `pack` wait for is being got to: a queue, however long it is. */
	function served(held: readonly Held[], pack: readonly Track[]): boolean {
		const { near } = JAMS.pack;
		const from = Math.min(...held.map(({ list }) => list[0]!.fromMs));
		const alike = (o: Track) =>
			held.some(({ t }) => {
				if (o.last.goal !== null && o.last.goal === t.last.goal) return true;
				if (!o.last.to || !t.last.to) return false;
				const [a, b] = [o, t].map(({ last }) =>
					Math.atan2(last.to!.x - t.last.x, last.to!.z - t.last.z)
				);
				return Math.cos(a! - b!) >= Math.cos(JAMS.through.alike);
			});
		for (const o of tracks.values()) {
			if (pack.includes(o) && o.contactMs >= from) return true;
			if (held.some(({ t }) => t === o || apart(t.last, o.last) <= near)) continue;
			// One held fast while the rest stream by is held fast all the same.
			if (held.length < JAMS.pack.least) continue;
			// It was among them, and now it is not.
			const did = [...o.came, ...o.tried];
			const k = did.findIndex(
				(s) => s.fromMs >= from && held.some(({ t }) => apart(t.last, s) <= near)
			);
			if (k < 0) continue;
			if (o.contactMs >= from) return true;
			if (alike(o) && total(did.slice(k), (s) => s.gained) >= JAMS.through.gain) return true;
		}
		return false;
	}

	function look(now: number) {
		const all = [...tracks.values()];
		const scouts = all.filter((t) => t.last.judged);
		const trying = scouts.filter((t) => now - (t.tried.at(-1)?.toMs ?? -Infinity) <= JAMS.pauseMs);
		const found: Record<Cause, Held[]> = { stuck: [], jam: [], shuttle: [] };

		const slow: Held[] = [];
		for (const t of trying) {
			const list = lately(t, JAMS.stuck.ms, now);
			if (!list || total(list, (s) => s.gained) >= JAMS.stuck.gain) continue;
			if (list.every((s) => apart(s, list[0]!) < JAMS.pack.radius)) slow.push({ t, list });
		}
		const seen = new Set<Track>();
		for (const { t } of slow) {
			if (seen.has(t)) continue;
			const pack = packOf(t, all);
			const held = slow.filter((h) => pack.includes(h.t));
			for (const h of held) seen.add(h.t);
			if (served(held, pack)) {
				queuedMs += held.length * JAMS.checkMs;
				continue;
			}
			if (held.length >= JAMS.pack.least) found.jam.push(...held);
			else
				found.stuck.push(
					...held.filter(({ list }) => list.every((s) => apart(s, list[0]!) < JAMS.stuck.radius))
				);
		}

		const { shuttle } = JAMS;
		const fast = new Set([...found.stuck, ...found.jam].map(({ t }) => t));
		for (const t of trying) {
			if (fast.has(t)) continue;
			for (const ms of shuttle.ms) {
				const list = lately(t, ms, now);
				if (!list) continue;
				const walked = total(list, (s) => s.walked);
				// Following one that goes back and forth is no fault of its own.
				if (walked - total(list, (s) => s.fled) < (shuttle.pace * ms) / 1000) continue;
				if (total(list, (s) => s.gained) > shuttle.gain * walked) continue;
				if (turnsIn(list) < shuttle.turns) continue;
				const held = { t, list };
				if (!served([held], packOf(t, all))) found.shuttle.push(held);
				break;
			}
		}

		for (const cause of CAUSES) {
			const held = found[cause];
			const had = suspects.get(cause);
			if (!held.length) {
				if (had) had.overMs ??= Math.round(now);
			} else if (!had) suspects.set(cause, told(cause, held, scouts, now));
			else {
				if (had.overMs !== null) had.later++;
				had.overMs = null;
				if (held.length > had.most) {
					had.most = held.length;
					had.scope = scopeOf(held.length, scouts.length);
				}
			}
		}
		const any = new Set(CAUSES.flatMap((c) => found[c].map(({ t }) => t)));
		suspectMs += any.size * JAMS.checkMs;
	}

	function told(cause: Cause, held: readonly Held[], scouts: readonly Track[], now: number) {
		const n = held.length;
		const places = held.flatMap(({ list }) => list);
		const mid = { x: total(places, (p) => p.x) / places.length, z: 0 };
		mid.z = total(places, (p) => p.z) / places.length;
		const fromMs = Math.min(...places.map((p) => p.fromMs));
		const tenth = (v: number) => Math.round(v * 10) / 10;
		const each = (of: (h: Held) => number) => tenth(total(held, of) / n);
		const swarm = total(scouts, (t) => total(t.tried, (s) => (s.fromMs >= fromMs ? s.gained : 0)));
		const goals = [...new Set(held.map(({ t }) => t.last.goal ?? 'nowhere'))].sort();
		const more = goals.length - JAMS.names;
		const out: Suspect = {
			cause,
			scope: scopeOf(n, scouts.length),
			fromMs: Math.round(fromMs),
			toMs: Math.round(now),
			ids: held.map(({ t }) => t.last.id).sort((a, b) => a - b),
			up: scouts.length,
			region: {
				...{ x: tenth(mid.x), z: tenth(mid.z) },
				r: tenth(Math.max(...places.map((p) => apart(p, mid))))
			},
			goals: more > 0 ? [...goals.slice(0, JAMS.names), `and ${more} more`] : goals,
			progress: {
				gained: each(({ list }) => total(list, (s) => s.gained)),
				walked: each(({ list }) => total(list, (s) => s.walked)),
				turns: each(({ list }) => turnsIn(list))
			},
			swarm: Math.round((swarm / scouts.length / ((now - fromMs) / 1000)) * 100) / 100,
			...{ overMs: null, most: n, later: 0 }
		};
		return out;
	}

	return {
		see({ ms, wave, invid }: Frame): void {
			const dt = before ? ms - before.ms : 0;
			if (before && (dt <= 0 || dt > JAMS.cut.ms || wave !== before.wave)) {
				tracks.clear();
				check = 0;
				for (const s of suspects.values()) s.overMs ??= Math.round(before.ms);
			}
			before = { ms, wave };
			const here = new Set(invid.filter((s) => s.up).map((s) => s.id));
			for (const id of [...tracks.keys()]) if (!here.has(id)) tracks.delete(id);
			for (const s of invid) {
				if (!s.up) continue;
				const t = tracks.get(s.id);
				const walked = t ? apart(t.last, s) : 0;
				if (!t || walked > Math.max(1, (JAMS.cut.speed * dt) / 1000)) {
					const fresh: Track = {
						last: s,
						best: new Map(),
						tried: [],
						came: [],
						contactMs: -Infinity
					};
					tracks.set(s.id, fresh);
					continue;
				}
				if (s.judged) {
					liveMs += dt;
					spent[s.doing] += dt;
				}
				if (s.contact) [t.contactMs, t.came] = [ms, t.tried.length ? t.tried : t.came];
				// It got what it came for, or went another way than on its feet.
				if (s.contact || s.doing === 'fly') t.tried = [];
				else if (s.doing === 'move') went(t, s, ms, dt, walked);
				t.last = s;
			}
			if (ms < check) return;
			check = ms + JAMS.checkMs;
			look(ms);
		},
		report(): Report {
			const of = (v: number) => (liveMs > 0 ? Math.round((v / liveMs) * 1000) / 1000 : 0);
			return {
				suspects: [...suspects.values()].map((s) => ({ ...s })),
				liveMs: Math.round(liveMs),
				doing: Object.fromEntries(DOINGS.map((d) => [d, of(spent[d])])) as Report['doing'],
				suspectShare: Math.min(1, of(suspectMs)),
				queuedShare: Math.min(1, of(queuedMs)),
				pace: of(gained * 1000)
			};
		}
	};
}
