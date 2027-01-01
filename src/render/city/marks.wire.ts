/**
 * The city's marks' page wiring (#1812, moved out of main.ts): scorch (#414),
 * wreck scorch (#788, #1044), bullet holes (#483) and hop cracks (#804, #1243,
 * #971 S4), each its own chunk fetched the first time the run is in the city.
 * Render only reads: the marks are laid from the run and the step's events as
 * they stand, and never change the run.
 */
import type { Scene } from '@babylonjs/core/scene';
import type { Run, RunRules, RunStep } from '../../core/run';
import type { Vec3 } from '../../core/math';
import { rotateVector } from '../../core/math';
import { riderShots } from '../../core/earth/shotMarks';
import type { Bled } from '../../core/earth/bleed';
import type { Shot } from '../../core/gun/gun';
import type { CityBiome } from './biome';
import type { RuinKit } from './ruinView';
import type { ScorchKit } from './scorchKit';
import type { WreckScorchKit } from './wreckScorchKit';
import type { BeamScorchKit } from './beamScorchKit';
import type { BeamLine } from '../../core/earth/enforcerBeam';
import type { HoleKit } from './holeKit';
import type { CrackKit } from './crackKit';
import { isLowPower } from '../devices/phone';
import { footprintOf } from '../../core/city/ruin';
import { attachmentsOf } from '../../core/city/attachments';
import { depotsOf } from '../../core/depot/depots';
import { mastRounds, pickShotMastMarks } from '../../core/depot/mast';
import { tuningAt } from '../../core/guardian/mode';
import { CAR_SCORCH_SIZE, dropWreckScorch } from '../../core/combat/wreckScorch';
import { dropHoles, pickBulletHoles, type HoleShot } from '../../core/gun/holes';
import {
	dropCracks,
	guardianLanding,
	hopLanding,
	pickHopCracks
} from '../../core/guardian/hopCracks';
import { entries, isGone } from '../../core/world/world';
import { SOLID } from '../../core/world/layers';
import { pickScorch, transformBurst, type Jet } from '../../core/exhaust/scorch';

export interface CityMarksWireDeps {
	readonly scene: Scene;
	readonly search: string;
	/** The city the run is in or arriving at: the arrival's, else the page's own. */
	readonly city: () => CityBiome | null;
	readonly run: () => Run;
	readonly rules: () => RunRules;
	/** Whether the run plays by the space run's rules (no marks there). */
	readonly inSpace: () => boolean;
	/** The jets just drawn (render/scene `jets`). */
	readonly jets: (into: Jet[], burst: number) => void;
	readonly ruins: () => RuinKit | null;
	/** Where the player's rounds leave from: the muzzle, else the ear. */
	readonly muzzle: (now: Run) => Vec3 | null;
}

