// Identidad de los equipos: color, personaje y un nombre gracioso por defecto (se puede cambiar).
import { CHARACTERS } from './characters'

/**
 * Blue and orange first. No red and no gold: red is a wrong answer and gold a right one, so a team in
 * either colour read as a verdict. The green is a teal, away from the green of points won.
 */
export const TEAM_COLORS = ['#4da3ff', '#ff8c42', '#2ec4b6', '#b57bff', '#ff7ac6', '#a3d94a']
/** Personajes disponibles (ver `characters.ts`) */
export const AVATARS: string[] = [...CHARACTERS]

const FUNNY_NAMES = [
	'Palomiteros Anónimos',
	'Los Spoilers',
	'Butaca Rota',
	'Los del Fondo',
	'Corten y Peguen',
	'Sin Subtítulos',
	'Los Extras',
	'Tomas Falsas',
	'Final Alternativo',
	'Los Cameos',
	'Versión Extendida',
	'Doblaje Dudoso',
	'Los Créditos Finales',
	'Plano Secuencia',
	'Fundido a Negro',
	'Los Figurantes',
	'Fila Cero',
	'Sesión Golfa',
	'Efectos Especiales',
	'Los Tráilers Engañosos',
	'Guion Perdido',
	'Los Sin Entrada',
	'Nachos con Queso',
	'Los Rebobinados',
]

export function pickUnused<T>(all: T[], used: T[], random: () => number): T {
	const free = all.filter((item) => !used.includes(item))
	const from = free.length ? free : all
	return from[Math.floor(random() * from.length)]
}

export const funnyName = (used: string[], random: () => number) => pickUnused(FUNNY_NAMES, used, random)
export const freshAvatar = (used: string[], random: () => number) => pickUnused(AVATARS, used, random)
