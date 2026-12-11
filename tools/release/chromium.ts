// One way to start headless Chromium for every Playwright tool (#873).
//
// On David's PC and in GitHub CI, Playwright's own browser is installed and
// this launches it exactly as `chromium.launch({ args: CHROMIUM_ARGS })` did.
// A claude.ai/code cloud container ships its own Chromium under
// /opt/pw-browsers, often a different revision from the one the pinned
// Playwright wants; set CHROMIUM_PATH to force a browser, or leave it unset and
// the newest one there is used when Playwright's own is missing.
import { existsSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';
import { chromium, type Browser, type LaunchOptions } from 'playwright';

/** Chromium no longer falls back to software WebGL by itself. */
export const CHROMIUM_ARGS = [
	'--use-gl=angle',
	'--use-angle=swiftshader-webgl',
	'--enable-unsafe-swiftshader'
];

export const CONTAINER_BROWSERS = '/opt/pw-browsers';

/** Where the chrome binary sits inside a Playwright chromium-<rev> folder, newest layout first. */
const BINARIES = [
	['chrome-linux64', 'chrome'],
	['chrome-linux-arm64', 'chrome'],
	['chrome-linux', 'chrome']
];

export interface ChromiumPathInput {
	/** `process.env.CHROMIUM_PATH`. */
	envPath: string | undefined;
	/** Whether Playwright's own browser (`chromium.executablePath()`) exists. */
	bundledExists: boolean;
	/** Folder names under CONTAINER_BROWSERS, or [] when it does not exist. */
	containerDirs: readonly string[];
	exists: (path: string) => boolean;
}

/** `chromium` sorts below `chromium-<rev>`; other folders (headless shell, ffmpeg) are not candidates. */
function revision(dir: string): number | undefined {
	if (dir === 'chromium') return 0;
	const m = /^chromium-(\d+)$/.exec(dir);
	return m ? Number(m[1]) : undefined;
}

/**
 * The executablePath to launch with, or undefined to let Playwright choose its
 * own browser as it always has.
 */
export function chooseChromiumPath(input: ChromiumPathInput): string | undefined {
	if (input.envPath) return input.envPath;
	if (input.bundledExists) return undefined;
	const dirs = input.containerDirs
		.map((dir) => ({ dir, rev: revision(dir) }))
		.filter((d): d is { dir: string; rev: number } => d.rev !== undefined)
		.sort((a, b) => b.rev - a.rev);
	for (const { dir } of dirs) {
		for (const parts of BINARIES) {
			const path = posix.join(CONTAINER_BROWSERS, dir, ...parts);
			if (input.exists(path)) return path;
		}
	}
	return undefined;
}

function listDir(dir: string): string[] {
	try {
		return readdirSync(dir);
	} catch {
		return [];
	}
}

export function chromiumPath(): string | undefined {
	return chooseChromiumPath({
		envPath: process.env['CHROMIUM_PATH'] || undefined,
		bundledExists: existsSync(chromium.executablePath()),
		containerDirs: process.platform === 'linux' ? listDir(CONTAINER_BROWSERS) : [],
		exists: existsSync
	});
}

/** `chromium.launch` with the software-WebGL args and, where needed, a container's own browser. */
export function launchChromium(opts: LaunchOptions = {}): Promise<Browser> {
	const executablePath = chromiumPath();
	return chromium.launch({
		args: CHROMIUM_ARGS,
		...(executablePath ? { executablePath } : {}),
		...opts
	});
}
