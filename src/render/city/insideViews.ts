// The insides on screen round the pilot (#410): the whole inside of the
// building the pilot is at, and the lobbies (ground floors) of the buildings
// whose street doors stand open near them. Each is laid out a floor a slice
// (buildInteriorSteps) inside the frame's few milliseconds, then handed to the
// GPU; a building's lobby gives way to its whole inside once that is ready, and
// back again when the pilot moves on, so a doorway is never left empty.
import type { Scene } from '@babylonjs/core/scene';
import type { Interior } from '../../core/city/interior';
import { fitLobbies } from '../../core/city/stream';
import type { FootWorld } from '../../core/onfoot/world';
import { buildInteriorSteps, type InteriorGeometry } from './interior';
import { createInteriorView, type InteriorMeshes } from './interiorView';
import type { CeilingLights } from '../../core/city/ceilingLights';
import type { CityLook } from './looks';

type Kind = 'full' | 'lobby';

interface Slot {
	readonly kind: Kind;
	readonly inside: Interior;
	job: Generator<void, InteriorGeometry, void> | null;
	meshes: InteriorMeshes | null;
}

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
		lobbyTriangles?: number
	): void;
	/** Is something of this building's inside drawn (its lobby at least)? */
	shown(id: number): boolean;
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
		lights = null
	}: {
		offices?: boolean;
		sliced?: boolean;
		/** With Building destruction on (#531): a badly hurt building's offices are wrecked. */
		wrecks?: boolean;
		/** With Building destruction on (#626): a hurt building's ceiling lights go out. */
		lights?: CeilingLights | null;
	} = {}
): InsideViews {
	const slots = new Map<number, { full?: Slot; lobby?: Slot }>();

	function start(id: number, kind: Kind, inside: Interior): Slot {
		const b = world.layout.buildings[id]!;
		return {
			kind,
			inside,
			job: buildInteriorSteps(inside, b, {
				palette: look.palette,
				leaves: false,
				...(kind === 'lobby' ? { floors: [0], lite: true } : {})
			}),
			meshes: null
		};
	}

	/** One slice of a slot's build; true once it is drawn. */
	function advance(id: number, slot: Slot): boolean {
		if (!slot.job) return true;
		const r = slot.job.next();
		if (!r.done) return false;
		slot.job = null;
		slot.meshes = createInteriorView(scene, slot.inside, world.layout.buildings[id]!, look, {
			offices,
			leaves: false,
			geometry: r.value,
			furnish: slot.kind === 'full',
			...(wrecks ? { wrecked: () => world.interiors.isWrecked(id) } : {}),
			...(lights
				? {
						lights: {
							update: () => lights.update(id, slot.inside),
							state: (k: number, j: number) => lights.state(id, k, j),
							phase: (k: number, j: number) => lights.phase(id, k, j)
						}
					}
				: {})
		});
		return true;
	}

	const drop = (slot: Slot | undefined) => slot?.meshes?.dispose();
	const ready = (slot: Slot | undefined) => !!slot?.meshes;

	const hidden = new Set<number>();

	function build(current: number, lobbies: readonly number[], budgetMs: number, now: () => number) {
		// Let go of what is no longer wanted: a building's other kind only once its own is drawn.
		for (const [id, s] of slots) {
			const want: Kind | null = id === current ? 'full' : lobbies.includes(id) ? 'lobby' : null;
			if (!want) {
				drop(s.full);
				drop(s.lobby);
				slots.delete(id);
				continue;
			}
			const other = want === 'full' ? 'lobby' : 'full';
			if (s[other] && (ready(s[want]) || !ready(s[other]))) {
				drop(s[other]);
				delete s[other];
			}
		}
		// What to build, the current building first, then the lobbies nearest first.
		const order: [number, Kind][] = [];
		if (current >= 0) order.push([current, 'full']);
		for (const id of lobbies) if (id !== current) order.push([id, 'lobby']);
		const t0 = now();
		let slices = 0;
		for (const [id, kind] of order) {
			let s = slots.get(id);
			if (!s) slots.set(id, (s = {}));
			let slot = s[kind];
			if (!slot) {
				// A lobby waits for the stream to hold its building; the current one is built now if it must be.
				const inside = kind === 'full' ? world.interior(id) : world.interiors.peek(id);
				if (!inside) continue;
				slot = s[kind] = start(id, kind, inside);
			}
			const whole = !sliced && kind === 'full';
			while (slot.job) {
				if (!whole && slices > 0 && now() - t0 >= budgetMs) return;
				advance(id, slot);
				slices++;
			}
			// The other kind goes as soon as this one is drawn.
			const other = kind === 'full' ? 'lobby' : 'full';
			if (s[other] && slot.meshes) {
				drop(s[other]);
				delete s[other];
			}
		}
	}

	return {
		frame(current, lobbies, budgetMs, now = () => performance.now(), lobbyTriangles = Infinity) {
			build(current, lobbies, budgetMs, now);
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
			return ready(s?.full) || (ready(s?.lobby) && !hidden.has(id));
		},

		stats() {
			let triangles = 0,
				buildings = 0;
			for (const s of slots.values()) {
				const m = s.full?.meshes ?? s.lobby?.meshes;
				if (!m) continue;
				buildings++;
				triangles +=
					(s.full?.meshes?.stats.triangles ?? 0) + (s.lobby?.meshes?.stats.triangles ?? 0);
			}
			return { triangles, buildings };
		},
		dispose() {
			for (const s of slots.values()) {
				drop(s.full);
				drop(s.lobby);
			}
			slots.clear();
		}
	};
}
