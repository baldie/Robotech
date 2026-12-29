/** Which voice the Invid have (#3433): apart from the voices themselves, which load only when one is picked. */
export const INVID_VOICE_NAMES = ['crab', 'walker', 'hive'] as const;
export type InvidVoice = (typeof INVID_VOICE_NAMES)[number];

/** `?invidvoice=crab|walker|hive`; null, today's sounds, for anything else. */
export function pickInvidVoice(search: string): InvidVoice | null {
	const raw = new URLSearchParams(search).get('invidvoice')?.trim().toLowerCase();
	return INVID_VOICE_NAMES.find((v) => v === raw) ?? null;
}
