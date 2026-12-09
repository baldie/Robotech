import {
	SPEED_LINE_ALPHA,
	SPEED_LINES_HOLD,
	speedLineCel,
	type SpeedLine
} from '../../core/feel/speedLines';

/**
 * The speed lines' canvas (#270): a 2D overlay over the scene and under the
 * HUD, `pointer-events: none`, one device pixel hairlines in white. Made only
 * when Options > Experimental > Speed lines is on. Drawn on twos, and cleared
 * the frame the boost lets go. See core/feel/speedLines for where they lie.
 */
export function createSpeedLines(parent: HTMLElement, rand: () => number = Math.random) {
	const canvas = document.createElement('canvas');
	canvas.id = 'speed-lines';
	canvas.setAttribute('aria-hidden', 'true');
	canvas.hidden = true;
	// Straight after the scene: everything the HUD adds comes later and over it.
	const scene = parent.querySelector('#scene');
	if (scene) scene.after(canvas);
	else parent.prepend(canvas);
	const ctx = canvas.getContext('2d');
	let shown = false;
	let held = 0;

	function clear() {
		ctx?.clearRect(0, 0, canvas.width, canvas.height);
	}

	return {
		/** `vanish` is the vanishing point in normalised device coordinates (y up), null when behind. */
		frame(on: boolean, vanish: { x: number; y: number } | null) {
			if (!on) {
				if (shown) {
					shown = false;
					held = 0;
					canvas.hidden = true;
					clear();
				}
				return;
			}
			if (!ctx) return;
			const dpr = window.devicePixelRatio || 1;
			const width = Math.max(1, Math.round(window.innerWidth * dpr));
			const height = Math.max(1, Math.round(window.innerHeight * dpr));
			if (canvas.width !== width || canvas.height !== height) {
				canvas.width = width;
				canvas.height = height;
				held = 0;
			}
			if (!shown) {
				shown = true;
				canvas.hidden = false;
			}
			if (held > 0) {
				held--;
				return;
			}
			held = SPEED_LINES_HOLD - 1;
			clear();
			const lines: SpeedLine[] = speedLineCel(
				rand,
				width,
				height,
				vanish ? { x: ((vanish.x + 1) / 2) * width, y: ((1 - vanish.y) / 2) * height } : null
			);
			ctx.lineWidth = 1;
			ctx.strokeStyle = `rgba(255, 255, 255, ${SPEED_LINE_ALPHA})`;
			ctx.beginPath();
			for (const line of lines) {
				ctx.moveTo(line.x0, line.y0);
				ctx.lineTo(line.x1, line.y1);
			}
			ctx.stroke();
		}
	};
}
