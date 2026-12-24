import type { MpClient } from '../../core/net/mp/client';

export const WORLD_MENU_TITLE: string = '';

export function idleLine(_: Pick<MpClient, 'idleWarning' | 'kicked'>): string {
	return '';
}
