/**
 * The frame capture in the pause menu (#1993, #2122): Options → Dev → Frame
 * capture (`?perf=on`), its own chunk with the frame probe, so a normal visit
 * downloads none of it.
 *
 * Start capture in the menu, resume and play, then pause and Stop: the menu
 * shows the result as one line of JSON, the snapshot line of
 * `docs/direction/mach-ledger.md`, with a Copy button, to paste into an issue
 * from the phone. It opens with the options that were on (#2817,
 * ui/captureOptions). A small REC mark shows while it records; nothing else on
 * screen changes while it does, and paused frames are not counted.
 *
 * `globalThis.__robotechCapture` starts and stops it from a script:
 * `npm run perf -- --capture <file>` takes the same capture on the emulated
 * phone (tools/perf/route.ts).
 */
import { summarizeCapture, type CaptureSnapshot } from '../render/captureSummary';
import { createFrameCapture, type FrameCapture } from '../render/frameCapture';
import type { PerfProbe } from '../render/perfProbe';
import { captureOptions, type BootedOptions } from './captureOptions';
import { runningBuild } from './settings/build';

export interface PerfCaptureOptions {
	readonly probe: PerfProbe;
	/** What the page booted with, for the snapshot's `options`: asked once, as the first capture starts. */
	booted(): BootedOptions;
	/** What is being played, for the snapshot's `scenario`. */
	scenario(): string;
	/** The canvas's drawing size and the renderer's name. */
	renderSize(): { width: number; height: number };
	renderer(): string;
	/** Whether the engine has a GPU timer query: without one, GPU time is `unknown`. */
	gpuTimer(): boolean;
}

/** What a script drives (`npm run perf -- --capture`). */
export interface CaptureDriver {
	start(): void;
	stop(): CaptureSnapshot;
	readonly state: FrameCapture['state'];
}

/** `capture-20261218T0312Z`: the ledger's run id shape, stamped when it stopped. */
export function captureRunId(at: Date): string {
	const iso = at.toISOString();
	return `capture-${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}Z`;
}

function jsHeapMB(): number | 'unknown' {
	const memory = (performance as { memory?: { usedJSHeapSize?: number } }).memory;
	const used = memory?.usedJSHeapSize;
	return typeof used === 'number' && used > 0 ? Math.round(used / 1048576) : 'unknown';
}

export function mountPerfCapture(options: PerfCaptureOptions): FrameCapture {
	const capture = createFrameCapture();
	options.probe.listen(capture.frame);

	// Worked out in `begin`, ahead of the first recorded frame: none of it runs while frames are measured.
	let optionsLine: string | null = null;
	const readOptions = () => (optionsLine ??= captureOptions(options.booted()));

	const summarize = (): CaptureSnapshot => {
		const frames = capture.stop();
		const at = new Date();
		const build = runningBuild();
		const size = options.renderSize();
		const dpr = Math.round(devicePixelRatio * 100) / 100;
		const timer = options.gpuTimer();
		return summarizeCapture(frames, {
			options: readOptions(),
			run: captureRunId(at),
			at: at.toISOString(),
			commit: build.known && build.commit ? build.commit : 'dev',
			// Set by whoever records it in the ledger: david-phone, david-pc.
			device: 'on-device',
			browser: navigator.userAgent,
			profile: `${innerWidth}x${innerHeight} css at DPR ${dpr}, drawn at ${size.width}x${size.height}`,
			renderer: options.renderer(),
			scenario: options.scenario(),
			jsHeapMB: jsHeapMB(),
			notes: `missed frames against 60 Hz vsyncs; GPU timer query ${timer ? 'present' : 'absent'}`
		});
	};

	const pill = document.createElement('div');
	pill.id = 'perf-capture-rec';
	pill.textContent = 'REC';
	pill.setAttribute('aria-hidden', 'true');
	pill.hidden = true;
	document.body.append(pill);

	const begin = () => {
		readOptions();
		options.probe.reset();
		capture.start();
		pill.hidden = false;
	};
	const end = (): CaptureSnapshot => {
		const snapshot = summarize();
		pill.hidden = true;
		return snapshot;
	};

	(globalThis as { __robotechCapture?: CaptureDriver }).__robotechCapture = {
		start: begin,
		stop: end,
		get state() {
			return capture.state;
		}
	};
	// A hidden tab stops drawing: its first frame back spans the time away, not a hitch.
	document.addEventListener('visibilitychange', () => capture.gap());

	mountMenu(capture, begin, end);
	return capture;
}

