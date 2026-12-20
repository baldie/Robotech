// The fixed label set. Kinds come from the autonomy spec §2; agents must not
// invent labels outside this list. Create a missing one with
// `npm run gh:app -- label create`.

/** The label a held ticket carries (#1414); the reason is in its status comment. */
export const HELD_LABEL = 'held';
/** An agent-found bug its builder could not reproduce (#1437); dispatch skips it. */
export const REPRO_FAILED = 'repro-failed';

export interface LabelDef {
	name: string;
	color: string;
	description: string;
}

/** Fixed taste categories (constitution §6). Agents cannot invent new ones. */
export const TASTE_CATEGORIES: readonly string[] = [
	'materials',
	'silhouettes',
	'ui',
	'colour-lighting',
	'audio',
	'pacing'
];

const VERDICT_LETTERS = ['a', 'b', 'c', 'd', 'e'] as const;

export const LABELS: readonly LabelDef[] = [
	{ name: 'task', color: '1d76db', description: 'Planned work' },
	{ name: 'idea', color: 'fef2c0', description: 'A creative-direction proposal from Lark' },
	{ name: 'decision', color: 'd93f0b', description: 'Needs a verdict from David' },
	{
		name: 'blocking',
		color: 'b60205',
		description: 'Expensive to undo; work waits for the verdict'
	},
	{ name: 'bug', color: 'ee0701', description: 'Something is broken' },
	{ name: 'critical', color: '5c0000', description: 'Bug severity: critical' },
	{ name: 'high', color: 'a30000', description: 'Bug severity: high' },
	{ name: 'medium', color: 'e99695', description: 'Bug severity: medium' },
	{
		name: 'low-priority',
		color: 'c5def5',
		description: 'Bug severity: low: worked when prudent, does not skip the queue (#1809)'
	},
	{
		name: 'repro-failed',
		color: 'cfd3d7',
		description: 'An agent-found bug its builder could not reproduce; dispatch skips it (#1437)'
	},
	{ name: 'playtest', color: '0e8a16', description: 'Feedback filed from playing the game' },
	{
		name: 'session',
		color: '006b3f',
		description: 'Filed from the end-of-run screen: a full session'
	},
	{ name: 'taste-ref', color: 'c5def5', description: 'Reference candidate for Taste.md' },
	{ name: 'agent-proposed', color: 'bfd4f2', description: 'An agent created this card on its own' },
	{
		name: 'in-progress',
		color: 'fbca04',
		description: 'Claimed; see the status comment for the lease'
	},
	{
		name: 'held',
		color: 'c2e0c6',
		description: 'Held: waits on a decision card or a download; see the status comment'
	},
	{
		name: 'needs-attention',
		color: 'f9d0c4',
		description: 'The runner could not merge this; see findings'
	},
	{
		name: 'stuck',
		color: 'e4e669',
		description: 'Agent PR conflicting or red, idle 30 min; wants a follow-up builder'
	},
	{ name: 'verdict-followup', color: 'd4c5f9', description: 'Switch the game to David’s verdict' },
	{ name: 'decided-by-critic', color: 'cccccc', description: 'Applied by the critic, not David' },
	{
		name: 'release-blocked',
		color: '000000',
		description: 'The boot check kept a build off production'
	},
	{
		name: 'autonomy-control',
		color: '5319e7',
		description: 'Archived control history. Owner commands remain on #43.'
	},
	...TASTE_CATEGORIES.map((c) => ({
		name: `taste:${c}`,
		color: 'f7c6c7',
		description: `Taste call: ${c}`
	})),
	...VERDICT_LETTERS.map((l) => ({
		name: `decided:${l}`,
		color: '0052cc',
		description: `David chose ${l.toUpperCase()}`
	}))
];
