/**
 * Lazy loader for an audio module (#3721): replaces the repeated `let x = null`,
 * `let xAsked = false`, dynamic `import()`, `warm()` and failure warning blocks
 * in `src/main.ts`. Starts loading at most once (never retries a failed load),
 * runs `onReady` when the module arrives, and logs a warning on failure.
 */
export interface LazySound<T> {
	/** The loaded sound, or null before it lands or if loading failed. */
	readonly current: T | null;
	/** Starts loading once (idempotent) and returns the loaded sound if ready. */
	want(): T | null;
	/** Starts loading once and resolves to the sound, or null if loading failed. */
	load(): Promise<T | null>;
}

export interface LazySoundOptions<T> {
	/** Called once when the module finishes loading (for example, `(s) => s.warm()`). */
	readonly onReady?: (sound: T) => void;
	/** Failure logger; defaults to `console.warn`. */
	readonly warn?: (message: string, error: unknown) => void;
}

export function lazySound<T>(
	loader: () => Promise<T>,
	unavailable: string,
	options?: LazySoundOptions<T>
): LazySound<T> {
	let value: T | null = null;
	let pending: Promise<T | null> | null = null;
	const warn = options?.warn ?? ((message: string, error: unknown) => console.warn(message, error));

	function load(): Promise<T | null> {
		return (pending ??= loader().then(
			(loaded) => {
				value = loaded;
				options?.onReady?.(loaded);
				return loaded;
			},
			(error: unknown) => {
				warn(unavailable, error);
				return null;
			}
		));
	}

	return {
		get current() {
			return value;
		},
		want() {
			if (!pending) void load();
			return value;
		},
		load
	};
}
