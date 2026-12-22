/**
 * What each city thing is attached to (#1762): one record, so "goes with its
 * building" is written once and every kind reads it, as the shadow policy
 * (#1650) did for casting.
 *
 * Each placed thing has an attachment: its host (a building's id, or null for
 * the street), the surface it sits on, and its anchor. A thing whose host
 * falls goes with it, by default. Marks (bullet holes, cracks, scorches) are
 * too many and too short-lived for a record each: they attach by where they
 * land, through `carries`, which knows a building's fittings (a depot's comms
 * mast, #1748) as well as its walls and roof.
 *
 * The kinds on the record are `ATTACHED`; the ones still keeping a private
 * fall rule are `UNMOVED`, the next slices' list; a kind that never goes with
 * a building says why in `ATTACHMENT_OPT_OUTS`. `npm run attachments`
 * (tools/attachments/cli.ts) warns about anything else.
 *
 * Plain, serializable records keyed by id; the only run state is the hosts
 * fallen and the things moved off theirs, both cleared by `reset`.
 * Engine-free.
 */
import { bounds, type Bounds } from '../collision/proxy';
import { depotsOf } from '../depot/depots';
import { depotMastSolids } from '../depot/mast';
import type { Vec3 } from '../math';
import type { CityLayout } from './layout';
import { onBuilding } from './ruin';

/** Where on its host a thing sits. */
export type Surface = 'wall' | 'roof' | 'floor' | 'ground';

/** The kinds that read the record for their fall (#1762). */
export const ATTACHED = {
	/** Air conditioners on low-rise walls (#1060): core/city/acUnits. */
	'ac-unit': 'src/core/city/acUnits.ts',
	/** A building's glazing (#454): core/city/glass. */
	glass: 'src/core/city/glass.ts',
	/** Bullet holes, cracks and scorches, and the depot's mast with them (#581, #1748): main.ts. */
	mark: 'src/main.ts'
} as const;
export type AttachedKind = keyof typeof ATTACHED;

/**
 * Kinds that still keep their own "goes with its building" rule: the next
 * slices of #1762 move them onto the record and delete their line here. The
 * check (tools/attachments/cli.ts) turns hard once this is empty.
 */
export const UNMOVED: Readonly<Record<string, string>> = {
	'src/render/city/reliefView.ts': 'relief and its tears (#1632)',
	'src/render/city/depotStoresView.ts': 'depot stores (#1201)',
	'src/render/city/prefabView.ts': 'street-front prefabs',
	'src/render/city/roofPlantView.ts': 'roof plant',
	'src/render/city/farDoorView.ts': 'far doors',
	'src/core/city/ruinSim.ts': "the depot stores' posts",
	'src/core/run.ts': 'protoculture, taken off the rubble and never from a fallen building',
	'src/main.ts':
		"rooftop billboards, cassettes, depot racks, protoculture and new wreck scorch reading `fallen` (the marks' clean-up is moved)"
};

/**
 * Files that react to a building falling without being a thing on it, by
 * reason: the only reasons there are.
 */
export const ATTACHMENT_OPT_OUTS = {
	/** The building itself: its mesh, tiles, collision, hull shadow and rubble. */
	'the-building': [
		'src/render/city/index.ts',
		'src/core/city/ruin.ts',
		'src/render/city/shadowRig.ts'
	]
} as const satisfies Record<string, readonly string[]>;

export interface Attachment {
	/** Unique across every kind: `<kind>:<the kind's own id>`. */
	readonly id: string;
	readonly kind: AttachedKind;
	/** The building it hangs on or stands in, or null for the street. */
	readonly host: number | null;
	readonly surface: Surface;
	/** Where it is fixed, world metres. */
	readonly anchor: Vec3;
}

/** How far past a fitting's box a mark still lies on it (m): `onBuilding`'s margin. */
const MARK_MARGIN = 0.6;

/** The city's attachments: one per layout in the game, a fresh one per check. */
export class Attachments {
	private readonly records = new Map<string, Attachment>();
	private readonly byHost = new Map<number, Attachment[]>();
	/** Things moved off their host this run: an air conditioner let go, now lying where it fell. */
	private readonly moved = new Map<string, Attachment>();
	private readonly fallen = new Set<number>();
	private fittings: ReadonlyMap<number, readonly Bounds[]> | null = null;
	private _version = 0;

