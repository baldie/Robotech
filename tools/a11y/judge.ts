// What the accessibility check (#1435) fails on, kept apart from the browser so
// a test can hold it: axe-core's serious and critical violations only. Minor
// and moderate ones are printed, never fatal; a rule axe could not decide
// (`incomplete`, e.g. text over the 3D canvas, whose colour it cannot read) is
// neither.

/** The part of one axe-core result this check reads. */
export interface AxeViolation {
	id: string;
	impact?: 'minor' | 'moderate' | 'serious' | 'critical' | null | undefined;
	help: string;
	helpUrl?: string;
	nodes: { target: unknown[]; failureSummary?: string }[];
}

export const FATAL = new Set(['serious', 'critical']);

/**
 * Rules that fail whatever their impact (#1468): the page has one `<main>`
 * around the canvas and HUD, one `<h1>` that outlasts the title screen, and
 * nothing outside a landmark. axe rates them moderate. (`bypass` is left
 * undecided by axe, never a violation, so it cannot be asserted; the `<main>`
 * is what it looks for.)
 */
export const REQUIRED = new Set(['landmark-one-main', 'page-has-heading-one', 'region']);

export function isFatal(v: Pick<AxeViolation, 'impact'> & { id?: string }): boolean {
	return FATAL.has(v.impact ?? '') || REQUIRED.has(v.id ?? '');
}

/** One line per violation and one indented line per element it names. */
export function formatViolations(screen: string, violations: readonly AxeViolation[]): string[] {
	const lines: string[] = [];
	for (const v of violations) {
		const tag = isFatal(v) ? 'FAIL' : 'note';
		lines.push(`${tag} ${screen}: ${v.id} (${v.impact ?? 'unknown'}) ${v.help}`);
		for (const node of v.nodes) lines.push(`       ${node.target.map(String).join(' > ')}`);
	}
	return lines;
}

/** An sRGB colour, 0-255 a channel, alpha 0-1. */
export interface Rgba {
	r: number;
	g: number;
	b: number;
	a: number;
}

/** Reads a computed `rgb()` or `rgba()` colour; null for anything else. */
export function parseRgb(text: string): Rgba | null {
	const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(
		text.trim()
	);
	if (!m) return null;
	const alpha = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4];
	return { r: +m[1]!, g: +m[2]!, b: +m[3]!, a: alpha };
}

/** `top` laid over an opaque `under`. */
export function over(top: Rgba, under: Rgba): Rgba {
	const mix = (t: number, u: number) => t * top.a + u * (1 - top.a);
	return { r: mix(top.r, under.r), g: mix(top.g, under.g), b: mix(top.b, under.b), a: 1 };
}

const channel = (c: number) => {
	const s = c / 255;
	return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

/** WCAG 2 relative luminance. */
export function luminance(c: Rgba): number {
	return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

/** WCAG 2 contrast ratio, 1 to 21. */
export function contrastRatio(a: Rgba, b: Rgba): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
	return (hi + 0.05) / (lo + 0.05);
}

/** WCAG AA's bar: 3:1 for large text (24 px, or 18.66 px bold), else 4.5:1. */
export function contrastNeeded(fontPx: number, weight: number): number {
	return fontPx >= 24 || (fontPx >= 18.66 && weight >= 700) ? 3 : 4.5;
}

/** One run of text on a panel, as the page reports it. */
export interface PanelText {
	target: string;
	color: string;
	background: string;
	fontPx: number;
	weight: number;
}

/** A run's contrast against its background; Infinity when a colour is unreadable. */
export function ratioOf(t: Pick<PanelText, 'color' | 'background'>): number {
	const fg = parseRgb(t.color);
	const bg = parseRgb(t.background);
	return fg && bg ? contrastRatio(over(fg, bg), bg) : Infinity;
}

/** The words on a panel that miss AA contrast, as axe-shaped serious violations (one per element). */
export function panelContrast(texts: readonly PanelText[]): AxeViolation[] {
	const out: AxeViolation[] = [];
	for (const t of texts) {
		const ratio = ratioOf(t);
		if (!Number.isFinite(ratio)) continue;
		const need = contrastNeeded(t.fontPx, t.weight);
		if (ratio + 1e-9 < need)
			out.push({
				id: 'panel-contrast',
				impact: 'serious',
				help: `Text on a panel is ${ratio.toFixed(2)}:1, needs ${need}:1 (${t.color} on ${t.background})`,
				nodes: [{ target: [t.target] }]
			});
	}
	return out;
}

/**
 * The raid cutscene (#834) hides the HUD and keeps the scene: with
 * `body[data-scene='raid']` these stay visible (the 3D, its film bars, the
 * pause menu, the lift's fade) and the HUD's controls go. The `<main>` landmark
 * (#1468) first hid the whole game here, since the rule hid every body child
 * but a keep-list.
 */
export const RAID_SHOWN = ['#scene', '#letterbox', '#settings', '#lift-fade'];
export const RAID_HIDDEN = ['#reset', '#menu', '#instruments'];

/** Each element on the wrong side of the raid rule, from its computed `visibility` (missing: not in the page). */
export function raidFailures(visibility: Readonly<Record<string, string | undefined>>): string[] {
	const out: string[] = [];
	for (const id of RAID_SHOWN)
		if (visibility[id] !== 'visible')
			out.push(`${id} is ${visibility[id] ?? 'missing'} in a raid cutscene, it must show`);
	for (const id of RAID_HIDDEN)
		if (visibility[id] !== 'hidden')
			out.push(`${id} is ${visibility[id] ?? 'missing'} in a raid cutscene, the HUD must hide`);
	return out;
}
