// The debug look inside a building (#217): `?biome=city&interior=<id>` (or
// `&at=inside`) builds that one building's inside and hands the camera to a
// free-flying eye, so the skeleton can be walked round before anything can
// walk there. The fighter waits where it spawned (main.ts holds it still).
//
// Keys: W/S forward and back, A/D sideways, E or Space up, Q or C down,
// arrows (or a drag) to look, Shift to hurry, [ and ] a floor down or up,
// T the stairwell, G the street door.
import type { Scene } from '@babylonjs/core/scene';
import type { ChaseView } from '../../core/camera/chase';
import { freeEyeLooking, freeView, stepFreeEye, type FreeEye } from '../../core/camera/free';
import {
	createInteriors,
	interiorViewpoint,
	type InteriorAim,
	pickInteriorView,
	type Interior,
	type InteriorView,
	type Interiors
} from '../../core/city/interior';
import { CeilingLights, type LightSource } from '../../core/city/ceilingLights';
import { RUIN } from '../../core/city/ruin';
import type { CityLayout } from '../../core/city/layout';
import { pickOffices } from '../../core/city/pick';
import { createInteriorView, type InteriorLights, type InteriorMeshes } from './interiorView';
import type { CityLook } from './looks';

export interface InteriorDebug {
	readonly building: number;
	readonly interiors: Interiors;
	readonly meshes: InteriorMeshes;
	/** The camera this frame, after the held keys have moved it. */
	view(dtMs: number): ChaseView;
	dispose(): void;
}

/** What a headless check drives, on window. */
type Vec3 = { x: number; y: number; z: number };

interface DebugHandle {
	__robotechInterior?: {
		building: number;
		floors: number;
		goto(floor: number, aim: InteriorAim): void;
		/** Stands the eye at a point looking at another: for capture scripts. */
		look(eye: Vec3, target: Vec3): void;
		/** The interior's triangles drawn: its skeleton and its furniture. */
		triangles(): { skeleton: number; furniture: number; drawCalls: number };
		/** Resolves once the furniture's kits are in. */
		furnished: Promise<void>;
	};
}

const TURN = 1.6;

