/**
 * The city's glass in the run (#363, #2425; multiplayer spec section 10, phase
 * 4a item 3): what breaks it, read off the step on the fixed tick after the
 * street (city/street) and the buildings (city/ruinSim). The page draws and
 * sounds what the step says (`RunStep.glass`) and decides nothing.
 *
 * - **What breaks it** (`takeHits`): a window doll's punch, a driven car's ram,
 *   a car's blast, the boost wake, a slam or a scrape, the burner, a thrown
 *   foe, the player's and the foes' rounds and shells, the pilot's hand blaster
 *   (#2896), the missiles, a foe's landing, the Destroid's rounds, a mine (#2901), the machine's own feet, and a building
 *   badly hurt.
 * - **The rules** of what a hit breaks, how far and in what order, stay in
 *   city/glass.
 * - **What clears it** (`gone`, #3389): somebody going through a broken window
 *   knocks the last of its glass out of the frame, once (city/glassClear).
 * - **The record** is `Run.broken`, the panes by id, the ones a round flies in
 *   through (guide/glassRounds). A pane is broken there at once; when it bursts
 *   on screen is its `Break.at`, the ripple running out from the hit. A fallen
 *   building's glass went with it, by `Run.ruins`. The panes cleared are
 *   `Run.clearedPanes`, still broken too. There is nothing else to keep, so a
 *   step depends on its run and nothing else.
 *
 * Its own module, in the city's chunk with core/net/cityRules, never the boot's.
 */
import type { Vec3 } from '../math';
import { withBroken, type Run, type RunRules, type RunStep } from '../run';
import { ruinCede } from '../smoke/ruinSmoke';
import { slamOf } from './breakThrough';
import { CAR_BLAST } from './carBlast';
import { Glass, type Break, type GlassCause, type Pane } from './glass';
import { panesPassed } from './glassClear';
import { pickGlass } from './pick';
import { pickRuins } from './ruin';
import type { Ruined } from './ruinSim';
import type { CitySim } from './simCity';
import { foeLandings, ownFeet } from './street';

/** What the glass did this step, for the eye and the ear. */
export interface GlassStep {
	/** The panes this step broke, and when on the run's clock each one goes. */
	readonly broke: readonly Break[];
	/** The broken panes somebody went through this step (#3389), the last of their glass knocked out. Absent: none. */
	readonly cleared?: readonly Pane[];
}

const NO_IDS: readonly string[] = [];
const NO_FALLS: readonly number[] = [];

/** The buildings a run has seen fall, by id. */
function fallenIn(ruined: Ruined | undefined): readonly number[] {
	if (!ruined) return NO_FALLS;
	return Object.entries(ruined.buildings.hurt)
		.filter(([, h]) => h.fallAt !== undefined)
		.map(([id]) => Number(id));
}

/** The glass's rules over one run at a time. */
export class GlassSim {
	constructor(private readonly glass: Glass) {}

	/** One fixed step: everything of it that breaks glass, and the panes broken, the run's from now on. */
	step(was: Run, step: RunStep, rules: RunRules): RunStep {
		const { glass } = this;
		glass.stand(was.broken ?? NO_IDS, fallenIn(was.ruins));
		this.takeHits(step, rules, was.clock);
		// The cars that blew and the buildings that moved on did at the step's end.
		const now = step.run.clock;
		for (const { at } of step.street?.blasts ?? [])
			glass.hit('missile', at, now, CAR_BLAST.knockStrength);
		for (const { kind, building } of step.ruins?.events ?? [])
			if (kind === 'wounded') glass.shatter(building, now);
			else if (kind === 'fall') glass.fell(building);
		const broke = glass.due(Infinity);
		const cleared = this.gone(was, step.run, rules);
		if (!broke.length && !cleared.length) return step;
		const run = withBroken(
			step.run,
			broke.map((b) => b.pane.id)
		);
		if (!cleared.length) return { ...step, run, glass: { broke } };
		const clearedPanes = [...(run.clearedPanes ?? []), ...cleared.map((p) => p.id)];
		return { ...step, run: { ...run, clearedPanes }, glass: { broke, cleared } };
	}

	/** The windows broken before this step that the pilot went through in it, their last glass still in them (#3389). */
	private gone(was: Run, run: Run, rules: RunRules): readonly Pane[] {
		const [from, to] = [was.foot?.position, run.foot?.position];
		if (!from || !to || !was.broken?.length || !rules.windows || !rules.foot) return [];
		const near = rules.windows.near(to.x, to.z, 1);
		return panesPassed(near, from, to, rules.foot.tuning.height).filter(
			({ id }) =>
				was.broken!.includes(id) &&
				!run.clearedPanes?.includes(id) &&
				// A fallen building's windows are under it: nothing there to go through.
				!rules.ruins?.fallen(Number.parseInt(id, 10))
		);
	}

