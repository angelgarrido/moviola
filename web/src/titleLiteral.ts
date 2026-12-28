// Whether a film's Spanish title is a literal translation of the original («El padrino» for «The
// Godfather») or says something else («La jungla de cristal» for «Die Hard»). Only the second kind makes
// a good title question: a literal one is answered by translating, not by knowing the film. Deterministic
// and offline: a small English→Spanish word list for the words film titles use most, plus cognates
// («princess»/«princesa») and words left as they are («Taxi Driver»). Pure: no DOM, no network.

/** More than this share of the original's words found in the Spanish title, and the title is literal */
const LITERAL_SHARE = 0.5

/** Articles, prepositions and the like, in both languages: they say nothing about the meaning */
const FILLER = new Set([
	'the',
	'a',
	'an',
	'of',
	'and',
	'in',
	'on',
	'to',
	'for',
	'with',
	'at',
	'from',
	'by',
	'or',
	'is',
	'it',
	'my',
	'your',
	'dr',
	'mr',
	'mrs',
	'ms',
	'el',
	'la',
	'los',
	'las',
	'un',
	'una',
	'unos',
	'unas',
	'de',
	'del',
	'y',
	'e',
	'en',
	'al',
	'con',
	'por',
	'para',
	'que',
	'lo',
	'mi',
	'tu',
	'su',
	'o',
])

/**
 * Common words of English film titles and their usual Spanish renderings (accents left out). Not a
 * dictionary: a word missing here can still match as a cognate or as itself.
 */
const WORDS: Record<string, string[]> = {
	alone: ['solo', 'sola', 'solos'],
	airplane: ['avion'],
	angel: ['angel'],
	angels: ['angeles'],
	apes: ['simios'],
	back: ['regreso', 'vuelta'],
	bad: ['malo', 'mala', 'malos'],
	beast: ['bestia'],
	beauty: ['bella', 'belleza'],
	big: ['gran', 'grande'],
	bird: ['pajaro'],
	birds: ['pajaros'],
	black: ['negro', 'negra'],
	blood: ['sangre'],
	blue: ['azul'],
	boy: ['chico', 'nino'],
	boys: ['chicos', 'ninos'],
	bride: ['novia', 'prometida'],
	bridge: ['puente'],
	brother: ['hermano'],
	brothers: ['hermanos'],
	bull: ['toro'],
	cat: ['gato'],
	children: ['ninos', 'hijos'],
	city: ['ciudad'],
	clockwork: ['mecanica'],
	dark: ['oscuro', 'oscura'],
	darkness: ['oscuridad'],
	daughter: ['hija'],
	day: ['dia'],
	days: ['dias'],
	dead: ['muerto', 'muertos', 'muerta'],
	death: ['muerte'],
	devil: ['diablo'],
	die: ['morir', 'muere', 'muerte'],
	dog: ['perro'],
	dogs: ['perros'],
	dream: ['sueno'],
	dreams: ['suenos'],
	empire: ['imperio'],
	eyes: ['ojos'],
	father: ['padre'],
	fellowship: ['comunidad'],
	fight: ['lucha', 'pelea'],
	fire: ['fuego'],
	first: ['primer', 'primera', 'primero'],
	fish: ['pez', 'pescado'],
	friend: ['amigo'],
	friends: ['amigos'],
	future: ['futuro'],
	game: ['juego'],
	games: ['juegos'],
	ghost: ['fantasma'],
	girl: ['chica', 'nina'],
	god: ['dios'],
	godfather: ['padrino'],
	gold: ['oro'],
	good: ['bueno', 'buena', 'buenos'],
	great: ['gran', 'grande'],
	green: ['verde'],
	gun: ['pistola', 'arma'],
	hard: ['duro', 'dura'],
	heart: ['corazon'],
	heaven: ['cielo'],
	hell: ['infierno'],
	home: ['casa', 'hogar'],
	hot: ['caliente'],
	house: ['casa'],
	hunter: ['cazador'],
	ice: ['hielo'],
	island: ['isla'],
	jacket: ['chaqueta'],
	jaws: ['mandibulas'],
	jungle: ['jungla', 'selva'],
	kid: ['nino', 'chico'],
	kill: ['matar'],
	killer: ['asesino'],
	king: ['rey'],
	lambs: ['corderos'],
	last: ['ultimo', 'ultima', 'ultimos'],
	life: ['vida'],
	light: ['luz'],
	little: ['pequeno', 'pequena'],
	lord: ['senor'],
	lost: ['perdido', 'perdida', 'perdidos'],
	love: ['amor'],
	man: ['hombre'],
	men: ['hombres'],
	mind: ['mente'],
	money: ['dinero'],
	moon: ['luna'],
	mother: ['madre'],
	mountain: ['montana'],
	movie: ['pelicula'],
	music: ['musica'],
	new: ['nuevo', 'nueva'],
	night: ['noche'],
	old: ['viejo', 'vieja', 'viejos'],
	one: ['uno', 'una'],
	orange: ['naranja'],
	pirates: ['piratas'],
	planet: ['planeta'],
	princess: ['princesa'],
	prince: ['principe'],
	queen: ['reina'],
	red: ['rojo', 'roja'],
	return: ['regreso', 'retorno', 'vuelve'],
	ring: ['anillo'],
	rings: ['anillos'],
	river: ['rio'],
	road: ['camino', 'carretera'],
	room: ['habitacion', 'cuarto'],
	sea: ['mar'],
	shadow: ['sombra'],
	shining: ['resplandor'],
	ship: ['barco'],
	silence: ['silencio'],
	sky: ['cielo'],
	small: ['pequeno'],
	son: ['hijo'],
	sound: ['sonido'],
	space: ['espacio'],
	star: ['estrella'],
	stars: ['estrellas'],
	story: ['historia'],
	street: ['calle'],
	summer: ['verano'],
	sun: ['sol'],
	three: ['tres'],
	time: ['tiempo'],
	toy: ['juguete', 'juguetes'],
	train: ['tren'],
	two: ['dos'],
	war: ['guerra'],
	wars: ['guerra', 'guerras'],
	water: ['agua'],
	white: ['blanco', 'blanca'],
	wind: ['viento'],
	winter: ['invierno'],
	woman: ['mujer'],
	women: ['mujeres'],
	world: ['mundo'],
	year: ['ano'],
	years: ['anos'],
}

