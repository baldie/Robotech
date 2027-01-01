// The Invid Enforcer's poses for the viewer (#4054, ../poseTape).
import { DISCS, discsFrom } from '../../../core/earth/invidDiscs';
import {
	chinOf,
	ENFORCER,
	FRESH,
	LIGHTS_MS,
	type EnforcerMind
} from '../../../core/earth/enforcer';
import type { Scout } from '../../../core/earth/scout';
import { STEP_MS } from '../../../core/loop';
import { mindedClips } from './minded';
import { before, aware, left, part, type PoseCaste } from '../poseTape';

const LEAD = 800;
/** What its big guns are for, and its chin's, this far off (m). */
const FAR = 34;
const NEAR = 10;
const { beamMs, coolMs } = ENFORCER.beam;
/** `s` with its footfalls so far: by the ground it has covered, or by how far it has turned from `faced`. */
const mind = (s: Scout, more: Partial<EnforcerMind> = {}, turned = 0): Scout => {
	const by = (metres: number, round: number) => metres / ENFORCER.stride + round / ENFORCER.pivot;
	const step = STEP_MS / 1000;
	const tread = by(s.walked, turned);
	const last = by(Math.max(0, s.walked - s.speed * step), Math.max(0, turned - TURNS * step));
	return {
		...s,
		enforcer: { ...FRESH, tread, treadBefore: turned || s.walked ? last : 0, ...more }
	};
};
const TURNS = ENFORCER.turn;

const PULLED = LEAD;
const pairAt = (k: number) => PULLED + DISCS.warnMs + k * DISCS.gapMs;
const LAST = pairAt(DISCS.pairs - 1);

export const ENFORCER_CASTE: PoseCaste = {
	word: 'enforcer',
	label: 'Enforcer',
	high: ENFORCER.size.y,
	apart: 11,
	make: (s) => ({
		...s,
		kind: 'enforcer',
		health: { max: ENFORCER.health, left: ENFORCER.health },
		enforcer: FRESH
	}),
	clips: [
		{ word: 'patrol', label: 'walks', ms: 4500, speed: () => ENFORCER.walk, put: (s) => mind(s) },
		{ word: 'look', label: 'stands and looks about', ms: 3500, put: (s) => mind(s) },
		{
			word: 'turn',
			label: 'turns where it stands',
			ms: 3200,
			turn: () => TURNS,
			put: (s, ms) => mind(s, {}, (TURNS * ms) / 1000)
		},
		{
			word: 'windup',
			label: 'three lights, then the beam',
			ms: LEAD + LIGHTS_MS + beamMs + coolMs,
			put(s, ms) {
				const { name, ms: into } = part(ms, [
					['walk', LEAD],
					['lights', LIGHTS_MS],
					['beam', beamMs],
					['cool', coolMs]
				]);
				if (name === 'walk') return mind(s);
				const { muzzle, at } = ENFORCER;
				const line = {
					from: before(s, muzzle.z, muzzle.y),
					to: before(s, FAR, at),
					through: []
				};
				return mind(aware(s, 'spotted', before(s, FAR), true), {
					phase: name,
					ms: into,
					aim: before(s, FAR),
					line: name === 'beam' ? line : null
				});
			},
			quarry: (s) => before(s, FAR)
		},
		{
			word: 'chin',
			label: 'its chin guns',
			ms: LAST + 1000,
			put: (s, ms) =>
				mind(s, {
					gun:
						ms < PULLED || ms >= LAST
							? { heldMs: null, gone: 0 }
							: { heldMs: ms - PULLED, gone: 0 },
					target: before(s, NEAR, ENFORCER.at)
				}),
			discs: (s, ms) =>
				Array.from({ length: DISCS.pairs }, (_, k) => ms - pairAt(k)).flatMap((ageMs, k) =>
					ageMs >= 0
						? discsFrom(`${s.id}:${k}`, chinOf(s), before(s, NEAR, ENFORCER.at)).map((d) => ({
								...d,
								ageMs,
								beforeMs: Math.max(0, ageMs - STEP_MS)
							}))
						: []
				),
			quarry: (s) => before(s, NEAR)
		},
		{
			word: 'flinch',
			label: 'is hit',
			ms: 1900,
			put: (s, ms) => mind(ms < LEAD ? s : left(s, 11 / 12))
		},
		{
			word: 'down',
			label: 'is brought down',
			ms: 4000,
			put: (s, ms) => mind(ms < LEAD ? s : left(s, 0))
		},
		...mindedClips((s) => mind(s))
	]
};