	/** The step's own hits, in the order the page used to ask its render kit. */
	private takeHits(step: RunStep, rules: RunRules, now: number): void {
		const { run } = step;
		const hit = (cause: GlassCause, at: Vec3, strength = 1, delayMs = 0) =>
			this.glass.hit(cause, at, now, strength, delayMs);
		// The fist through a window doll's pane (#1483): that pane or two.
		if (step.punched) hit('ram', step.punched.at, 0);
		// A driven car into a shop front (#1343).
		// ...or a Cyclone rolling on with nobody on it (#3816).
		for (const ram of [step.drive?.step?.ram, step.bolted?.ram])
			if (ram) hit('ram', ram.at, ram.strength);
		// A driven or moved car whose fuse burnt down (#1853).
		for (const { at } of step.carBlasts ?? [])
			hit('missile', { x: at.x, y: at.y + 1, z: at.z }, CAR_BLAST.knockStrength);
		// The boost wake (#2403): a point the fighter passed still breaks after the pilot is out.
		for (const at of step.boostWake ?? []) hit('wake', at);
		// The hand blaster (#2896): the window it was aimed at, never one beside it.
		const shot = step.blaster?.shot;
		if (shot?.pane) hit('round', shot.to, 1, shot.travelMs);
		// ...and a Soldier's laser (#3424).
		for (const b of step.scouts?.beams ?? []) if (b.pane) hit('round', b.to);
		// ...and a Shock Trooper's discs (#3425).
		for (const d of step.scouts?.discs ?? []) if (d.pane) hit('round', d.at);
		// ...and an Enforcer's beam as it comes on (#3426), in at one side of a house and out at the other.
		const { heavy } = step.scouts ?? {};
		if (heavy?.begins)
			for (const t of heavy.beam?.through ?? []) for (const at of [t.in, t.out]) hit('missile', at);
		// The Cyclone's guns, in armour (#2915).
		const { shot: round, bursts } = step.armour ?? {};
		if (round?.lands === 'world') hit('round', round.to, 1, round.travelMs);
		for (const b of bursts ?? []) if (!b.onTarget) hit('missile', b.at);
		if (!run.foot) {
			if (step.contact) {
				const { cause, strength } = slamOf(step.contact.impactSpeed);
				hit(cause, step.contact.point, strength);
			}
			if (run.boost) hit('burner', run.craft.position);
			// A thrown foe into a building's face (#2355).
			const wallHit = rules.guardian?.tuning.grapple?.wallHit ?? 1;
			for (const s of step.slammed ?? []) if (s.wall) hit('slam', s.wall, wallHit);
			for (const shot of step.gun?.shots ?? [])
				if (shot.lands === 'world') hit('round', shot.to, 1, shot.travelMs);
			for (const burst of step.missiles?.bursts ?? [])
				if (burst.dumb) hit('dumbfire', burst.at);
				else if (!burst.onTarget) hit('missile', burst.at);
		}
		for (const { cause, at, strength } of foeLandings(step)) hit(cause, at, strength);
		for (const shot of step.intruderFire?.shots ?? [])
			if (shot.kind === 'pulse' && shot.lands !== 'none') hit('round', shot.to, 1, shot.travelMs);
		for (const at of step.intruderFire?.blasts ?? []) hit('missile', at);
		for (const at of step.beacon?.landed ?? []) hit('dumbfire', at);
		for (const at of step.mines?.blew ?? []) hit('missile', at);
		const feet = ownFeet(step, rules);
		if (feet) hit(feet.cause, feet.at, feet.strength);
	}
}

/** Panes of the run's cap given to the falling buildings' smoke (#454, #519): none with `?buildings=off`. */
export const glassCede = (search: string, lowPower: boolean): number =>
	pickRuins(search) ? ruinCede(lowPower) : 0;

/** `sim`'s glass, by the query's switches; null with `?glass=off`: only rounds break a pane then. */
export function cityGlass(sim: CitySim, search: string, lowPower: boolean): GlassSim | null {
	if (!pickGlass(search)) return null;
	const { panes } = sim.roam;
	return new GlassSim(
		new Glass(sim.layout, {
			lowPower,
			cede: glassCede(search, lowPower),
			...(panes ? { panes } : {})
		})
	);
}
