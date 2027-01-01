// The words of the Invid pose viewer's link (#4054, `view`, debug only; ./README.md). All
// of the viewer that the page reads at boot: the rest is fetched only once this finds a
// word, and nothing in the menu says it.
//
//   ?invidpose=<what>[,<what>]   what: `<caste>:<pose>` or `replay:<stage>[:<args>]`; two stand as a pair
//   &posecount=<1-16>            that many of each pose, in rows
//   &poseat=<ms>                 held at that moment
//   &posespeed=<0.05-2>          slow motion
//   &poseview=<view>             where it is seen from (`POSE_VIEWS`)
//   &posewalk=go|spot            it covers ground, or walks where it stands (a pair's default)

export const POSE_VIEWS = ['close', 'street', 'side', 'front'] as const;
export type PoseView = (typeof POSE_VIEWS)[number];

export interface PoseSpec {
	/** One, or the two of a pair; the first at the left of the picture. */
	readonly show: readonly string[];
	readonly count: number;
	/** The moment it opens on, ms; and whether it is held there. */
	readonly at: number;
	readonly held: boolean;
	readonly speed: number;
	readonly view: PoseView;
	readonly walks: boolean;
}

export const POSE_MOST = 16;
export const POSE_SPEEDS = [1, 0.5, 0.25, 0.1] as const;

const within = (v: string | null, low: number, high: number, usual: number): number => {
	const n = Number(v?.trim() || NaN);
	return Number.isFinite(n) ? Math.min(high, Math.max(low, n)) : usual;
};

/** What the link asks for; null, and nothing is fetched, without its word. */
export function pickInvidPose(search: string): PoseSpec | null {
	const q = new URLSearchParams(search);
	const show = (q.get('invidpose') ?? '')
		.toLowerCase()
		.split(',')
		.map((w) => w.trim())
		.filter(Boolean)
		.slice(0, 2);
	if (!show.length) return null;
	const view = q.get('poseview')?.trim().toLowerCase();
	const walk = q.get('posewalk')?.trim().toLowerCase();
	return {
		show,
		count: Math.round(within(q.get('posecount'), 1, POSE_MOST, 1)),
		at: within(q.get('poseat'), 0, 300_000, 0),
		held: Number.isFinite(Number(q.get('poseat')?.trim() || NaN)),
		speed: within(q.get('posespeed'), 0.05, 2, 1),
		view: POSE_VIEWS.find((v) => v === view) ?? 'close',
		walks: walk === 'go' || (walk !== 'spot' && show.length === 1)
	};
}

/** `search` with the viewer's words those of `spec`: the link to that moment again. */
export function poseLink(search: string, spec: PoseSpec): string {
	const q = new URLSearchParams(search);
	q.set('invidpose', spec.show.join(','));
	const put = (word: string, value: string | null) =>
		value === null ? q.delete(word) : q.set(word, value);
	put('posecount', spec.count > 1 ? String(spec.count) : null);
	put('poseat', spec.held ? String(Math.round(spec.at)) : null);
	put('posespeed', spec.speed === 1 ? null : String(spec.speed));
	put('poseview', spec.view);
	put('posewalk', spec.walks ? 'go' : 'spot');
	return `?${q.toString().replace(/%2C/g, ',').replace(/%3A/g, ':')}`;
}
