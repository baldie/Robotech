/**
 * The gun reticle's size (#837): David lost the old one over the busy city,
 * so it ships at twice its old width. The exact size is a taste:ui card.
 *
 * `?reticle=old` is the debug kill switch, the old 1.4rem. `?reticle=<n>`
 * (or `<n>x`) draws it at n times the old size, for the card's captures.
 */

/** The old reticle's width and height, in rem. */
export const OLD_RETICLE_REM = 1.4;
/** What ships: a multiple of the old size. */
export const RETICLE_SCALE = 2;

export function pickReticleScale(search: string): number {
	const raw = new URLSearchParams(search).get('reticle')?.trim().toLowerCase();
	if (!raw) return RETICLE_SCALE;
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	if (raw === 'old' || raw === 'off') return 1;
	const n = Number(raw.replace(/x$/, ''));
	return Number.isFinite(n) && n >= 0.5 && n <= 4 ? n : RETICLE_SCALE;
}

/** Sets the reticle's size: `--reticle-size`, read by `#reticle` in theme.css. */
export function applyReticleScale(
	el: { style: { setProperty(name: string, value: string): void } },
	scale: number
) {
	el.style.setProperty('--reticle-size', `${OLD_RETICLE_REM * scale}rem`);
}