export function wireCityMarks(deps: CityMarksWireDeps) {
	/**
	 * Scorch marks (#414): what the afterburners and the transform's burst reach
	 * in the city. Fetched the first time the run is in the city; on unless
	 * `?scorch=off` (debug). Its clock is seconds of play.
	 */
	let scorch: ScorchKit | null = null;
	let scorchAsked: Promise<void> | null = null;
	let scorchClock = 0;
	const scorchOn = pickScorch(deps.search);
	const askScorch = (kit: CityBiome) =>
		(scorchAsked ??= import('./scorchKit')
			.then(({ createScorchKit }) => {
				// kit.proxies is the world's SOLID view, in order (#2388): a car whose prop is gone casts no scorch.
				const solids = entries(kit.world, SOLID);
				scorch = createScorchKit(deps.scene, kit.proxies, { lowPower: isLowPower() }, (i) =>
					isGone(kit.world, solids[i]!)
				);
			})
			.catch((error: unknown) => console.error('Scorch marks could not load', error)));
	function scorchFrame(inCity: boolean, dtMs: number) {
		const run = deps.run();
		const kit = deps.city();
		if (!scorchOn || !kit) return;
		if (inCity) void askScorch(kit);
		if (!scorch) return;
		scorchClock += dtMs / 1000;
		const jets: Jet[] = [];
		if (inCity && dtMs > 0)
			deps.jets(jets, run.mode ? transformBurst(run.mode.form, run.mode.progress) : 0);
		scorch.frame(jets, scorchClock);
		// A headless check's hand on the marks (tools): dev and test builds only.
		if (import.meta.env.MODE !== 'production')
			(globalThis as { __robotechScorch?: ScorchKit }).__robotechScorch = scorch;
	}
	/**
	 * Wreck scorch (#788): where a foe is brought down in the city, a big burnt
	 * smudge under it, kept for the run. Fetched the first time the run is in the
	 * city, with the jets' scorch; off with it under `?scorch=off` (debug). On
	 * the scorch's clock. `wrecksDown` is where this frame's kills were.
	 */
	let wreckScorch: WreckScorchKit | null = null;
	let wreckScorchAsked: Promise<void> | null = null;
	const askWreckScorch = (kit: CityBiome) =>
		(wreckScorchAsked ??= import('./wreckScorchKit')
			.then(({ createWreckScorchKit }) => {
				wreckScorch = createWreckScorchKit(deps.scene, kit.layout, { lowPower: isLowPower() });
			})
			.catch((error: unknown) => console.error('Wreck scorch could not load', error)));
	const wrecksDown: Vec3[] = [];
	/** River City's cars blown to rubble since the last frame (#1044): each leaves a car-sized scorch. */
	const carsDown: Vec3[] = [];
	function wreckScorchFrame(inCity: boolean) {
		const kit = deps.city();
		if (!scorchOn || !kit) {
			wrecksDown.length = 0;
			carsDown.length = 0;
			return;
		}
		if (inCity) void askWreckScorch(kit);
		if (wreckScorch && wrecksDown.length && !deps.inSpace()) {
			// None on a building coming down or down (#581): its roof is not there to mark.
			const down = deps.ruins()?.ruins.fallenIds() ?? [];
			wreckScorch.lay(
				down.length
					? wrecksDown.filter(
							(at) =>
								!down.some((id) => {
									const b = kit.layout.buildings[id]!;
									const f = footprintOf(b);
									return at.x >= f.x0 && at.x <= f.x1 && at.z >= f.z0 && at.z <= f.z1;
								})
						)
					: wrecksDown,
				scorchClock
			);
		}
		wrecksDown.length = 0;
		// A blown car's scorch (#1044, answer 7: scorch and rubble), smaller than a foe's.
		if (wreckScorch && carsDown.length && !deps.inSpace())
			wreckScorch.lay(carsDown, scorchClock, CAR_SCORCH_SIZE);
		carsDown.length = 0;
		if (!wreckScorch) return;
		wreckScorch.frame(scorchClock);
		// A headless check's hand on the marks (tools): dev and test builds only.
		if (import.meta.env.MODE !== 'production')
			(globalThis as { __robotechWreckScorch?: WreckScorchKit }).__robotechWreckScorch =
				wreckScorch;
	}
	/**
	 * What an Enforcer's beam burns into the ground (#4290): on Earth alone, for the
	 * run, on the scorch's clock and off with it under `?scorch=off`. `beam` is this
	 * step's, as core has it.
	 */
	let beamScorch: BeamScorchKit | null = null;
	let beamScorchAsked: Promise<void> | null = null;
	const askBeamScorch = (kit: CityBiome) =>
		(beamScorchAsked ??= import('./beamScorchKit')
			.then(({ createBeamScorchKit }) => {
				beamScorch = createBeamScorchKit(deps.scene, kit.layout, { lowPower: isLowPower() });
			})
			.catch((error: unknown) => console.error('Beam scorch could not load', error)));
	function beamBurns(beam: BeamLine) {
		if (!deps.inSpace()) beamScorch?.burn(beam, scorchClock);
	}
	function beamScorchFrame(inCity: boolean) {
		const kit = deps.city();
		if (!scorchOn || !kit?.layout.land) return;
		if (inCity) void askBeamScorch(kit);
		beamScorch?.frame(scorchClock);
	}
	/**
	 * Bullet holes (#483): where the gun pod's rounds, the city intruder's
	 * pulses and the rider's shots on Earth (#4099) strike the city, a hole (or a
	 * scuff in grass). Fetched the first time the run is in the city; on unless `?bulletholes=off` (debug). Its clock is
	 * seconds of play.
	 */
	let holes: HoleKit | null = null;
	let holesAsked: Promise<void> | null = null;
	let holesClock = 0;
	const holesOn = pickBulletHoles(deps.search);
	const askHoles = (kit: CityBiome) =>
		(holesAsked ??= import('./holeKit')
			.then(({ createHoleKit }) => {
				holes = createHoleKit(deps.scene, kit.layout, { lowPower: isLowPower() });
			})
			.catch((error: unknown) => console.error('Bullet holes could not load', error)));
	function holesFrame(inCity: boolean, dtMs: number) {
		const kit = deps.city();
		if (!holesOn || !kit) return;
		if (inCity) void askHoles(kit);
		if (!holes) return;
		holesClock += dtMs / 1000;
		holes.frame(holesClock);
		// A headless check's hand on the holes (tools): dev and test builds only.
		if (import.meta.env.MODE !== 'production')
			(globalThis as { __robotechHoles?: HoleKit }).__robotechHoles = holes;
	}
	/**
	 * Hop cracks (#804): a Battloid landing a thruster hop cracks the street or
	 * roof under its feet, and the cracks stay. Behind Options > Experimental
	 * ("Hop cracks", `?hopcracks=on`); fetched the first time the run is in the
	 * city with it on. `hopAloft` carries a hop from its push off to its landing.
	 * Its clock is seconds of play.
	 */
	let cracks: CrackKit | null = null;
	let cracksAsked: Promise<void> | null = null;
	let cracksClock = 0;
	let hopAloft = false;
	// A `view` switch: `?hopcracks=off` (core/guardian/hopCracks pickHopCracks) draws no cracks.
	const cracksOn = pickHopCracks(deps.search);
	const askCracks = (kit: CityBiome) =>
		(cracksAsked ??= import('./crackKit')
			.then(({ createCrackKit }) => {
				cracks = createCrackKit(deps.scene, kit.layout, { lowPower: isLowPower() });
			})
			.catch((error: unknown) => console.error('Hop cracks could not load', error)));
	function cracksFrame(inCity: boolean, dtMs: number) {
		const kit = deps.city();
		if (!cracksOn || !kit) return;
		if (inCity) void askCracks(kit);
		if (!cracks) return;
		cracksClock += dtMs / 1000;
		cracks.frame(cracksClock);
		// A headless check's hand on the cracks (tools): dev and test builds only.
		if (import.meta.env.MODE !== 'production')
			(globalThis as { __robotechCracks?: CrackKit }).__robotechCracks = cracks;
	}
	/** This step's Battloid hop landed (#804): the ground under its feet cracks. */
	function hopCracks(step: { readonly hopped?: true; readonly landed: number | null }) {
		const run = deps.run();
		const rules = deps.rules();
		const landing = hopLanding(hopAloft, step, run.mode?.form === 'battloid');
		hopAloft = landing.airborne;
		if (!landing.cracks || !cracks || !rules.guardian || deps.inSpace()) return;
		const r = rotateVector(run.craft.orientation, { x: 1, y: 0, z: 0 });
		const l = Math.hypot(r.x, r.z) || 1;
		const n = cracks.land(
			run.craft.position,
			rules.guardian.tuning.battloid.footHeight,
			{ x: r.x / l, y: 0, z: r.z / l },
			step.landed ?? 0,
			cracksClock
		);
		document.body.dataset['hopcracks'] = String(
			Number(document.body.dataset['hopcracks'] ?? 0) + n
		);
	}
	/**
	 * This step's Guardian landing (#1243): a hard one cracks the concrete under
	 * its feet, bigger the harder (core/guardian/hopCracks guardianLanding); a
	 * soft one, none. Reads the core's "landed at" only.
	 */
	function guardianCracks(step: { readonly landed: number | null }) {
		const run = deps.run();
		const rules = deps.rules();
		const mode = run.mode;
		const scale = guardianLanding(step, mode?.form);
		if (scale === null || !mode || !cracks || !rules.guardian || deps.inSpace()) return;
		const r = rotateVector(run.craft.orientation, { x: 1, y: 0, z: 0 });
		const l = Math.hypot(r.x, r.z) || 1;
		const n = cracks.land(
			run.craft.position,
			tuningAt(rules.guardian.tuning, mode.stand, mode.park, mode.crouch ?? 0).footHeight,
			{ x: r.x / l, y: 0, z: r.z / l },
			step.landed ?? 0,
			cracksClock,
			scale
		);
		document.body.dataset['guardiancracks'] = String(
			Number(document.body.dataset['guardiancracks'] ?? 0) + n
		);
	}
	/**
	 * A foe's heavy landing (#971 S4, core/body/stomp): the street or roof under
	 * its feet cracks, as a Battloid's hop does (#804), with the cracks on.
	 */
	function foeCracks(feet: Vec3, speed: number) {
		if (!cracksOn || !cracks || deps.inSpace()) return;
		const n = cracks.land({ ...feet, y: feet.y - 1 }, 0, { x: 1, y: 0, z: 0 }, speed, cracksClock);
		document.body.dataset['foecracks'] = String(
			Number(document.body.dataset['foecracks'] ?? 0) + n
		);
	}
	/**
	 * The rounds of this step that land on the city lay their holes when they get
	 * there. `landed` is the player's rounds after the trees took theirs (#480):
	 * a round a tree stopped leaves no hole.
	 */
	const shotMastMarks = pickShotMastMarks(deps.search);
	let mastMarksLaid = false;
	function holeShots(step: RunStep, landed: readonly Shot[]) {
		if (!holes || deps.inSpace()) return;
		for (const { garage } of step.garageDoors ?? []) holes.openGarage(garage);
		// The rider's own on Earth (#4099), where nobody has a gun pod.
		const shots: HoleShot[] = riderShots(step);
		const fired = step.gun?.shots ?? [];
		const muzzle = fired.length ? deps.muzzle(step.run) : null;
		if (muzzle)
			fired.forEach((s, i) => {
				if (s.lands === 'world' && !s.tree && landed[i] === s)
					shots.push({ from: muzzle, to: s.to, travelMs: s.travelMs });
			});
		for (const s of step.intruderFire?.shots ?? [])
			if (s.kind === 'pulse' && s.lands === 'world') shots.push(s);
		const layout = deps.city()?.layout;
		// `?shotmastmarks` (#1762, capture only; `view`): rounds up every depot's mast, once.
		if (shotMastMarks && !mastMarksLaid && layout) {
			mastMarksLaid = true;
			for (const d of depotsOf(layout)) shots.push(...mastRounds(layout, d));
		}
		// None on a building coming down or down (#581): its walls are not there to mark.
		const ruins = deps.ruins();
		const down = ruins?.ruins.fallenIds() ?? [];
		holes.shoot(
			down.length && layout
				? shots.filter((s) => !down.some((id) => attachmentsOf(layout).carries(id, s.to)))
				: shots,
			holesClock
		);
	}
	/** What the Invid bled this step (#3236, core/earth/bleed): its marks, from the holes' pool. */
	function bleed(bled: readonly Bled[]) {
		if (!deps.inSpace()) holes?.bleed(bled, holesClock);
	}
	return {
		cracksOn,
		/** Every kind's kit now, for `kit`, not the first frame in it: a join waits for them (#3221). */
		ask: (kit: CityBiome): Promise<unknown> =>
			Promise.all([
				scorchOn ? askScorch(kit) : null,
				scorchOn ? askWreckScorch(kit) : null,
				scorchOn && kit.layout.land ? askBeamScorch(kit) : null,
				holesOn ? askHoles(kit) : null,
				cracksOn ? askCracks(kit) : null
			]),
		/** Where this frame's kills came down (#788), laid at the frame's wreck scorch. */
		wrecksDown,
		/** River City's cars blown to rubble since the last frame (#1044). */
		carsDown,
		scorchFrame,
		wreckScorchFrame,
		beamBurns,
		beamScorchFrame,
		holesFrame,
		cracksFrame,
		hopCracks,
		guardianCracks,
		foeCracks,
		holeShots,
		bleed,
		/** A building coming down (#581): every mark it carries goes with it. */
		drop(on: (m: Vec3) => boolean) {
			for (const m of scorch?.pool.marks ?? []) if (on(m)) m.live = false;
			if (holes) dropHoles(holes.pool, on);
			if (wreckScorch) dropWreckScorch(wreckScorch.pool, on);
			if (cracks) dropCracks(cracks.pool, on);
		},
		/** A new run: every mark gone. */
		reset() {
			scorch?.clear();
			holes?.clear();
			wreckScorch?.clear();
			beamScorch?.clear();
			wrecksDown.length = 0;
			carsDown.length = 0;
			cracks?.clear();
			hopAloft = false;
		}
	};
}
