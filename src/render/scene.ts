import { Camera } from '@babylonjs/core/Cameras/camera';
import { Engine } from '@babylonjs/core/Engines/engine';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Color4, Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { ImportMeshAsync, LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import './gltf';
import {
	GAME_MODELS,
	GAME_VARIANT,
	heroVariant,
	NEW_VERITECH_MODEL,
	variantRoot
} from './gameAssets';
import { craftNozzles, pickNewVeritech } from './newVeritech';
import { createPartSwap, warmHidden } from './partSwap';
import { setCraftMeshes } from './casters';
import { createCraftHold } from './craftHold';
import { createCraftSnapshot, narrowIndices, type CraftSnapshot } from './craftSnapshot';
import { createCraftFade } from './bodyFade';
import { offerEnabledMeshes } from './enabledMeshes';
import { keepNoPoints } from './meshPoints';
import { accentCraft } from './craftAccent';
import { celCraft, pickCraftCel, setCraftCel } from './craftCel';
import { tagWorld } from './groups';
import { createLoadProgress, expectedBytes } from './loadProgress';
// About 5 KB, bundled: the load bar needs each model's weight before its first byte.
import manifest from '../../public/assets/manifest.json';
import { createMissionView, type MissionView } from './mission';
import { pickPodWalk } from '../core/foes/podGait';
import { pickPods } from '../core/foes/pods';
import { shotGrab } from '../core/body/placeFoes';
import { loadBattle, type LoadingBattle } from './battle';
import { pickHulls } from './battle/fleet';
import { createMotes, NO_MOTES, prefersReducedMotion, type Motes } from './motes';
import { pickBreach } from '../core/breach/look';
import { pickAutopilot } from '../core/mission/autopilot';
import { MUZZLE_REACH } from '../core/gun/casings';
import { pickMotes } from '../core/motes/field';
import { pickBattle } from './battle/plan';
import { pickExplosions } from './battle/explosion';
import { pickLasers } from './battle/lasers';
import { isLowPower } from './devices/phone';
import { createStars } from './sky';
import { createEarth } from './earth';
import { pickEarthRes } from './earth/files';
import { pickEarth } from './earth/looks';
import { announceSettled, BREACH_SETTLED } from './settle';
import { loadSignFonts } from './city/signText';
import { SPACE } from './sky/backdrop';
import { createLighting } from './lighting';
import { pickCanopy, tuneCanopy } from './canopy';
import { createCockpitView, type CockpitView } from './cockpit';
import { pickLighting, pickShadows } from './lighting/looks';
import { createExhaust, type CraftBurner } from './exhaust';
import { foeBurnAlways } from '../core/exhaust/foeThrust';
import { footJetsOn } from '../core/exhaust/footJets';
import { pickRauRig } from '../core/foes/rauRig';
import { createFootBurners } from './exhaust/feet';
import { createUpperBurner } from './exhaust/upper';
import { createShimmer } from './exhaust/shimmer';
import { createBloom } from './bloom';
import { pickBloom } from './bloom/looks';
import { pickCityAir } from './city/cityAir';
import { pickFilmPass } from '../core/city/pick';
import { createFilmPass } from './city/filmPass';
import { createHallucinationPass } from './city/hallucinationPass';
import { pickCityLights } from './city/cityLights';
import { cityLookOf, setCityAir } from './city/haze';
import { movingLight, TOWN_LIGHT, TOWN_LIGHTS } from './city/townLight';
import { createDaySky } from './sky/daySky';
import { createSunDown, type SunDownView } from './sky/sunDownView';
import { pickSunDown } from '../core/earth/sunDown';
import { pickBurner } from '../core/exhaust/plume';
import type { Jet } from '../core/exhaust/scorch';
import { shimmerAllowed } from '../core/exhaust/shimmer';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import type { ChaseView } from '../core/camera/chase';
import type { Biome } from '../core/city/pick';
import { CRAFTS, PLAYER_CRAFT } from '../core/craft';
import type { FlightState } from '../core/flight/model';
import type { Vec3 } from '../core/math';
import { createReticleView, markCraft, type ReticleView } from './reticle';
import { hasStencil } from './stencil';
import { createGearView, type DrawnGear, type GearView } from './gear';
import { pickTakeAim, type AimPose } from './takeAim';
import { pickHeadLook, type HeadLook, type HeadTurn } from './headLook';
import {
	keepHeadLive,
	barrelOf,
	letBodyTurn,
	keepNoseLegLive,
	keepNozzlesLive,
	letWingsSweep
} from './craftPose';
import { pickCatapultCrouch } from './catapultCrouch';
import {
	createFeetView,
	FEET_LEVEL,
	partNozzles,
	pickFeetSteer,
	type FeetSteer,
	type FeetView
} from './feetSteer';
import { pickWingSweep } from './wingSweep';
import type { ArmReach, createTransformView, TransformView } from './transform';
import { leanOver, type CarriedGait } from './weight';
import type { Gait } from '../core/guardian/guardian';
import {
	CAMERA_FOV,
	CAMERA_NEAR,
	NEW_SDF1_ID,
	pickSdf1Tone,
	SDF1_POSITION,
	SDF1_SCALE,
	tonesSdf1Material
} from '../core/sdf1';
import { NEW_SDF1_LAYOUT } from '../core/mission/breach';
import { loadSealedModel, SEALED_BYTES } from './sealedModel';
import { CarrierDeckPaint } from './carrierDeck';
import { pickDeckDetail, takesDeckDetail } from '../core/deckDetail';
import { hullDetail } from '../core/hullPlating';
import { applyDeckDetail } from './deckDetail';
import { createDeckStrobes } from './deckStrobes';
import { createSpaceDressView } from './spaceDressView';
import type { IntroPhase } from '../core/intro/launch';
import { setSunCasting } from './shadowPolicy';

/** The camera's field of view, radians: vertical on a landscape screen. */
const FOV = CAMERA_FOV;

export interface GameScene {
	readonly scene: Scene;
	readonly mission: MissionView;
	/** The Earth town's sun, going down with the waves (#4264); null with the switch off, and anywhere else. */
	readonly sunDown: SunDownView | null;
	/** A world point on the last rendered frame, in normalised device coordinates (y up) (#270). */
	project(point: Vec3): { x: number; y: number; behind: boolean };
	/** How the Fighter's feet are steered from the next `render` on (#2979, render/feetSteer); nothing with `?feetsteer=off`. */
	steerFeet(steer: FeetSteer): void;
	/** Speed motes (#154): main.ts hands them the game's dt and its resets. */
	readonly motes: Pick<Motes, 'frame' | 'stretch'>;
	/**
	 * `thrust` is the fighter's engine demand, 0-1 (core/exhaust thrustTarget).
	 * `gear` poses the landing gear (#229); null leaves it as modelled (`?gear=off`).
	 * `form` is the transform (#218): 0 Fighter .. 1 Guardian, and the walk;
	 * `stand`, 0 Guardian .. 1 Battloid (#219), absent without Battloid.
	 * `engines` false (core/run engineLit, #730) shuts the main engines down:
	 * no flame and no pilot glow, as on the spare waiting for its pilot.
	 */
	render(
		pose: FlightState,
		chase: ChaseView,
		thrust: number,
		gear?: DrawnGear | null,
		form?: {
			readonly progress: number;
			readonly stand?: number;
			/** The walk, and how the body carries it (#4078, render/weight). */
			readonly gait: CarriedGait;
			/** The model's turn toward the gun's aim (#397), radians about its up, plus right. */
			readonly turn?: number;
			/** 0..1 (#398): the legs coming down into the standing pose. */
			readonly park?: number;
			/** 0..1 (#689): Battloid down on one knee in cover. */
			readonly crouch?: number;
			/** Battloid's left hand reaching in (#701, render/transform ArmReach); absent or null: at its side. */
			readonly reach?: ArmReach | null;
			/** 0..1 (#2885, render/armRest): Battloid's arms at ease, the gun angled up. */
			readonly rest?: number;
			/** -1..1 (#3657, render/airStrafe): Battloid airborne sideways leg pose (+ right, - left). */
			readonly airStrafe?: number;
			/** What Battloid's head faces (#2603, render/headLook); absent: it stays as the clip has it. */
			readonly look?: HeadLook | null;
			/** Battloid's both hands on the gun (#4077, render/takeAim); absent or null: the gun arm level, as the clip has it. */
			readonly aim?: AimPose | null;
			/** Radians the wings are swept back (#2978, render/wingSweep); absent: spread. */
			readonly sweep?: number;
			/** 0..1 (#398): the canopy's swing. */
			readonly canopy?: number;
			/** The pilot is out on foot: the seat is empty. */
			readonly out?: boolean;
			/** They are in it, but still drawn climbing in (#4084): the seat is empty until they are. */
			readonly climbing?: boolean;
			/** The foot thrusters' target, 0..1 (#398, core/guardian footThrust). */
			readonly plume?: number;
			/** The two upper nozzles' target, 0..1 (#2245, core/guardian upperThrust): forward thrust in the air. */
			readonly upper?: number;
		} | null,
		engines?: boolean,
		/** The eye follows the craft (#1090): it fades as the camera comes in on it. False on foot or in a cutscene. */
		follows?: boolean,
		/** First-person cockpit/head view (#3396): hides the craft at once while keeping shadows and bone poses. */
		hideCraft?: boolean
	): void;
	/** 1 .. 0: how much of the craft drew last frame (#1090), for a headless check. */
	readonly craftShown: number;
	/** Compiles the craft's close-camera fade ahead (render/bodyFade `arm`). */
	armCraftFade(): Promise<void>;
	/** Updates the Flowers of Life pink hallucination post-process (#3713). */
	hallucination(intensity: number, clockMs: number, reducedMotion: boolean): void;
	/** Shows or hides what only space has: the SDF-1's hull and its breach (#215).
	 * Inside the city they are all around the fighter, never in view; a replay
	 * brings them back as they were.
	 */
	showSpace(on: boolean): void;
	/** Updates the Prometheus runway guide strobes (#2142, standard since #2250). */
	deckStrobes(phase: IntroPhase | null, phaseMs: number): void;
	/** The breach blown open or shut (#1023): the space dressing's torn hull shows with the hole. */
	spaceDressBreach(open: boolean): void;
	/** The wreckage out of the breach (#2456), by the sim's milliseconds since the hull blew; null before. */
	spaceWreckage(sinceMs: number | null): void;
	/** Tips the backdrop battle up about +z (#1013, core/city/skyBattle): the city raises it over its roofs. */
	tiltBattle(radians: number): void;
	/** Draws the player's machine, with its plumes and shadow, or none of it: a run without one (#2889). */
	showCraft(on: boolean): void;
	/**
	 * Replaces the Veritech's yellow painted accents with `colour` (`#rrggbb`) in
	 * multiplayer (#3649), or restores its original yellow when null (single player).
	 * Persists across `loadCraft` swaps and applies to both live and snapshot draws.
	 */
	setCraftColour(colour: string | null): void;
	/**
	 * Fetches another variant of the player's craft, out of the scene: Guardian's
	 * (#302), for a run that arrives in the city after booting in space. The
	 * returned swap puts it in place of the craft flying now, with `transform`
	 * built from its clips; main.ts calls it under the arrival's black.
	 */
	loadCraft(variant: string, transform: typeof createTransformView): Promise<() => void>;
	/**
	 * Where the gun pod's barrels end (#220), as last drawn: the source rig's
	 * gun bone, carried forward along the barrels. Null on a craft without the
	 * pod's bone (the slice). The same object every call: copy what you keep.
	 * With `craftAt`, carried on to where the craft is now: a frame behind, a
	 * moving craft's flash trailed its gun (#4386).
	 */
	muzzle(craftAt?: Vec3): Vec3 | null;
	/**
	 * Which way the gun pod's barrels point (#2310), a unit vector, as last
	 * drawn; null without the pod's bone. The same object every call.
	 */
	barrel(): Vec3 | null;
	/** How big that gun is drawn (#4479): what its muzzle and its ejection port are measured by. */
	gunSize(): number;
	/**
	 * The gun reticle in the world (#983, render/reticle): hidden by the
	 * player's craft where it is nearer, by nothing else. Null without a
	 * stencil buffer: main.ts then keeps the HUD's 2D mark.
	 */
	readonly reticle: ReticleView | null;
	/** Battloid's head's turn (#2603), radians, plus right and up: for a headless check. */
	head(): HeadTurn | null;
	/** Where Battloid's left fist is while it reaches in (#701), else null: for a headless check. */
	fist(): Vec3 | null;
	/**
	 * The hot jets of the player's craft as last drawn, world space, for the
	 * scorch marks (#414): the fighter's burners while lit, Guardian's feet.
	 * `burst` is the transform's (core/exhaust/scorch transformBurst).
	 */
	jets(into: Jet[], burst: number): void;
	/**
	 * Lets meshes cast in the sun's cascades and take their shadows
	 * (lighting.shade): the multiplayer tracer's copies (#1645).
	 */
	shade(meshes: readonly AbstractMesh[]): void;
	/**
	 * Merges a remote craft's parts under `root` into one sun shadow stand-in
	 * while its pose holds (#2171), and unshades its parts when disposed.
	 */
	standIn(meshes: readonly AbstractMesh[], root: TransformNode): () => void;
}

/** What picks the looks. Both default from the page; tests pass their own. */
export interface SceneOptions {
	/** The URL query: `?light=`, `?shadows=`, `?battle=`, `?burner=`, `?shimmer=`, `?motes=`, `?earth=`, `?earthres=`, `?hulls=`, `?canopy=`, `?bloom=`, `?breach=`, `?autopilot=`, `?craftcel=`, `?wingsweep=`, `?feetsteer=`, `?crouch=`. */
	readonly search?: string;
	/** A low-power device (devices/phone.ts isLowPower) gets the cheaper shadows and no heat shimmer or bloom. */
	readonly lowPower?: boolean;
	/**
	 * `'city'` (#216, `?biome=city`): the fighter flies inside Macross City, so the
	 * SDF-1's hull and its breach are not drawn. main.ts adds the city itself.
	 */
	readonly biome?: Biome;
	/**
	 * Whether the player's craft changes form here (#218, #219): which of its
	 * files that means is gameAssets' `heroVariant`.
	 */
	readonly craftTransforms?: boolean;
	/**
	 * Builds the transform's view from the hero's clips (render/transform,
	 * #218): passed in by main.ts, which loads that module only with Guardian on.
	 */
	readonly transform?: typeof createTransformView | null;
}

/** No battle in the sky (#2889): nothing to load or tip. */
const NO_BATTLE: LoadingBattle = { hulls: Promise.resolve(false), tilt: () => {} };

/** The walk standing still: no swing, no bob. */
const AT_REST: Gait = { right: 0, left: 0, bob: 0 };

class ChaseCamera extends Camera {
	readonly aim = Vector3.Zero();
	private readonly view = Matrix.Identity();

	override _getViewMatrix(): Matrix {
		Matrix.LookAtLHToRef(this.position, this.aim, this.upVector, this.view);
		return this.view;
	}
}

/**
 * Hears the progress of every file the scene loads, one request at a time, and
 * returns the way to stop. The glTF loader opens its JSON, bin and textures
 * through `scene._loadFile`; the progress it reports itself is one sum that
 * misreads the total (#71). Pinned by `scene.test.ts`.
 */
function countRequests(
	scene: Scene,
	onEvent: (url: string, event: ProgressEvent) => void
): () => void {
	const load = scene._loadFile;
	scene._loadFile = function (fileOrUrl, onSuccess, onProgress, ...rest) {
		const url = typeof fileOrUrl === 'string' ? fileOrUrl : fileOrUrl.name;
		return load.call(
			this,
			fileOrUrl,
			onSuccess,
			(event) => {
				onEvent(url, event);
				onProgress?.(event);
			},
			...rest
		);
	};
	return () => {
		scene._loadFile = load;
	};
}

/**
 * Whether the mission's foe models may load. The city has no mission
 * (core/city/pick.ts): its foes show there only leading the arrival in (#226,
 * `?at=arrival` on a city start), held by the song at `?at=song` (#786), and
 * as the grunt `?shotgrab=` stands before the craft on any pose (#2395).
 */
export function intruderLoads(biome: string, search: string): boolean {
	// Nothing hunts the Earth town yet (#2889).
	if (biome === 'earth') return false;
	if (biome !== 'city') return true;
	return (
		['arrival', 'chase', 'song'].includes(new URLSearchParams(search).get('at') ?? '') ||
		shotGrab(search) !== null
	);
}

/** `onProgress` reports the model download, 0..1, never backward (see loadProgress). */
export async function createScene(
	engine: Engine,
	onProgress?: (fraction: number) => void,
	{
		search = (globalThis as { location?: { search?: string } }).location?.search ?? '',
		lowPower = isLowPower(),
		biome = 'space',
		craftTransforms = false,
		transform: makeTransform = null
	}: SceneOptions = {}
): Promise<GameScene> {
	const scene = new Scene(engine);
	offerEnabledMeshes(scene);
	keepNoPoints();
	scene.clearColor = new Color4(SPACE[0], SPACE[1], SPACE[2], 1);
	const camera = new ChaseCamera('chase', Vector3.Zero(), scene);
	camera.minZ = CAMERA_NEAR;
	camera.maxZ = 30000;
	camera.fov = FOV;
	// Lights, shadows, environment and exposure: `?light=` (#77), `?shadows=`.
	const lighting = createLighting(scene, pickLighting(search), {
		lowPower,
		shadows: pickShadows(search)
	});
	// What a view registers with castShadow casts in the sun's cascades where no
	// city rig runs (#1650; the rig takes them back, city/shadowRig.ts).
	setSunCasting(
		scene,
		(meshes) => lighting.shade(meshes),
		(meshes) => lighting.unshade(meshes)
	);
	// The city's air (#2441; `?cityair=off` for none): its haze, before anything takes it; its film below.
	const cityAir = pickCityAir(search, lowPower);
	// Nobody lives in the Earth town (#2889): no window, lamp or shop is lit.
	// It has a sun and an air of its own (#2890).
	// The sun goes down (#4264, standard since #4344; `?sundown=off` for the fixed afternoon): a light of its own, that a run changes.
	const sinking = biome === 'earth' && pickSunDown(search) ? movingLight() : null;
	if (biome === 'earth') setCityAir(scene, cityAir, null, sinking ?? TOWN_LIGHT);
	else setCityAir(scene, cityAir, pickCityLights(search, lowPower));
	// Every Veritech in cel bands (#2839), other players' too; `?craftcel=off` for the smooth paint.
	setCraftCel(scene, pickCraftCel(search));
	const fighter = new TransformNode('Flight pivot', scene);
	fighter.rotationQuaternion = Quaternion.Identity();
	// The craft dissolves when the camera is pulled in on it (#1090).
	const craftFade = createCraftFade(fighter);
	// Afterburners (#78; `?burner=off` for none), the shimmer off on low-power devices.
	const exhaust = createExhaust(scene, pickBurner(search));
	const autopilot = pickAutopilot(search) !== null;
	const beforeMission = new Set(scene.meshes);
	// The breach (#195; `?breach=off` for the old dark plane) comes with the mission.
	const mission = createMissionView(scene, {
		exhaust,
		onMeshes: (meshes) => lighting.shade(meshes),
		// Inside the city the breach is out of sight: the cheap plane, not the torn hole.
		breach: biome !== 'space' ? 'box' : pickBreach(search),
		lowPower,
		reducedMotion: prefersReducedMotion(),
		// The doors behind the craft come with the autopilot (#200, `?autopilot=on`).
		doors: autopilot,
		intruder: intruderLoads(biome, search),
		// City foes burn full in the air (#481); `?foeburn=off` (debug) only while they move.
		foeBurn: foeBurnAlways(search),
		// ...and their feet well off the ground (#785); `?footjets=off` (a kill switch) as before.
		footJets: footJetsOn(search),
		// The green Rau's body and limbs follow its thrust (#2045); `?raurig=off` (`view`) the rigid scan.
		rauRig: pickRauRig(search),
		// The battle pods (#448, standard since #619): which model each foe wears.
		pods: pickPods(search),
		// ...walking on their legs (#653); `?podwalk=off` (a kill switch) floats them on their bob.
		podWalk: pickPodWalk(search) !== null,
		// The breach on the SDF-1 (#589).
		portal: NEW_SDF1_LAYOUT.breach
	});
	// The breach's meshes, made just now: hidden with the hull inside the city.
	// Not the intruder's thrusters: it may lead the way into the city (#226).
	const breachMeshes = scene.meshes.filter(
		(mesh) => !beforeMission.has(mesh) && !mesh.isDescendantOf(mission.intruder)
	);
	// Prometheus runway guide strobes (#2142, standard since #2250): space-only, hidden in city.
	const deckStrobesView =
		biome === 'space' ? createDeckStrobes(scene, prefersReducedMotion()) : null;
	// The breach's torn hull and wreckage (#1023, #2456), and the Prometheus's deck hardware (#2457): space-only.
	const spaceDress = biome === 'space' ? createSpaceDressView(scene, { lowPower }) : null;
	// The city is inside the ship: its hull is all around, never in view, so the
	// city never downloads it (#244).
	// The SDF-1 (#282, the standard since #595) is sealed (core/sealed.ts): fetched,
	// opened in memory and loaded from bytes. The old one was retired in #717.
	const newSdf1 = biome === 'space';
	// The New Veritech in its place (#4282), but for `?newveritech=off` (#4342).
	const newVeritech = pickNewVeritech(search);
	const todays = CRAFTS[PLAYER_CRAFT].model;
	const craftModel = newVeritech ? NEW_VERITECH_MODEL : todays;
	const models = GAME_MODELS.map((id) => (id === todays ? craftModel : id));
	const craftVariant = heroVariant(craftModel, craftTransforms, lowPower);
	const variantOf = (id: string) => (id === craftModel ? craftVariant : GAME_VARIANT);
	const roots = models.map((id) => variantRoot(id, variantOf(id)));
	// The new SDF-1's blob is one more file for the load bar, after the models (#589).
	const sealedSlot = models.length;
	const progress =
		onProgress &&
		createLoadProgress(
			[
				...models.map((id) => expectedBytes(manifest, id, variantOf(id))),
				...(newSdf1 ? [SEALED_BYTES[NEW_SDF1_ID]] : [])
			],
			onProgress
		);
	const uncount = progress
		? countRequests(scene, (url, event) => {
				const i = roots.findIndex((root) => url.includes(root));
				if (i >= 0) progress.update(i, url, event);
			})
		: () => {};
	// Settles as the craft's glTF is read, just before it asks for its bin and
	// textures. The battle's hulls wait for it (#3101): asked for together, which
	// went first was down to milliseconds, and the hulls first put flight nearly
	// two seconds later on the first-play budget.
	let craftAsked = () => {};
	const craftAsking = new Promise<void>((resolve) => (craftAsked = resolve));
	const loading = Promise.all(
		roots.map(async (root, i) => {
			const result = await ImportMeshAsync(root + 'scene.gltf', scene, {
				pluginOptions: { gltf: models[i] === craftModel ? { onParsed: () => craftAsked() } : {} }
			});
			progress?.done(i);
			return result;
		})
	).finally(() => {
		uncount();
		craftAsked();
	});
	// Fetched beside them, before the sky's bake.
	const sealedCarrier = newSdf1
		? loadSealedModel(scene, NEW_SDF1_ID).then((container) => {
				progress?.done(sealedSlot);
				return container;
			})
		: null;
	// Bake the sky while the models download: it is synchronous main-thread work.
	// Over Earth (#2889) there is no space: no stars, battle or planet, but a
	// sky with a low sun (#2890), cleared to the haze it meets the ground in.
	const outside = biome === 'earth';
	if (outside) {
		const { key, haze } = cityLookOf(scene);
		scene.clearColor = new Color4(...haze, 1);
		createDaySky(scene, key, haze, sinking ? TOWN_LIGHTS[0].sky : undefined);
	} else createStars(scene);
	// The battle's silhouettes now; its 3D hulls (#155; `?hulls=flat` for none)
	// swap in when the flagship arrives. The first frame never waits for them.
	const battle = outside
		? NO_BATTLE
		: loadBattle(scene, pickBattle(search), {
				hulls: pickHulls(search),
				lowPower,
				// Explosion debris (#197) and laser volleys (#2236; `?explosions=off`, `?lasers=off`).
				explosions: pickExplosions(search),
				lasers: pickLasers(search),
				hullsAfter: craftAsking
			});
	// Earth behind the SDF-1 (#153; `?earth=off` for none). Its maps pop in when
	// they arrive: the game never waits on a decorative load (settle.ts).
	const earth = createEarth(scene, outside ? null : pickEarth(search), {
		lowPower,
		res: pickEarthRes(search)
	});
	// The city signs' faces (#995): loading from boot, so they are in before
	// the city letters its signs; a sign drawn first is drawn again (signText.ts).
	const signFonts = loadSignFonts();
	// Decorative loads the capture waits for, and play never does (settle.ts).
	void announceSettled([earth?.ready, battle.hulls, signFonts, spaceDress?.ready]);
	// The breach's city paints a few frames in, so it has its own flag (settle.ts).
	void announceSettled([mission.breachReady], undefined, BREACH_SETTLED);
	// Speed motes (#154; `?motes=a|b|off`).
	const moteLook = pickMotes(search);
	const motes = moteLook ? createMotes(scene, camera, moteLook, { lowPower }) : NO_MOTES;
	const [results, newCarrier] = await Promise.all([loading, sealedCarrier]);
	const loaded = (id: string) => results[models.indexOf(id)]!;
	const craft = CRAFTS[PLAYER_CRAFT];
	const hero = loaded(craftModel);
	const nozzles = craftNozzles(newVeritech);
	// Null in the city (#244), which never loads it.
	newCarrier?.addAllToScene();
	const carrier = newCarrier ? newCarrier.meshes : null;
	// The model hangs off a node that turns it into flight; the plumes off the pivot.
	const aircraftHeading = new TransformNode('Aircraft alignment', scene);
	aircraftHeading.parent = fighter;
	const { x, y, z, w } = craft.alignment;
	aircraftHeading.rotationQuaternion = new Quaternion(x, y, z, w);
	const burner = exhaust.look
		? exhaust.craft(PLAYER_CRAFT, fighter, nozzles, exhaust.look[PLAYER_CRAFT])
		: null;
	if (shimmerAllowed({ lowPower, burners: !!exhaust.look, search })) {
		createShimmer(scene, camera, exhaust.burners);
	}
	// Bloom on bright highlights (#196; `?bloom=a|b|off`), none on low power.
	// After the shimmer, so it glows the distorted frame.
	createBloom(scene, camera, pickBloom(search, lowPower));
	// Film contrast (#2441), over the bloomed frame, and only while the city is what is drawn.
	const cityFilm = cityAir.film && pickFilmPass(search) ? createFilmPass(scene, camera) : null;
	cityFilm?.show(biome !== 'space');
	// Flowers of Life hallucination overlay (#3713): attached only while active (0 cost otherwise).
	const flowerHallucination = createHallucinationPass(scene, camera, lowPower);
	const headLook = pickHeadLook(search);
	const takesAim = pickTakeAim(search);
	const wingSweep = pickWingSweep(search);
	const catapultCrouch = pickCatapultCrouch(search);
	const feetSteer = pickFeetSteer(search);
	let feet: FeetView | null = null;
	let steered = FEET_LEVEL;
	const canopyLook = pickCanopy(search, lowPower, biome !== 'space');
	let heroMeshes: readonly AbstractMesh[] = [];
	let craftColour: string | null = null;
	let dropCanopy = () => {};
	let gearView: GearView | null = null;
	let transform: TransformView | null = null;
	let cockpit: CockpitView | null = null;
	// Guardian's foot thrusters (#398): one plume per nozzle, hung on the leg's own pivot.
	let footBurners: CraftBurner[] = [];
	// Its upper nozzles (#2245): the FAST pack's boosters, hung on the torso's pivot.
	let upperBurner: CraftBurner | null = null;
	let posed = 0;
	let gunBone: TransformNode | null = null;
	const muzzleAt: Vec3 = { x: 0, y: 0, z: 0 };
	const barrel = new Vector3();
	const breech = new Vector3();
	// The gun reticle (#983): drawn behind the craft where the craft is nearer.
	const reticle = hasStencil(scene) ? createReticleView(scene, camera) : null;
	/** Hangs a loaded craft under the flight pivot and wires its canopy, gear and transform. */
	let snapshot: CraftSnapshot | null = null;
	/** The snapshot before it, retired: it holds the shaders the next one draws with (#2703). */
	let retired: CraftSnapshot | null = null;
	/**
	 * Its shadow cast through stand-ins and its draw by material while it holds a
	 * pose (#795, #2230). The legs are a bucket of their own only while out of
	 * Fighter form, where they can swing (#2311).
	 */
	const hold = createCraftHold([
		(splitLegs) => lighting.standIn(heroMeshes, aircraftHeading, splitLegs),
		(splitLegs) => {
			// One that never stood in compiled nothing the one before it does not hold.
			if (snapshot?.stood) {
				retired?.dispose();
				retired = snapshot;
				retired.retire();
			} else snapshot?.dispose();
			snapshot = createCraftSnapshot(
				scene,
				aircraftHeading,
				heroMeshes[0]! as unknown as TransformNode,
				heroMeshes,
				undefined,
				splitLegs
			);
		}
	]);
	/** What stands unseen in the paint of the New Veritech's hidden parts (#4325). */
	let warmed: ReturnType<typeof warmHidden> = [];
	function fit(
		parts: readonly AbstractMesh[],
		nodes: readonly TransformNode[],
		groups: readonly AnimationGroup[],
		make: typeof createTransformView | null
	) {
		// The feet steer (#2979): the space model's nozzles come apart first.
		const parted = feetSteer ? partNozzles(parts, nodes) : null;
		feet = parted && createFeetView(parted.pivots, burner, nozzles);
		const meshes = parted?.meshes ?? parts;
		heroMeshes = meshes;
		narrowIndices(meshes);
		// Its paint in the cel bands every Veritech wears (#2839), and the pilot's accents in multiplayer (#3649).
		if (craftColour) accentCraft(meshes, craftColour);
		celCraft(meshes);
		craftFade.fit(meshes);
		dropCanopy();
		// The canopy's refraction pass, cut down from a second full-size scene (#164; `?canopy=`).
		dropCanopy = tuneCanopy(scene, meshes, canopyLook, mission.masked, () => warmed);
		tagWorld(meshes);
		lighting.shade(meshes);
		// The craft's pixels carry its stencil bit, for the reticle's depth test (#983).
		markCraft(meshes);
		meshes[0]!.parent = aircraftHeading;
		setCraftMeshes(scene, meshes, aircraftHeading);
		// It turns on its own on a torso that takes aim too (#4077), looking or not.
		if (headLook || takesAim) keepHeadLive(meshes);
		if (wingSweep) letWingsSweep(meshes);
		if (catapultCrouch) keepNoseLegLive(meshes);
		if (feetSteer) keepNozzlesLive(meshes);
		// The landing gear's pivots (#229), turned each frame from the run's gear.
		gearView = createGearView(nodes, aircraftHeading);
		// The transformation (#218), scrubbed by the run; only the guardian variant has it.
		for (const group of groups) group.stop();
		transform = make ? make(groups) : null;
		// The New Veritech's own model is one for every form: with nothing to transform it, a Fighter.
		if (!transform) createPartSwap(nodes);
		const were = warmed;
		warmed = warmHidden(nodes);
		for (const mesh of were) mesh.dispose();
		// Its torso and arms turn as it takes aim (#4077): merged each on its own pivot.
		if (takesAim && transform?.turning) letBodyTurn(meshes, transform.turning);
		// Fighter form starts whole: legs split off only once it leaves Fighter (#2311).
		hold.now(false);
		// With the autopilot the fighter flies on into the hold: draw it after the city.
		if (autopilot) mission.drawOverBreach(meshes);
		cockpit = make ? createCockpitView(meshes) : null;
		for (const b of footBurners) {
			b.mesh.setEnabled(false);
			b.mesh.dispose();
		}
		footBurners = make && exhaust.look ? createFootBurners(exhaust, nodes) : [];
		upperBurner?.mesh.setEnabled(false);
		upperBurner?.mesh.dispose();
		upperBurner = make && exhaust.look ? createUpperBurner(exhaust, nodes) : null;
		// The glTF loader plays a model's first clip as it loads, so a variant
		// fetched on the way in (#302) arrives wherever that clip got to: Guardian,
		// with the run still a fighter (#332). Unknown, so the next frame poses it
		// from the run's form, whatever that is: the run is the one source.
		posed = Infinity;
		// The gun pod's bone (#220): only the transforming variants have it.
		gunBone = nodes.find((node) => /GUN_Bone/.test(node.name)) ?? null;
		aircraftHeading.position.y = 0;
	}
	fit(hero.meshes, hero.transformNodes, hero.animationGroups ?? [], makeTransform);
	if (carrier) {
		tagWorld(carrier);
		lighting.shade(carrier);
		const ship = carrier[0]!;
		// 5x its canon size (#96; src/core/sdf1.ts). Multiplied in, not set: the
		// glTF root already carries the loader's handedness flip in its scaling.
		ship.position.set(SDF1_POSITION.x, SDF1_POSITION.y, SDF1_POSITION.z);
		ship.scaling.scaleInPlace(SDF1_SCALE);
		// The model has no metallic/roughness maps: painted armour, no metal and
		// a mid roughness, as the old ship's maps measured (0.29 to 0.38).
		for (const mesh of carrier) {
			const material = mesh.material;
			if (material instanceof PBRMaterial && !material.metallicTexture) {
				material.metallic = 0;
				material.roughness = 0.35;
			}
		}
	}
	// The new SDF-1's camo paint reads near black in space (#636): lift its albedo
	// to a mid-grey, pattern and blue legs kept (`?sdf1tone=off` for the paint as baked).
	if (newCarrier) {
		for (const material of newCarrier.materials) {
			if (material instanceof PBRMaterial && takesDeckDetail(material.name))
				new CarrierDeckPaint(material);
		}
		const tone = pickSdf1Tone(search);
		if (tone !== 1) {
			for (const material of newCarrier.materials) {
				if (material instanceof PBRMaterial && tonesSdf1Material(material.name)) {
					material.albedoColor.scaleInPlace(tone);
				}
			}
		}
		// The deck the game starts on and the hull round it, plated at the fighter's
		// scale (#907, #636): armour plates (#915 A), `?deckdetail=off` for none.
		if (pickDeckDetail(search)) {
			applyDeckDetail(scene, newCarrier.materials, hullDetail(lowPower));
		}
	}
	// What showSpace(false) hid, and whether each was on, to put back as it was.
	let hidden: Map<AbstractMesh, boolean> | null = null;
	const projectWorld = new Vector3();
	const bodyTurn = new Quaternion();
	const projected = new Vector3();
	return {
		scene,
		mission,
		sunDown: sinking && createSunDown(scene, sinking),
		shade: (meshes) => lighting.shade(meshes),
		standIn(meshes, root) {
			const held = lighting.addStandIn(meshes, root);
			return () => {
				held.dispose();
				lighting.unshade(meshes);
			};
		},
		motes,
		steerFeet(steer) {
			steered = steer;
		},
		project(point) {
			projectWorld.set(point.x, point.y, point.z);
			Vector3.TransformCoordinatesToRef(projectWorld, scene.getViewMatrix(), projected);
			const behind = projected.z <= 0;
			Vector3.TransformCoordinatesToRef(projectWorld, scene.getTransformMatrix(), projected);
			return { x: projected.x, y: projected.y, behind };
		},
		setCraftColour(colour) {
			craftColour = colour;
			accentCraft(heroMeshes, colour);
		},
		async loadCraft(variant, make) {
			const root = variantRoot(craftModel, variant);
			// A container stays out of the scene until the swap: nothing pops in at the origin.
			const container = await LoadAssetContainerAsync(root + 'scene.gltf', scene);
			return () => {
				const old = heroMeshes[0];
				container.addAllToScene();
				fit(container.meshes, container.transformNodes, container.animationGroups, make);
				// The old craft's root takes its parts, materials and textures with it.
				old?.dispose(false, true);
			};
		},
		fist: () => transform?.fist() ?? null,
		head: () => transform?.head() ?? null,
		muzzle(craftAt) {
			if (!gunBone) return null;
			const world = gunBone.getWorldMatrix();
			barrelOf(gunBone, barrel);
			const p = world.getTranslationToRef(breech);
			const reach = MUZZLE_REACH * gunBone.scaling.x;
			muzzleAt.x = p.x + barrel.x * reach;
			muzzleAt.y = p.y + barrel.y * reach;
			muzzleAt.z = p.z + barrel.z * reach;
			if (craftAt) {
				muzzleAt.x += craftAt.x - fighter.position.x;
				muzzleAt.y += craftAt.y - fighter.position.y;
				muzzleAt.z += craftAt.z - fighter.position.z;
			}
			return muzzleAt;
		},
		barrel() {
			if (!gunBone) return null;
			return barrelOf(gunBone, barrel);
		},
		gunSize: () => gunBone?.scaling.x ?? 1,
		reticle,
		showCraft: (on) => fighter.setEnabled(on),
		tiltBattle: (radians) => battle.tilt(radians),
		jets(into, burst) {
			burner?.jets(into, burst);
			for (const b of footBurners) b.jets(into, burst);
		},
		showSpace(on) {
			cityFilm?.show(!on);
			if (on) flowerHallucination.frame(0, 0, false);
			// The breach's smoke and sparks are not meshes: they stop with it.
			mission.breachEffects(on);
			if (!on && !hidden) {
				hidden = new Map();
				const spaceMeshes = [
					...(carrier ?? []),
					...breachMeshes,
					...(deckStrobesView ? [deckStrobesView.mesh] : []),
					...(spaceDress ? [spaceDress.root] : [])
				];
				for (const mesh of spaceMeshes) {
					hidden.set(mesh, mesh.isEnabled(false));
					mesh.setEnabled(false);
				}
			} else if (on && hidden) {
				for (const [mesh, enabled] of hidden) mesh.setEnabled(enabled);
				hidden = null;
			}
		},
		hallucination(intensity, clockMs, reducedMotion) {
			flowerHallucination.frame(intensity, clockMs, reducedMotion);
		},
		deckStrobes(phase, phaseMs) {
			deckStrobesView?.update(phase, phaseMs);
		},
		spaceDressBreach(open) {
			spaceDress?.breachOpen(open);
		},
		spaceWreckage(sinceMs) {
			spaceDress?.wreckage(sinceMs);
		},
		armCraftFade: () => craftFade.arm(),
		get craftShown() {
			return craftFade.shown;
		},
		render(pose, chase, thrust, gear, form, engines = true, follows = true, hideCraft = false) {
			burner?.drive(thrust, engine.getDeltaTime());
			// The gear first: the clip then takes back the parts it holds (the main
			// gear doors ride on the legs), so its pose wins while it transforms.
			if (gear) gearView?.pose(gear);
			const progress = transform && form ? form.progress : 0;
			// Once more on the frame it is back to Fighter, to put every part home:
			// a replay out of the city (#302) passes no form, mid-transform or not.
			// The canopy and the seat (#398): open and empty while the pilot is out.
			cockpit?.pose(form?.canopy ?? 0, !form?.out && !form?.climbing);
			// The feet's plumes (#398): nothing until it stands on its thrusters.
			for (const b of footBurners) {
				b.drive(form?.plume ?? 0, engine.getDeltaTime());
				const lit = !hideCraft && (b.thrust > 0.001 || (form?.plume ?? 0) > 0);
				if (b.mesh.isEnabled() !== lit) b.mesh.setEnabled(lit);
			}
			// The upper nozzles (#2245): only while it thrusts forward in the air.
			if (upperBurner) {
				const want = form?.upper ?? 0;
				upperBurner.drive(want, engine.getDeltaTime());
				const lit = !hideCraft && (upperBurner.thrust > 0.001 || want > 0);
				if (upperBurner.mesh.isEnabled() !== lit) upperBurner.mesh.setEnabled(lit);
			}
			// Where it draws this frame, before the pose: a hand out to a point in the world is solved from here.
			fighter.position.copyFromFloats(pose.position.x, pose.position.y, pose.position.z);
			const q = pose.orientation;
			fighter.rotationQuaternion!.set(q.x, q.y, q.z, q.w);
			// Turned toward the gun's aim (#397): about its own up, the muzzle with it.
			const turn = form?.turn ?? 0;
			if (turn !== 0) {
				Quaternion.RotationAxisToRef(Vector3.Up(), turn, bodyTurn);
				fighter.rotationQuaternion!.multiplyInPlace(bodyTurn);
			}
			// Leaning in after the hand (#701): the model along the nose, the pivot where it was.
			// And over its soles as it moves (#4078), before the pose: an aim is solved in the frame it leans.
			leanOver(aircraftHeading, craft.alignment, form?.gait.lean);
			aircraftHeading.position.z += form?.reach?.lean ?? 0;
			// Legs are their own bucket only once it leaves Fighter; whole again on return (#2311).
			// The copies come over the frames after, not in the one it changes in (#2869).
			hold.step();
			hold.want(!!transform && progress > 0);
			const posing = !!transform && (progress > 0 || posed > 0);
			feet?.level();
			if (transform && posing) {
				const gait = form?.gait ?? AT_REST;
				transform.pose(
					progress,
					gait,
					form?.stand ?? 0,
					form?.park ?? 0,
					form?.crouch ?? 0,
					form?.reach ?? null,
					form?.rest ?? 0,
					form?.airStrafe ?? 0,
					form?.aim ?? null
				);
				aircraftHeading.position.y += gait.bob - transform.sink();
			}
			if (wingSweep) transform?.sweep(form?.sweep ?? 0);
			feet?.tilt(steered);
			posed = progress;
			// The main nozzles are the feet in Guardian: the burner catches as the legs fold.
			if (burner) {
				const lit = !hideCraft && progress < 0.12 && engines;
				if (burner.mesh.isEnabled() !== lit && exhaust.look) burner.mesh.setEnabled(lit);
			}
			// Its head toward the aim (#2603): once the body is where it draws this frame.
			if (transform && posing && form?.look) transform.look(form.look, form.stand ?? 0);
			camera.position.copyFromFloats(chase.eye.x, chase.eye.y, chase.eye.z);
			camera.aim.copyFromFloats(chase.target.x, chase.target.y, chase.target.z);
			camera.upVector.copyFromFloats(chase.up.x, chase.up.y, chase.up.z);
			// The arrival's hold closes the lens in (#343); every other view is at FOV.
			camera.fov = FOV / (chase.zoom ?? 1);
			camera.fovMode =
				engine.getRenderWidth() >= engine.getRenderHeight()
					? Camera.FOVMODE_VERTICAL_FIXED
					: Camera.FOVMODE_HORIZONTAL_FIXED;
			camera.getViewMatrix(true);
			// The camera pulled in on the craft (#1090): it dissolves, its shadow stays.
			craftFade.frame(
				follows ? chase.eye : null,
				camera.minZ,
				camera.fov,
				engine.getDeltaTime(),
				hideCraft
			);
			scene.render();
		}
	};
}