/** The menu's section: Start / Stop, a status line, and the result with Copy. */
function mountMenu(capture: FrameCapture, begin: () => void, end: () => CaptureSnapshot): void {
	const dialog = document.querySelector<HTMLDialogElement>('#settings');
	// First in the menu's body, above Settings: one tap from pausing, no scrolling on a phone.
	const settings = dialog?.querySelector(
		'.settings-body > section[aria-labelledby="settings-options"]'
	);
	if (!dialog || !settings) return;
	const section = document.createElement('section');
	section.id = 'perf-capture';
	section.setAttribute('aria-labelledby', 'perf-capture-title');
	const title = document.createElement('h3');
	title.id = 'perf-capture-title';
	title.textContent = 'Frame capture';
	const toggle = document.createElement('button');
	toggle.type = 'button';
	toggle.id = 'perf-capture-toggle';
	const status = document.createElement('p');
	status.className = 'settings-about';
	status.id = 'perf-capture-status';
	status.setAttribute('aria-live', 'polite');
	const result = document.createElement('textarea');
	result.id = 'perf-capture-result';
	result.readOnly = true;
	result.rows = 6;
	result.spellcheck = false;
	result.setAttribute('aria-label', 'Capture result, JSON');
	result.hidden = true;
	const copy = document.createElement('button');
	copy.type = 'button';
	copy.id = 'perf-capture-copy';
	copy.textContent = 'Copy result';
	copy.hidden = true;
	section.append(title, toggle, status, result, copy);
	settings.before(section);

	const render = () => {
		const recording = capture.state === 'recording';
		const unread = capture.state === 'done' && result.hidden;
		toggle.textContent = recording || unread ? 'Stop capture' : 'Start capture';
		if (recording)
			status.textContent = `Recording: ${capture.frames} frames, ${capture.seconds.toFixed(1)} s of play. Resume to play on; pause and Stop for the numbers.`;
		else if (unread)
			status.textContent = `Full after ${capture.seconds.toFixed(0)} s: press Stop for the numbers.`;
		else if (result.hidden)
			status.textContent =
				'Start, resume and play, then pause and Stop: p50/p95/p99 frame time, missed frames, hitches.';
	};

	toggle.addEventListener('click', () => {
		if (capture.state === 'recording' || (capture.state === 'done' && result.hidden)) {
			const snapshot = end();
			result.value = JSON.stringify(snapshot);
			result.hidden = copy.hidden = false;
			status.textContent = `${snapshot.frames} frames over ${snapshot.seconds} s: p95 ${snapshot.intervalMs.p95} ms, ${snapshot.missedFrames} missed. Copy it into an issue.`;
		} else {
			result.hidden = copy.hidden = true;
			result.value = '';
			begin();
		}
		render();
	});

	copy.addEventListener('click', () => {
		// The LAN link is plain http, where the clipboard API is missing: select and copy instead.
		result.focus();
		result.select();
		const done = () => (copy.textContent = 'Copied');
		const fallback = () => {
			try {
				if (document.execCommand('copy')) done();
				else copy.textContent = 'Selected: copy it';
			} catch {
				copy.textContent = 'Selected: copy it';
			}
		};
		if (navigator.clipboard && isSecureContext)
			navigator.clipboard.writeText(result.value).then(done, fallback);
		else fallback();
		setTimeout(() => (copy.textContent = 'Copy result'), 2000);
	});

	// The menu opening: the status says how far it has got.
	new MutationObserver(render).observe(dialog, { attributes: true, attributeFilter: ['open'] });
	render();
}
