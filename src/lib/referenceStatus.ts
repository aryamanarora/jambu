/**
 * How much of a source is in Jambu. The note says “Yes”, “Partial” or “No”, or describes in a
 * sentence what was taken: “Whole dictionary, pp. 1–940: …”, “Word list only, pp. 267–269: …”,
 * or “Auxiliary bibliography only” and “Reported authority only” for works that others cite.
 */
export function referenceProgress(progress: string | null): 'ok' | 'warn' | 'bad' {
	const note = progress?.trim() ?? '';
	if (!note || /^(no|not|auxiliary|reported)\b/i.test(note)) return 'bad';
	return /^(yes|complete|full|((the|this) )?(whole|entire)|all|every|everything)\b/i.test(note) ? 'ok' : 'warn';
}

export function unetymologisedPercent(total: number, unetymologised: number): string {
	return total ? `${((unetymologised / total) * 100).toFixed(1)}%` : '—';
}
