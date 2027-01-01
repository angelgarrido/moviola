// «Escenas de sofá»: which film each drawn scene plays. Pure: the engine and the tests read it without a browser.

export interface SceneCard {
	/** The scene's number, as in `drawings/` */
	scene: number
	/** The TMDB id of its film */
	film: number
	/** The caption of the last level: a joke that helps, and never a word of the title */
	hint: string
}

const card = (scene: number, film: number, hint: string): SceneCard => ({ scene, film, hint })

export const SCENE_CARDS: SceneCard[] = [
	// El rey león · Titanic · En busca del arca perdida · Misión: Imposible · Ghost
	card(1, 8587, 'Ha nacido el heredero. Quien tiene el mando, manda en toda la sabana.'),
	card(2, 597, 'Con ocho brazos nadie se cae por la borda. El iceberg, silbando.'),
	card(3, 85, 'Ha robado la mazorca de oro y las palomitas la quieren de vuelta.'),
	card(4, 954, 'Robar las palomitas colgado de un cable y sin despertar a nadie.'),
	card(5, 251, 'Amor, barro y una canción. El jarrón es quien peor lo pasa.'),
	// E.T. · Tiburón · Parque Jurásico · El Imperio contraataca · Psicosis
	card(6, 601, 'Pedalea él, que tiene prisa por llamar a su casa.'),
	card(7, 578, 'Nadie quiere bañarse con él, y eso que ha traído el flotador.'),
	card(8, 329, 'Solo era un momento en el baño. La valla eléctrica, sin luz.'),
	card(9, 1891, '«Que sí, que soy tu padre. Mira, aquí sales de bebé.»'),
	card(10, 539, 'Solo venía a frotarle la espalda. En este motel cuidan al cliente.'),
	// King Kong · Cantando bajo la lluvia · El mago de Oz · Mary Poppins · Casablanca
	card(11, 244, 'Ha subido a lo más alto de Nueva York porque abajo no había cobertura.'),
	card(12, 872, 'Está tan enamorado que el chaparrón le da igual. Hasta se enjabona.'),
	card(13, 630, 'Uno quiere un cerebro, otro un corazón y otro valor. El mapa, nadie.'),
	card(14, 433, 'La niñera llega volando, con media casa en el bolso.'),
	card(15, 289, 'Siempre les quedará París. Las maletas, en cambio, no caben.'),
	// Lo que el viento se llevó · La dama y el vagabundo · Blancanieves · La Cenicienta · La bella y la bestia
	card(16, 770, 'Jura que jamás volverá a pasar hambre. Con un rábano, ya veremos.'),
	card(17, 10340, 'El último espagueti, a medias. A ver quién suelta primero.'),
	card(18, 408, 'La manzana le ha sentado fatal. Suerte que no vive sola.'),
	card(19, 11224, 'El zapato le vale. Ahora faltan otros siete.'),
	card(20, 10020, 'Ella baila de maravilla. Él solo intenta no pisarla con las pezuñas.'),
]

/** The scenes by their film, as the engine asks for them (`Deps.scenes`) */
export const SCENES: ReadonlyMap<number, SceneCard> = new Map(SCENE_CARDS.map((one) => [one.film, one]))

/** Demo mode has made-up films, numbered from 1: each plays one of the scenes, in order */
export const demoScenes = (films: number): ReadonlyMap<number, SceneCard> => new Map(Array.from({ length: films }, (_, i) => [i + 1, SCENE_CARDS[i % SCENE_CARDS.length]]))
