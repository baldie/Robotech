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
import type { PlayerLook } from '../radarMark';
import type { MpClient } from './client';
import type { ParkedCraft, Pose, SeatBody, SeatId } from './messages';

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
// Stub (#1765, test first): the registry and the functions land with the fix.
export const VIEW_FIELDS: Readonly<Record<string, { readonly side: Side; readonly why: string }>> =
	{};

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
	/** The page's link, as main.ts boots it (`mpTabsSearch`). */
	readonly search: string;
	/** The city this page would roll alone (main.ts: a fresh seed each visit). */
	readonly fresh: () => number;
	readonly client: MpClient;
	/** The page's own body, the truth about its seat (the room's word about it is never used). */
	readonly own: Pose | null;
	/** Render time, ms, for the drawn poses. */
	readonly atMs: number;
}

export function worldView(page: PageInput): WorldView {
	void page;
	return { citySeed: Number.NaN, layoutHash: '', seats: [] };
}

export function diffViews(a: WorldView, b: WorldView): string[] {
	void a;
	void b;
	return [];
}
