// The insides on screen round the pilot (#410): the whole inside of the
// building the pilot is at, and the lobbies (ground floors) of the buildings
// whose street doors stand open near them. Each is laid out a floor a slice
// (buildInteriorSteps) and handed to the GPU a buffer a slice (#2704), inside
// the frame's few milliseconds, and shown once whole; a building's lobby gives
// way to its whole inside once that is ready, and back again when the pilot
// moves on, so a doorway is never left empty.
//
// With every building inside on (#629), the buildings round about are drawn
// whole, every floor, without their furniture (`around`, kind 'room'): the
// same skeleton the pilot finds on walking in, which then gains its furniture.
import type { Scene } from '@babylonjs/core/scene';
import { hasFloors, type Interior } from '../../core/city/interior';
import { fitLobbies } from '../../core/city/stream';
import { localeOf } from '../../core/world/locale';
import type { FootWorld } from '../../core/onfoot/world';
import { clearedGlassOf } from './clearedGlass';
import { buildInteriorSteps } from './interior';
import { createInteriorSteps, warmInteriorShaders, type InteriorMeshes } from './interiorView';
import type { CeilingLights } from '../../core/city/ceilingLights';
import type { CityLook } from './looks';

type Kind = 'full' | 'lobby' | 'room';
const KINDS: readonly Kind[] = ['full', 'lobby', 'room'];

interface Slot {
	readonly kind: Kind;
	readonly inside: Interior;
	job: Generator<void, InteriorMeshes, void> | null;
	meshes: InteriorMeshes | null;
}

/**
 * What is left of a frame's `budgetMs` for the views once the stream has taken
 * `spent` planning floors: never under half. A slice is small now (#2704), so
 * the one that always runs is not enough to keep up behind a busy stream.
 */
export const viewsShare = (budgetMs: number, spent: number): number =>
	Math.max(budgetMs - spent, budgetMs / 2);

export interface InsideViews {
	/**
	 * This frame: `current`'s whole inside (or -1 for none), the lobbies of
	 * `lobbies`. Builds what is missing within `budgetMs`; with `sliced` off
	 * (`?interiors=off`) `current`'s is built whole, there and then, as before.
	 */
	frame(
		current: number,
		lobbies: readonly number[],
		budgetMs: number,
		now?: () => number,
		/** The lobbies' triangles at most (#410): nearest first, one that would go over is hidden. */
		lobbyTriangles?: number,
		/** Every building inside (#629): these drawn whole, unfurnished, nearest first. */
		around?: readonly number[]
	): void;
	/** Is something of this building's inside drawn (its lobby at least)? */
	shown(id: number): boolean;
	/** Is this building's inside half built: started, and not yet whole? */
	started(id: number): boolean;
	/**
	 * The buildings drawn whole now (their own inside or, #629, a room's):
	 * the ones whose windows may show it. Changes bump `version`.
	 */
	drawn(): ReadonlySet<number>;
	readonly version: number;
	/**
	 * The pilot's head's height this frame (#1862), or null off foot: the
	 * current building's offices draw the floor it is on, not the camera's.
	 */
	stand(y: number | null): void;
	/** The skeletons' triangles drawn now, and how many buildings: for the headless check. */
	stats(): { triangles: number; buildings: number };
	dispose(): void;
}

