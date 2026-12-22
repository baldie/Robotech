/**
 * The frame-rate readout in the top-left corner (#167). It shows the average
 * over about half a second, so the digits hold still between readings and a
 * single slow frame shows as a dip rather than a flicker.
 *
 * It counts the engine's frame delta, which the visual shots' fake clock owns
 * (tools/visual/capture.ts), so a shot shows the same number every run.
 */
export const FPS_WINDOW_MS = 500;

/** A gap this long is a hidden tab or a stalled load, not a frame: drop it. */
const GAP_MS = 1000;

/** Float sums of 1000/60 land a hair under 500: close the window within this. */
const SLACK_MS = 1e-6;

interface Text {
	textContent: string | null;
}

export function createFpsReadout(value: Text, windowMs = FPS_WINDOW_MS) {
	const show = (text: string) => {
		if (value.textContent !== text) value.textContent = text;
	};
	let frames = 0;
	let elapsed = 0;
	show('--');
	return {
		/** Once per rendered frame, with the time since the last one in ms. */
		frame(deltaMs: number) {
			if (!(deltaMs > 0)) return;
			if (deltaMs >= GAP_MS) {
				frames = 0;
				elapsed = 0;
				return;
			}
			frames++;
			elapsed += deltaMs;
			if (elapsed + SLACK_MS < windowMs) return;
			show(String(Math.round((frames * 1000) / elapsed)));
			frames = 0;
			elapsed = 0;
		}
	};
}

/** `?fps=off` (or `0`, `false`, `hide`) hides the readout; it shows otherwise. */
export function fpsEnabled(search: string): boolean {
	const value = new URLSearchParams(search).get('fps')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(value === 'off' || value === '0' || value === 'false' || value === 'hide');
}

/** The readout in index.html, or nothing when the link hides it. */
export function mountFps(root: ParentNode, search: string) {
	const panel = root.querySelector<HTMLElement>('#fps')!;
	if (!fpsEnabled(search)) {
		panel.hidden = true;
		return { frame() {} };
	}
	return createFpsReadout(panel.querySelector<HTMLElement>('#fps-value')!);
}
