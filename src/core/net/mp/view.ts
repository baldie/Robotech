/**
 * What a player can see of a shared world, as one plain record per page
 * (#1765), and which of it is shared. Two bugs in one week were the same
 * mistake: a value the other player sees worked out on each tab instead of
 * read from the room (the other pilot drawn red, #1737; a city each, #1753).
 * The two-client test (view.test.ts) builds this record on two pages in one
 * room and fails on any shared field that differs.
 *
 * `VIEW_FIELDS` puts every field on one side: `shared` (the same on every
 * page, read from the room) or `local` (each page's own on purpose). A field
 * a view carries that is on neither side fails the test, so a new one has to
 * be placed.
 */
import { cityLayout } from '../../city/simCity';
import { pickCitySeed } from '../../city/pick';
import { playerLook, tagLook, type PlayerLook } from '../radarMark';
import { roomCitySearch } from '../mpTabs';
import type { MpClient } from './client';
import type { ParkedCraft, Pose, SeatBody, SeatId } from './messages';
import { packParked, withoutParked } from './parked';

/** Which side a field is on. */
export type Side = 'shared' | 'local';

/**
 * Every field of a `WorldView` (`world.<key>`) and of each of its seats
 * (`seat.<key>`), with its side and why. Fields only the page has (the
 * camera, the menus, the HUD's own state) are listed `local` so nobody adds
 * them as shared by mistake.
 *
 * Not here: whether a remote body casts a shadow. No page input decides it
 * (every remote copy casts, render/mp/remoteShadows.test.ts, #1645), so there
 * is nothing per page to compare.
 */
export const VIEW_FIELDS: Readonly<Record<string, { readonly side: Side; readonly why: string }>> =
	{
		'world.citySeed': {
			side: 'shared',
			why: "the room's world seed (#1753), never the page's roll"
		},
		'world.layoutHash': {
			side: 'shared',
			why: 'the city built from that seed: streets, buildings, depots, and whether its pavement is the thinned one of low power'
		},
		'world.seats': { side: 'shared', why: 'who is in the room, by seat id' },
		'world.camera': { side: 'local', why: "the page's own chase or pilot camera" },
		'world.ui': { side: 'local', why: 'menus, the name field, the Experimental picks' },
		'seat.id': { side: 'shared', why: "the room's seat id" },
		'seat.name': { side: 'shared', why: "the roster's cleaned name: the name tag" },
		'seat.colour': {
			side: 'shared',
			why: "the roster's colour: the tint and the pilot's stripe (#1737)"
		},
		'seat.body': { side: 'shared', why: 'craft or pilot on foot (#1607)' },
		'seat.pose': {
			side: 'shared',
			why: "the body's newest pose, its parked craft apart: the sender's own on its page, the room's elsewhere"
		},
		'seat.parked': {
			side: 'shared',
			why: 'the Veritech left parked (#1737), at the precision the wire packs it to (#1758): a millimetre, a ten-thousandth'
		},
		'seat.radarDot': {
			side: 'shared',
			why: 'the map dot: a white ring, the seat colour inside (#1592)'
		},
		'seat.tagDot': { side: 'shared', why: "the name tag's text and dot colours (#1592)" },
		'seat.drawnPose': {
			side: 'local',
			why: "drawn 100 ms back on the page's own render clock: the same track, sampled at a different time"
		}
	};

/** One seat as a page shows it. */
export interface SeatView {
	readonly id: SeatId;
	readonly name: string;
	readonly colour: string;
	readonly body: SeatBody | null;
	readonly pose: Pose | null;
	readonly parked: ParkedCraft | null;
	readonly radarDot: PlayerLook;
	readonly tagDot: { readonly text: string; readonly dot: string };
	readonly drawnPose: Pose | null;
}

/** The world as one page shows it. */
export interface WorldView {
	readonly citySeed: number;
	readonly layoutHash: string;
	/** Every seat in the roster, this page's own too, by id. */
	readonly seats: readonly SeatView[];
}