export function startInteriorDebug(
	scene: Scene,
	layout: CityLayout,
	look: CityLook,
	pick: InteriorView & {
		readonly offices?: boolean;
		readonly wrecked?: boolean;
		readonly harm?: number;
		/** Its panes seen from the street too: the city leaves its windows clear (#629). */
		readonly street?: boolean;
	}
): InteriorDebug {
	const interiors = createInteriors(layout);
	const inside = interiors.interiorFor(pick.building);
	const building = layout.buildings[pick.building]!;
	const lights = pick.harm ? harmedLights(layout, inside, pick) : undefined;
	const meshes = createInteriorView(scene, inside, building, look, {
		offices: pick.offices ?? false,
		// `?wreck=on` (capture only, #531): the building's offices as a badly hurt one's.
		...(pick.wrecked ? { wrecked: () => true } : {}),
		...(lights ? { lights } : {}),
		street: pick.street ?? false
	});
	// The chase seat clips at 2.5 m (core/sdf1 CAMERA_NEAR), wider than a stair
	// core: in here the eye needs to see a wall at arm's length.
	const camera = scene.activeCamera;
	const near = camera?.minZ ?? 0;
	if (camera) camera.minZ = 0.15;
	let floor = Math.min(pick.floor, inside.floors.length - 1);
	const goto = (k: number, aim: InteriorAim): FreeEye => {
		floor = Math.max(0, Math.min(inside.floors.length - 1, k));
		const v = interiorViewpoint(inside, floor, aim, layout, pick.door);
		return freeEyeLooking(v.eye, v.target);
	};
	let eye = goto(floor, pick.aim);
	console.info(
		`Interior of building ${pick.building}: ${inside.floors.length} floors (${inside.floors.map((f) => f.plan).join(', ')}), ${inside.doors.length} street doors, ${Math.round(meshes.stats.triangles / 1000)}k triangles`
	);

	const held = new Set<string>();
	let dragX = 0,
		dragY = 0;
	const down = (e: KeyboardEvent) => {
		held.add(e.code);
		if (e.repeat) return;
		if (e.code === 'BracketRight') eye = goto(floor + 1, 'core');
		if (e.code === 'BracketLeft') eye = goto(floor - 1, floor - 1 <= 0 ? 'door' : 'core');
		if (e.code === 'KeyT') eye = goto(floor, 'stair');
		if (e.code === 'KeyG') eye = goto(0, 'door');
	};
	const up = (e: KeyboardEvent) => held.delete(e.code);
	const move = (e: PointerEvent) => {
		if (!e.buttons) return;
		dragX += e.movementX;
		dragY += e.movementY;
	};
	const blur = () => held.clear();
	// No window in node (the tests): the eye stays where it starts.
	const win = typeof window === 'undefined' ? null : window;
	// eslint-disable-next-line robotech/input-through-presses -- a debug viewer flying its own camera, not the game
	win?.addEventListener('keydown', down, true);
	// eslint-disable-next-line robotech/input-through-presses -- a debug viewer flying its own camera, not the game
	win?.addEventListener('keyup', up, true);
	win?.addEventListener('pointermove', move);
	win?.addEventListener('blur', blur);
	(globalThis as DebugHandle).__robotechInterior = {
		building: pick.building,
		floors: inside.floors.length,
		goto: (k, aim) => {
			eye = goto(k, aim);
		},
		look: (from, to) => {
			eye = freeEyeLooking(from, to);
		},
		triangles: () => {
			const f = meshes.furnitureStats();
			return { skeleton: meshes.stats.triangles, furniture: f.triangles, drawCalls: f.drawCalls };
		},
		furnished: meshes.furnished
	};

	const axis = (plus: string[], minus: string[]) =>
		(plus.some((k) => held.has(k)) ? 1 : 0) - (minus.some((k) => held.has(k)) ? 1 : 0);
	return {
		building: pick.building,
		interiors,
		meshes,
		view(dtMs) {
			const s = dtMs / 1000;
			eye = stepFreeEye(
				eye,
				{
					forward: axis(['KeyW'], ['KeyS']),
					right: axis(['KeyD'], ['KeyA']),
					up: axis(['KeyE', 'Space'], ['KeyQ', 'KeyC']),
					turn: axis(['ArrowRight'], ['ArrowLeft']) * TURN * s + dragX * 0.004,
					tilt: axis(['ArrowUp'], ['ArrowDown']) * TURN * s - dragY * 0.004,
					fast: held.has('ShiftLeft') || held.has('ShiftRight')
				},
				dtMs
			);
			dragX = 0;
			dragY = 0;
			return freeView(eye);
		},
		dispose() {
			win?.removeEventListener('keydown', down, true);
			win?.removeEventListener('keyup', up, true);
			win?.removeEventListener('pointermove', move);
			win?.removeEventListener('blur', blur);
			delete (globalThis as DebugHandle).__robotechInterior;
			meshes.dispose();
			if (camera) camera.minZ = near;
		}
	};
}

/**
 * `?harm=<0-1>` (capture only, #626): the building's ceiling lights as that
 * share of its toughness gone leaves them, hit once at the far end of the
 * floor in view. 0.55 or more is wounded: every light out.
 */
function harmedLights(
	layout: CityLayout,
	inside: Interior,
	pick: InteriorView & { readonly harm?: number }
): InteriorLights {
	const share = Math.min(1, Math.max(0, pick.harm ?? 0));
	const max = 100;
	const v = interiorViewpoint(inside, Math.min(pick.floor, inside.floors.length - 1), pick.aim);
	const source: LightSource = {
		run: 0,
		health: () => ({
			hp: max * (1 - share),
			max,
			stage: share >= 1 - RUIN.wounded ? 'wounded' : 'standing'
		}),
		hits: () => [v.target]
	};
	const lights = new CeilingLights(layout.seed, source);
	const id = pick.building;
	return {
		update: () => lights.update(id, inside),
		state: (k, j) => lights.state(id, k, j),
		phase: (k, j) => lights.phase(id, k, j)
	};
}

/** What the URL asks for, if it names a building that exists: the entry point biome.ts loads on demand. */
export function startInteriorFromSearch(
	scene: Scene,
	search: string,
	layout: CityLayout,
	look: CityLook,
	street = false
): InteriorDebug | null {
	const pick = pickInteriorView(search, layout);
	return pick
		? startInteriorDebug(scene, layout, look, {
				...pick,
				street,
				offices: pickOffices(search),
				wrecked: new URLSearchParams(search).get('wreck')?.trim().toLowerCase() === 'on',
				harm: Number(new URLSearchParams(search).get('harm') ?? 0) || 0
			})
		: null;
}