/** Lower case, no accents or punctuation, split in words, without filler */
function words(title: string): string[] {
	return title
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim()
		.split(' ')
		.filter((word) => word && !FILLER.has(word))
}

function editDistance(a: string, b: string): number {
	let previous = Array.from({ length: b.length + 1 }, (_, j) => j)
	for (let i = 1; i <= a.length; i++) {
		const current = [i]
		for (let j = 1; j <= b.length; j++) current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
		previous = current
	}
	return previous[b.length]
}

/**
 * Words that look alike across the two languages: «metal»/«metálica», «princess»/«princesa»,
 * «gladiator»/«gladiador». Short words must match exactly: «die» is not «dice».
 */
function cognates(english: string, spanish: string): boolean {
	if (english === spanish) return true
	if (english.length < 4 || spanish.length < 4) return false
	if (spanish.startsWith(english) || english.startsWith(spanish)) return true
	return editDistance(english, spanish) <= Math.floor(Math.max(english.length, spanish.length) / 4)
}

/** The share of the original title's words, from 0 to 1, that the Spanish title says too */
export function literalness(original: string, spanish: string): number {
	const asked = words(original)
	const said = words(spanish)
	if (!asked.length) return 1
	const found = asked.filter((word) => said.some((other) => (WORDS[word] ?? []).includes(other) || cognates(word, other)))
	return found.length / asked.length
}

/**
 * Whether the Spanish title only translates the original: the same title, the original with a subtitle
 * added («Alien, el octavo pasajero»), or most of its words said in Spanish.
 */
export function isLiteralTitle(original: string, spanish: string): boolean {
	const asked = words(original).join(' ')
	const said = words(spanish).join(' ')
	if (!asked || said === asked || said.startsWith(`${asked} `)) return true
	return literalness(original, spanish) > LITERAL_SHARE
}