/** One page: its link, its own roll, its client, the pose of its own body, and its render time. */
export interface PageInput {
	/** The page's link, as a tracer page boots it. */
	readonly search: string;
	/** The city this page would roll alone (main.ts: a fresh seed each visit). */
	readonly fresh: () => number;
	readonly client: MpClient;
	/** The device's low power (#2434): its city has fewer boxes to meet. */
	readonly lowPower?: boolean;
	/** The page's own body, the truth about its seat (the room's word about it is never used). */
	readonly own: Pose | null;
	/** Render time, ms, for the drawn poses. */
	readonly atMs: number;
}

/** FNV-1a over a string, as 8 hex digits. */
function fnv(text: string): string {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
	return (h >>> 0).toString(16).padStart(8, '0');
}

/** JSON with every object's keys sorted: two pages' records compare by value, not by key order. */
function stable(value: unknown): string {
	return JSON.stringify(value, (_, v: unknown) =>
		v && typeof v === 'object' && !Array.isArray(v)
			? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
			: v
	);
}

/**
 * The world as `page` shows it, read the way the page reads it: its city
 * through `roomCitySearch` and `pickCitySeed` (main.ts), the others from the
 * roster and the room's poses (render/mp/tabs), the map dot and the tag from
 * core/net/radarMark.
 */
export function worldView(page: PageInput): WorldView {
	const { client } = page;
	const citySearch = roomCitySearch(page.search, client.seed);
	const citySeed = pickCitySeed(citySearch, page.fresh);
	const layoutHash = fnv(
		JSON.stringify([cityLayout(citySearch, citySeed), page.lowPower ?? false])
	);
	const drawn = new Map(client.remotes(page.atMs).map((r) => [r.id, r.pose]));
	const seats = [...client.roster]
		.sort((a, b) => a.id - b.id)
		.map((entry): SeatView => {
			const mine = entry.id === client.you;
			const pose = mine ? page.own : client.latest(entry.id);
			return {
				id: entry.id,
				name: entry.name,
				colour: entry.colour,
				body: pose?.body ?? null,
				pose: pose && withoutParked(pose),
				// As the wire packs it (#1758), on the sender's page too: that is what every other page draws.
				parked: pose?.parked ? packParked(pose.parked) : null,
				radarDot: playerLook(entry.colour),
				tagDot: tagLook(entry.colour),
				drawnPose: mine ? page.own : (drawn.get(entry.id) ?? null)
			};
		});
	return { citySeed, layoutHash, seats };
}

/**
 * Where two pages' views differ, as paths (`citySeed`, `seats.2.colour`):
 * every `shared` field compared, `local` ones skipped, and any field on
 * neither side reported as `unlisted <path>`. Seats pair up by id; a seat one
 * page has and the other does not is `seats.<id>`.
 */
export function diffViews(a: WorldView, b: WorldView): string[] {
	const out: string[] = [];
	const walk = (x: object, y: object, scope: 'world' | 'seat', path: string) => {
		const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
		for (const key of keys) {
			const at = path ? `${path}.${key}` : key;
			const field = VIEW_FIELDS[`${scope}.${key}`];
			if (!field) {
				out.push(`unlisted ${at}`);
				continue;
			}
			if (field.side === 'local') continue;
			const u = (x as Record<string, unknown>)[key];
			const v = (y as Record<string, unknown>)[key];
			if (scope === 'world' && key === 'seats') {
				const ours = new Map((u as SeatView[]).map((s) => [s.id, s]));
				const theirs = new Map((v as SeatView[]).map((s) => [s.id, s]));
				for (const id of new Set([...ours.keys(), ...theirs.keys()])) {
					const s = ours.get(id);
					const t = theirs.get(id);
					if (!s || !t) out.push(`seats.${id}`);
					else walk(s, t, 'seat', `seats.${id}`);
				}
			} else if (stable(u) !== stable(v)) out.push(at);
		}
	};
	walk(a, b, 'world', '');
	return out;
}