	constructor(readonly layout: CityLayout) {}

	/** Monotonic change counter for callers caching derived attachment state. */
	get version(): number {
		return this._version;
	}

	/** Whether any building has fallen since the last reset. */
	get hasAnyFallen(): boolean {
		return this.fallen.size > 0;
	}

	/** Records a placed thing; the same id again is the same thing, kept as first given. */
	attach(a: Attachment): void {
		if (this.records.has(a.id)) return;
		this.records.set(a.id, a);
		this._version++;
		if (a.host === null) return;
		const list = this.byHost.get(a.host);
		if (list) list.push(a);
		else this.byHost.set(a.host, [a]);
	}

	/** Its attachment now: where it was placed, or where it came to lie. */
	get(id: string): Attachment | undefined {
		return this.moved.get(id) ?? this.records.get(id);
	}

	/** Its host now, null on the street or unknown. */
	hostOf(id: string): number | null {
		return this.get(id)?.host ?? null;
	}

	/** The things placed on building `host` (as placed, of `kind` if given). */
	of(host: number, kind?: AttachedKind): readonly Attachment[] {
		const all = this.byHost.get(host) ?? [];
		return kind ? all.filter((a) => a.kind === kind) : all;
	}

	/**
	 * A thing come off its host (a unit let go, #1060) to lie on `host`
	 * (a podium's roof) or the street (null): it goes with that one now.
	 */
	move(id: string, host: number | null, surface: Surface, anchor: Vec3): void {
		const a = this.records.get(id);
		if (!a) return;
		this.moved.set(id, { ...a, host, surface, anchor });
		this._version++;
	}

	/** The building, if any, a point lying at `at` rests on: its footprint, up to a metre over its roof. */
	restingOn(at: Vec3): number | null {
		const n = this.layout.buildings.length;
		for (let id = 0; id < n; id++) if (onBuilding(this.layout, id, at, 0)) return id;
		return null;
	}

	/** Building `host` coming down: everything on it goes with it. */
	fell(host: number): void {
		this.fallen.add(host);
		this._version++;
	}

	hasFallen(host: number): boolean {
		return this.fallen.has(host);
	}

	/** Whether it went with its host. */
	isGone(id: string): boolean {
		const host = this.hostOf(id);
		return host !== null && this.fallen.has(host);
	}

	/**
	 * Whether a mark at `at` lies on building `host` (#581, #1748): on its
	 * walls or roof (`onBuilding`), or on a fitting it carries, the depot's
	 * mast reaching 44 m over its roof.
	 */
	carries(host: number, at: Vec3): boolean {
		if (onBuilding(this.layout, host, at)) return true;
		for (const b of this.fittingsOf(host)) {
			if (
				at.x >= b.min.x - MARK_MARGIN &&
				at.x <= b.max.x + MARK_MARGIN &&
				at.y >= b.min.y - MARK_MARGIN &&
				at.y <= b.max.y + MARK_MARGIN &&
				at.z >= b.min.z - MARK_MARGIN &&
				at.z <= b.max.z + MARK_MARGIN
			)
				return true;
		}
		return false;
	}

	/** Building `host`'s fittings' boxes as they stand when built: found once per layout. */
	fittingsOf(host: number): readonly Bounds[] {
		if (!this.fittings) {
			const m = new Map<number, Bounds[]>();
			for (const d of depotsOf(this.layout))
				m.set(
					d.building,
					depotMastSolids(this.layout, d).map((b) => bounds([b]))
				);
			this.fittings = m;
		}
		return this.fittings.get(host) ?? [];
	}

	/** A new run: every host standing, everything back where it was placed. */
	reset(): void {
		this.fallen.clear();
		this.moved.clear();
		this._version++;
	}
}

const shared = new WeakMap<CityLayout, Attachments>();

/** The game's one record for `layout`, shared by every kind and the marks. */
export function attachmentsOf(layout: CityLayout): Attachments {
	let a = shared.get(layout);
	if (!a) shared.set(layout, (a = new Attachments(layout)));
	return a;
}