export function createInsideViews(
	scene: Scene,
	world: FootWorld,
	look: CityLook,
	{
		offices = false,
		sliced = true,
		wrecks = false,
		lights = null,
		street = false
	}: {
		offices?: boolean;
		sliced?: boolean;
		/** With Building destruction on (#531): a badly hurt building's offices are wrecked. */
		wrecks?: boolean;
		/** With Building destruction on (#626): a hurt building's ceiling lights go out. */
		lights?: CeilingLights | null;
		/**
		 * Every building inside (#629, #650): the city leaves the windows of the
		 * buildings drawn whole clear, so their panes are seen from the street too.
		 */
		street?: boolean;
	} = {}
): InsideViews {
	// Their shaders compiled with the city, behind the biome card, not on the first building flown near (#2955).
	const warm = warmInteriorShaders(scene, look, {
		street,
		abandoned: !!localeOf(world.layout).abandoned
	});
	const slots = new Map<number, { full?: Slot; lobby?: Slot; room?: Slot }>();
	const whole = new Set<number>();
	let version = 0;
	let standing: number | null = null;

	/** A building's inside, laid out and then handed to the GPU, a slice at a time (#2704). */
	function* make(id: number, kind: Kind, inside: Interior): Generator<void, InteriorMeshes, void> {
		const b = world.layout.buildings[id]!;
		const geometry = yield* buildInteriorSteps(inside, b, {
			palette: look.palette,
			lights: look.lights,
			leaves: false,
			...(kind === 'lobby' ? { floors: [0], lite: true } : {})
		});
		return yield* createInteriorSteps(scene, inside, b, look, {
			offices,
			leaves: false,
			geometry,
			furnish: kind === 'full',
			standing: () => standing,
			street,
			cleared: clearedGlassOf(world.layout),
			...(wrecks ? { wrecked: () => world.interiors.isWrecked(id) } : {}),
			...(lights
				? {
						lights: {
							update: () => lights.update(id, inside),
							state: (k: number, j: number) => lights.state(id, k, j),
							phase: (k: number, j: number) => lights.phase(id, k, j)
						}
					}
				: {})
		});
	}

	/** One slice of a slot's build: its last one draws it. */
	function advance(slot: Slot) {
		const r = slot.job?.next();
		if (!r?.done) return;
		slot.job = null;
		slot.meshes = r.value;
	}

	const drop = (slot: Slot | undefined) => {
		// Given up on half made: its generator lets go of what it had.
		slot?.job?.return(undefined as never);
		slot?.meshes?.dispose();
	};
	const ready = (slot: Slot | undefined) => !!slot?.meshes;

	const hidden = new Set<number>();

	function build(
		current: number,
		lobbies: readonly number[],
		around: readonly number[],
		budgetMs: number,
		now: () => number
	) {
		const wanted = (id: number): Kind | null =>
			id === current
				? 'full'
				: lobbies.includes(id)
					? 'lobby'
					: around.includes(id)
						? 'room'
						: null;
		// Let go of what is no longer wanted: a building's other kinds only once its own is drawn.
		for (const [id, s] of slots) {
			let want = wanted(id);
			// A room is wanted where the whole inside is drawn already: it stays, furnished.
			if (want === 'room' && ready(s.full)) want = 'full';
			if (!want) {
				for (const k of KINDS) drop(s[k]);
				slots.delete(id);
				continue;
			}
			for (const other of KINDS) {
				if (other === want || !s[other]) continue;
				if (ready(s[want]) || !ready(s[other])) {
					drop(s[other]);
					delete s[other];
				}
			}
		}
		// What to build, the current building first, then the lobbies nearest first, then the rooms.
		const order: [number, Kind][] = [];
		if (current >= 0) order.push([current, 'full']);
		for (const id of lobbies) if (id !== current) order.push([id, 'lobby']);
		for (const id of around) if (id !== current && !lobbies.includes(id)) order.push([id, 'room']);
		const t0 = now();
		let slices = 0;
		for (const [id, kind] of order) {
			let s = slots.get(id);
			if (!s) slots.set(id, (s = {}));
			if (kind === 'room' && ready(s.full)) continue;
			let slot = s[kind];
			if (!slot) {
				// A lobby or a room waits for the stream to hold its building; the current one is built now if it must be.
				const inside = kind === 'full' ? world.interior(id) : world.interiors.peek(id);
				// A sealed building (#1380: a prefab or landmark tower, the pilot on its roof): no inside to draw.
				if (!inside || !hasFloors(inside)) continue;
				slot = s[kind] = { kind, inside, job: make(id, kind, inside), meshes: null };
			}
			const whole = !sliced && kind === 'full';
			while (slot.job) {
				if (!whole && slices > 0 && now() - t0 >= budgetMs) return;
				advance(slot);
				slices++;
			}
			// The other kinds go as soon as this one is drawn.
			for (const other of KINDS)
				if (other !== kind && s[other] && slot.meshes) {
					drop(s[other]);
					delete s[other];
				}
		}
	}

	/** Which buildings are drawn whole: their windows can be seen through (#629). */
	function settle() {
		let changed = false;
		for (const id of whole)
			if (!ready(slots.get(id)?.full) && !ready(slots.get(id)?.room)) {
				whole.delete(id);
				changed = true;
			}
		for (const [id, s] of slots)
			if ((ready(s.full) || ready(s.room)) && !whole.has(id)) {
				whole.add(id);
				changed = true;
			}
		if (changed) version++;
	}

	return {
		frame(
			current,
			lobbies,
			budgetMs,
			now = () => performance.now(),
			lobbyTriangles = Infinity,
			around = []
		) {
			build(current, lobbies, around, budgetMs, now);
			settle();
			// The lobbies drawn, nearest first, within their share of the budget.
			const meshesOf = (id: number) => (id === current ? null : slots.get(id)?.lobby?.meshes);
			const on = fitLobbies(lobbies, (id) => meshesOf(id)?.stats.triangles, lobbyTriangles);
			hidden.clear();
			for (const id of lobbies) {
				const m = meshesOf(id);
				if (!m) continue;
				const drawn = on.includes(id);
				for (const mesh of m.meshes) mesh.setEnabled(drawn);
				if (!drawn) hidden.add(id);
			}
		},
		shown: (id) => {
			const s = slots.get(id);
			return ready(s?.full) || ready(s?.room) || (ready(s?.lobby) && !hidden.has(id));
		},
		started: (id) => {
			const s = slots.get(id);
			return !!s && KINDS.some((k) => !!s[k]?.job);
		},
		drawn: () => whole,
		get version() {
			return version;
		},
		stand(y) {
			standing = y;
		},

		stats() {
			let triangles = 0,
				buildings = 0;
			for (const s of slots.values()) {
				const m = s.full?.meshes ?? s.room?.meshes ?? s.lobby?.meshes;
				if (!m) continue;
				buildings++;
				for (const k of KINDS) triangles += s[k]?.meshes?.stats.triangles ?? 0;
			}
			return { triangles, buildings };
		},
		dispose() {
			for (const s of slots.values()) for (const k of KINDS) drop(s[k]);
			slots.clear();
			whole.clear();
			warm.dispose();
			version++;
		}
	};
}
