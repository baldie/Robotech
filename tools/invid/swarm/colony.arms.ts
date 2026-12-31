/**
 * The colony's arms (#4065, ./colony.mode.md), for the tools alone: the two settings the game
 * has (`directed`, `reference`: src/core/earth/colonyOption), each by the game's own function,
 * and the reference with one thing taken away. No link and no menu row reaches the rest.
 */
import type { Producer } from '../../../src/core/earth/colony/producers';
import { CHANNELS, type Channel, type Fact } from '../../../src/core/earth/colony/evidence';
import { withReference } from '../../../src/core/earth/colonyOption';
import { withSwarm, type Mind, type SwarmPlan } from '../../../src/core/earth/swarm';
import { swarmPlan } from '../../../src/core/earth/swarmOption';
import type { RunRules } from '../../../src/core/run';

interface Arm {
	readonly about: string;
	/** `A`: nothing they see of each other counts, in any choice. */
	readonly mind?: Mind;
	readonly orders?: 'muted';
	/** `none`: no evidence at all. `senses`: it is kept and sensed, and nobody does anything about it. */
	readonly colony?: 'none' | 'senses';
	/** This way of sensing brings nobody anything new. */
	readonly without?: Channel;
}
export const COLONY_ARMS = {
	directed: { about: 'Earth as it ships', colony: 'none' },
	reference: { about: 'the game’s `?colony=reference`' },
	senses: { about: 'they sense it all and do nothing about it', colony: 'senses' },
	'social-muted': { about: 'nothing they see of each other counts', mind: 'A' },
	'orders-muted': { about: 'a leader’s words reach nobody', orders: 'muted' },
	'both-muted': { about: 'neither of those', mind: 'A', orders: 'muted' },
	'no-sight': { about: 'nothing stays to be seen', without: 'sight' },
	'no-flash': { about: 'no flash is seen', without: 'flash' },
	'no-pulse': { about: 'no Protoculture but what they felt before', without: 'pulse' },
	'no-sound': { about: 'nothing is heard but what they heard before', without: 'sound' },
	'no-shake': { about: 'no shaking but what they felt before', without: 'shake' }
} as const satisfies Readonly<Record<string, Arm>>;
export type ColonyArm = keyof typeof COLONY_ARMS;
export const ARM_NAMES = Object.keys(COLONY_ARMS) as ColonyArm[];
export const isArm = (name: unknown): name is ColonyArm =>
	typeof name === 'string' && Object.hasOwn(COLONY_ARMS, name);

/** Whose mind its Scouts have (../../../src/core/earth/swarm). */
export const armMind = (arm: ColonyArm): Mind => (COLONY_ARMS[arm] as Arm).mind ?? 'B';

/** `facts` without `way`; one that came by nothing else is gone. */
function quieted(facts: readonly Fact[], way: Channel): readonly Fact[] {
	return facts.flatMap((f): Fact[] => {
		if (!f.channels[way]) return [f];
		const channels = Object.fromEntries(
			CHANNELS.flatMap((c) => (c !== way && f.channels[c] ? [[c, f.channels[c]]] : []))
		);
		if (!Object.keys(channels).length) return [];
		return [{ ...f, channels, ...(f.echo ? { echo: f.echo.filter((c) => c !== way) } : {}) }];
	});
}

export type ArmTells = Pick<SwarmPlan, 'tells' | 'orderLog' | 'profile'>;
/** `base`, a town's rules, with `arm` for the whole of what goes on in its Invid. Producers of a script's that are on it already are kept. */
export function armRules(base: RunRules, arm: ColonyArm, more: ArmTells = {}): RunRules {
	const { mind, orders, colony: part, without }: Arm = COLONY_ARMS[arm];
	const plan: SwarmPlan = {
		...swarmPlan('')!,
		...(mind ? { mind } : {}),
		...(orders ? { orders } : {}),
		...more
	};
	const { rules: led, why } = withSwarm(base, plan);
	if (why) throw new Error(`${arm}: ${why}`);
	const given = base.scouts?.colony?.producers;
	const { colony: _, ...kit } = led.scouts!;
	void _;
	const directed: RunRules = { ...led, scouts: kit };
	if (part === 'none') return directed;
	const whole = withReference(directed);
	const { curious, ...senses } = whole.scouts!.colony!;
	const heard = given ?? senses.producers;
	const producers: readonly Producer[] = without
		? heard.map(
				(p): Producer =>
					(from) =>
						quieted(p(from), without)
			)
		: heard;
	const colony = { ...senses, producers, ...(part === 'senses' || !curious ? {} : { curious }) };
	return { ...whole, scouts: { ...whole.scouts!, colony } };
}
