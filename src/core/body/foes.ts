/**
 * The one foe list (#971 S4, audit #963): the wave's lead at 0, then its
 * escorts. Every place that walks the foes walks this, so a slot added later
 * (or a foe of a new kind) is in every one.
 *
 * A slot is good for one step only (#1540): the waves drop a downed foe and
 * move an escort up to lead at the end of each, so the slots shift. Anything
 * that outlives the step (a round or a missile in the air, the lock, a mark,
 * a talk, a sound, an event read after the step) holds the foe's `id`
 * (`idOf`) and finds its slot again with `slotOf`.
 *
 * Engine-free.
 */
import { leadAlive, tellOf, type Lead } from '../guide/lead';
import type { Vec3 } from '../math';
import { SOLO, type PlayerId } from '../players/id';

/** What holds the foes: a run. */
export interface FoeHolder {
	readonly lead: Lead | null;
	readonly waves?: { readonly escorts: readonly Lead[] } | null;
	/** The last foe id given (#1540); absent, none yet. */
	readonly foeSerial?: number;
}

/**
 * A foe's stable id (#1540): its own, stamped as it joined the run. One made
 * outside a run and never stamped (a check's hand-built foe) goes by its slot.
 */
export function idOf(foe: Lead, slot: number): number {
	return foe.id ?? slot;
}

/**
 * What a foe's own draws are seeded by (#2427; its look around, its mien, a
 * nudge's side, the boss's moves): its id, so they stay its own when a foe
 * before it goes down and its slot shifts. The run's first foe's is 0, as its
 * slot's always was. One never stamped goes by its slot.
 */
export function saltOf(foe: Lead, slot: number): number {
	return foe.id === undefined ? slot : foe.id - 1;
}

/** The foe in `slot` of `run`, as a hit names it (core/run `Victim`): by its id. */
export function foeVictim(
	run: FoeHolder,
	slot: number
): { readonly kind: 'foe'; readonly id: number } {
	const foe = allFoes(run)[slot];
	return { kind: 'foe', id: foe ? idOf(foe, slot) : slot };
}

/** The slot of the foe with `id` in `foes` (as `allFoes` lists them), or -1 when it is gone. */
export function slotOf(foes: readonly (Lead | null)[], id: number): number {
	for (let k = 0; k < foes.length; k++) {
		const f = foes[k];
		if (f && idOf(f, k) === id) return k;
	}
	return -1;
}

/** The foe with `id` in `run` (#1540), wherever its slot is now; null when it is gone. */
export function foeById(run: FoeHolder, id: number): Lead | null {
	const foes = allFoes(run);
	return foes[slotOf(foes, id)] ?? null;
}

/**
 * `run` with its own id on every foe (#1540): each without one, or with one
 * an earlier slot already has (a record copied from another), takes the next
 * after `foeSerial`, in slot order, and keeps it for good, wherever it moves.
 * The same run when every foe has its own.
 */
export function stampFoes<R extends FoeHolder>(run: R): R {
	const foes = allFoes(run);
	const seen = new Set<number>();
	let fresh = true;
	for (const f of foes) {
		if (!f) continue;
		if (f.id === undefined || seen.has(f.id)) fresh = false;
		else seen.add(f.id);
	}
	if (fresh) return run;
	let serial = run.foeSerial ?? 0;
	for (const id of seen) if (id > serial) serial = id;
	const kept = new Set<number>();
	const stamped = foes.map((f) => {
		if (!f) return f;
		if (f.id !== undefined && !kept.has(f.id)) {
			kept.add(f.id);
			return f;
		}
		return { ...f, id: ++serial };
	});
	return { ...withFoes(run, stamped), foeSerial: serial };
}

/** Every foe slot: the lead (null before it comes, or in space), then the wave's escorts. */
export function allFoes(run: FoeHolder): readonly (Lead | null)[] {
	const escorts = run.waves?.escorts;
	return escorts?.length ? [run.lead, ...escorts] : [run.lead];
}

/**
 * Where every live foe stands (#1181): the lead and every escort, whatever
 * kind (pod, Glaug, power armour), none that is down or not yet come.
 */
export function foeSpots(run: FoeHolder): Vec3[] {
	return allFoes(run)
		.filter(leadAlive)
		.map((f) => f.position);
}

/**
 * Whether a boss has her swarm locked on to `run`'s player (#1395,
 * foes/bossMoves): they hear the warning for as long as she does, held
 * mid-lock by the song or a cutscene too (#3105). One after a teammate is
 * theirs to hear (#3031), as her `lock` event is (players/events `heardBy`).
 */
export function lockWarned(run: FoeHolder & { readonly you?: PlayerId }): boolean {
	return allFoes(run).some((f) => {
		if (!leadAlive(f) || f.boss?.bay !== 'lock') return false;
		const after = tellOf(f)?.after;
		return after === undefined || after === (run.you ?? SOLO);
	});
}

/** `run` with the foe at `index` (0 the lead) replaced by `foe`. */
export function withFoe<R extends FoeHolder>(run: R, index: number, foe: Lead): R {
	if (index === 0) return { ...run, lead: foe };
	const waves = run.waves!;
	const escorts = waves.escorts.map((e, k) => (k === index - 1 ? foe : e));
	return { ...run, waves: { ...waves, escorts } };
}

/** `run` with every foe slot replaced by `foes` (as `allFoes` lists them). */
export function withFoes<R extends FoeHolder>(run: R, foes: readonly (Lead | null)[]): R {
	const [lead, ...escorts] = foes;
	return {
		...run,
		lead: lead ?? null,
		...(run.waves ? { waves: { ...run.waves, escorts: escorts as Lead[] } } : {})
	};
}

/** `run` with `fn` applied to every foe slot (index as `allFoes`); the same run when none changed. */
export function mapFoes<R extends FoeHolder>(
	run: R,
	fn: (foe: Lead | null, index: number) => Lead | null
): R {
	const was = allFoes(run);
	const now = was.map(fn);
	return now.some((f, k) => f !== was[k]) ? withFoes(run, now) : run;
}
