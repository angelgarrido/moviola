// The line a long bank script prints after each film, so a run of minutes or hours isn't silent until its end

/** «[12/475, 2%] 463 left, about 1 h 56 min more, ends about 11:56», estimated from the pace so far */
export function progressLine(done: number, total: number, elapsedMs: number, at: Date): string {
	const left = total - done
	const percent = Math.floor((done / total) * 100)
	if (left <= 0) return `[${done}/${total}, 100%] done`
	const remainingMs = (elapsedMs / done) * left
	const minutes = Math.round(remainingMs / 60_000)
	const more = minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`
	const ends = new Date(at.getTime() + remainingMs).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
	return `[${done}/${total}, ${percent}%] ${left} left, about ${more} more, ends about ${ends}`
}
