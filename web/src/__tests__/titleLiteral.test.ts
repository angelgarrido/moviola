import { describe, expect, it } from 'vitest'
import { isLiteralTitle, literalness } from '../titleLiteral'

describe('telling a literal Spanish title from one that changed the meaning', () => {
	it.each([
		['Full Metal Jacket', 'La chaqueta metálica'],
		['The Shining', 'El resplandor'],
		['Home Alone', 'Solo en casa'],
		['Annie Hall', 'Annie Hall'],
		['The Godfather', 'El padrino'],
		['The Silence of the Lambs', 'El silencio de los corderos'],
		['Back to the Future', 'Regreso al futuro'],
		['Alien', 'Alien, el octavo pasajero'],
		['Rocky', 'Rocky'],
		['The Lord of the Rings: The Fellowship of the Ring', 'El señor de los anillos: La comunidad del anillo'],
		['Apocalypse Now', 'Apocalypse Now'],
		['Taxi Driver', 'Taxi Driver'],
		['Beauty and the Beast', 'La bella y la bestia'],
		['A Clockwork Orange', 'La naranja mecánica'],
		['Gladiator', 'Gladiator (El gladiador)'],
		['The Princess Bride', 'La princesa prometida'],
	])('«%s» → «%s» is literal', (original, spanish) => {
		expect(isLiteralTitle(original, spanish)).toBe(true)
	})

	it.each([
		['Ice Princess', 'Soñando, soñando… triunfé patinando'],
		['Airplane!', '¡Aterriza como puedas!'],
		['Die Hard', 'La jungla de cristal'],
		['Dr. Strangelove or: How I Learned to Stop Worrying and Love the Bomb', '¿Teléfono rojo? Volamos hacia Moscú'],
		['Eternal Sunshine of the Spotless Mind', '¡Olvídate de mí!'],
		['The Sound of Music', 'Sonrisas y lágrimas'],
		['Some Like It Hot', 'Con faldas y a lo loco'],
		['Jaws', 'Tiburón'],
		['The Naked Gun', '¡Agárralo como puedas!'],
		['Point Break', 'Le llaman Bodhi'],
		['Weekend at Bernie’s', 'Este muerto está muy vivo'],
	])('«%s» → «%s» changed the meaning', (original, spanish) => {
		expect(isLiteralTitle(original, spanish)).toBe(false)
	})

	it('scores how much of the original the Spanish title says, from 0 to 1', () => {
		expect(literalness('Home Alone', 'Solo en casa')).toBe(1)
		expect(literalness('Full Metal Jacket', 'La chaqueta metálica')).toBeCloseTo(2 / 3)
		expect(literalness('Die Hard', 'La jungla de cristal')).toBe(0)
	})
})
