/**
 * The ceiling lights inside a hurt building (#626, David: "the lights inside
 * the building should be broken or turned off when the building is heavily
 * damaged. When it's lightly damaged, perhaps only some of them should be
 * out"). Standard; `?lightsout=off` is the kill switch.
 *
 * #10's model A: no wiring, no physics. The building's harm (#454, ruin.ts,
 * the one damage model) says how many of its panels are out:
 *
 *   standing  out in step with its harm, to `atWounded` of them just short
 *             of wounded; a few of the rest (`flicker`) sputter now and then;
 *   wounded   and after, every one is out: the offices read as dead.
 *
 * Which go first: those nearest where it was hit (ruin.ts `hits`), with a
 * seeded spread so the dark edge is ragged, not a sphere. A light once out
 * stays out for the run, so walking out and back in shows the same panels;
 * the spread and the flicker follow the city's seed (`?cityseed`).
 *
 * Engine-free: render/city/interiorView.ts turns a light's state into its
 * panel's look in the city shader, live, while the pilot is inside.
 */
import type { Vec3 } from '../math';
import { ceilingAt, type Interior } from './interior';
import type { RuinHealth } from './ruin';
import { RUIN } from './ruin';

/** Colour-lighting guesses, not yet seen by David (Taste.md). */
export const LIGHTS_OUT = {
	/** Share of a building's panels out when it is just short of wounded. */
	atWounded: 0.5,
	/** Share of the survivors in a hurt, standing building that flicker. */
	flicker: 0.12,
	/** Metres of seeded spread added to a panel's distance from the nearest hit. */
	spread: 8,
	/**
	 * Most panels one harm change reports going dark (#2175, `takeDarkened`),
	 * nearest the hit first: a wounding hit puts half a building out at once.
	 */
	darkenedPerChange: 3
} as const;

/** A panel that went dark while its building's inside was drawn (#2175): where it hangs. */
export interface Darkened {
	readonly id: number;
	readonly at: Vec3;
}

export type LightState = 'on' | 'flicker' | 'out';

/** What the lights read: ruin.ts's Ruins has all of it. */
export interface LightSource {
	health(id: number): RuinHealth;
	hits(id: number): readonly Vec3[];
	/** Goes up at a new run: every light comes back on. */
	readonly run: number;
}

/** Share of a building's panels out for its harm: 0 whole, 1 wounded or worse. */
export function outShare(health: RuinHealth): number {
	if (health.stage !== 'standing') return 1;
	if (!(health.max > 0)) return 0;
	const harm = Math.max(0, 1 - health.hp / health.max);
	// Wounded at the last leg since #1632 (RuinHealth.wounded), RUIN.wounded before.
	return Math.min(1, (LIGHTS_OUT.atWounded * harm) / (1 - (health.wounded ?? RUIN.wounded)));
}

/** 0..1 from three whole numbers: the same every time. */
function hash3(a: number, b: number, c: number): number {
	let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b);
	h = Math.imul(h ^ (h >>> 13) ^ b, 0xc2b2ae35);
	h = Math.imul(h ^ (h >>> 16) ^ c, 0x27d4eb2f);
	h ^= h >>> 15;
	return (h >>> 0) / 4294967296;
}

/** One building's lights this run. */
interface Lit {
	/** Floor k's light j is out: k * STRIDE + j. */
	readonly out: Set<number>;
	hurt: boolean;
	version: number;
}

const STRIDE = 1 << 16;

export class CeilingLights {
	private readonly lit = new Map<number, Lit>();
	private run: number;
	/** Panels gone dark since the last `takeDarkened`, nearest a hit first. */
	private darkened: Darkened[] = [];

	constructor(
		/** The city's seed: the spread and the flicker follow it. */
		private readonly seed: number,
		private readonly source: LightSource
	) {
		this.run = source.run;
	}

	private salt(id: number, k: number, j: number, which: number): number {
		return hash3((this.seed * 7919 + id * 104729 + 626) | 0, k * STRIDE + j, which);
	}

	/**
	 * Brings building `id`'s lights up to date with its harm, `inside` its
	 * interior. Returns its version: it changes whenever what shows changes.
	 */
	update(id: number, inside: Interior): number {
		if (this.source.run !== this.run) {
			this.run = this.source.run;
			this.lit.clear();
			this.darkened = [];
		}
		let l = this.lit.get(id);
		// The first look at a building catches up on harm done before it was drawn: nothing to see go dark.
		const first = !l;
		if (!l) this.lit.set(id, (l = { out: new Set(), hurt: false, version: 0 }));
		const health = this.source.health(id);
		const hurt = health.hp < health.max || health.stage !== 'standing';
		if (hurt !== l.hurt) {
			l.hurt = hurt;
			l.version++;
		}
		let total = 0;
		for (const f of inside.floors) total += f.lights.length;
		const want = Math.min(total, Math.round(total * outShare(health)));
		if (want <= l.out.size) return l.version;
		// The rest, nearest a hit first, ragged by the seeded spread.
		const hits = this.source.hits(id);
		const rest: { key: number; score: number; at: Vec3 }[] = [];
		inside.floors.forEach((f, k) =>
			f.lights.forEach((r, j) => {
				const key = k * STRIDE + j;
				if (l.out.has(key)) return;
				const x = (r.x0 + r.x1) / 2,
					z = (r.z0 + r.z1) / 2;
				// Where the light hangs: under a slanted roof (#714), up its underside.
				const y = ceilingAt(f, x, z);
				let d = hits.length ? Infinity : 0;
				for (const h of hits) d = Math.min(d, Math.hypot(h.x - x, h.y - y, h.z - z));
				rest.push({
					key,
					score: d + LIGHTS_OUT.spread * this.salt(id, k, j, 1),
					// Just under the panel, where its sparks fall from.
					at: { x, y: y - 0.05, z }
				});
			})
		);
		rest.sort((a, b) => a.score - b.score || a.key - b.key);
		let told = 0;
		for (let i = 0; l.out.size < want && i < rest.length; i++) {
			l.out.add(rest[i]!.key);
			if (!first && told < LIGHTS_OUT.darkenedPerChange) {
				this.darkened.push({ id, at: rest[i]!.at });
				told++;
				// Nobody taking them (the sparks off): the latest few only, never a growing list.
				if (this.darkened.length > 32) this.darkened.shift();
			}
		}
		l.version++;
		return l.version;
	}

	/**
	 * The panels that went dark since the last call (#2175), once each: at
	 * most `darkenedPerChange` a harm change, none on a building's first look.
	 * A new run forgets any not taken.
	 */
	takeDarkened(): Darkened[] {
		if (this.source.run !== this.run) return (this.darkened = []);
		const out = this.darkened;
		this.darkened = [];
		return out;
	}

	/** Floor `k`'s light `j` in building `id`, as of its last `update`. */
	state(id: number, k: number, j: number): LightState {
		const l = this.lit.get(id);
		if (!l) return 'on';
		if (l.out.has(k * STRIDE + j)) return 'out';
		return l.hurt && this.salt(id, k, j, 2) < LIGHTS_OUT.flicker ? 'flicker' : 'on';
	}

	/** 0..1: where a flickering light is in its sputter, so no two sputter together. */
	phase(id: number, k: number, j: number): number {
		return this.salt(id, k, j, 3);
	}
}

/** Ceiling lights out with damage (#626): standard, `?lightsout=off` the kill switch. */
export function pickLightsOut(search: string): boolean {
	const raw = new URLSearchParams(search).get('lightsout')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
