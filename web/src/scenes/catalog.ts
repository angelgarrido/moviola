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
	// La sirenita · Aladdin · Toy Story · Buscando a Nemo · Up
	card(21, 10144, 'Canta de maravilla y se peina con los cubiertos. Quiere tener pies.'),
	card(22, 812, 'La alfombra vuela sola, pero los semáforos son para todos.'),
	card(23, 862, 'Hasta el infinito... o hasta donde llegue el petardo.'),
	card(24, 12, 'Los peces son amigos, no comida. Lo repiten en cada reunión.'),
	card(25, 14160, 'Se muda sin hacer la maleta: la casa entera se va con globos.'),
	// Ratatouille · WALL·E · Frozen · Shrek · Monstruos S.A.
	card(26, 2062, 'El secreto del chef está debajo del gorro, y tiene bigotes.'),
	card(27, 10681, 'Siglos limpiando solo y por fin tiene una cita. Le lleva una planta.'),
	card(28, 109445, 'Lo ha soltado todo, y ahora no hay quien venda un helado.'),
	card(29, 808, 'Sale de su casita del pantano. Se ha terminado el papel.'),
	card(30, 585, 'El que asusta a los niños se ha llevado el susto de su vida.'),
	// 101 dálmatas · Peter Pan · El libro de la selva · Pinocho · Dumbo
	card(31, 12230, 'La señora quiere un abrigo nuevo. Ellos son muchísimos, y con manchas.'),
	card(32, 10693, 'La segunda estrella a la derecha. Su sombra prefiere el autobús.'),
	card(33, 9325, 'Busca lo más vital: un río, una barriga y unos plátanos.'),
	card(34, 10895, 'Ha dicho tantas mentiras que ya tiende ahí la colada.'),
	card(35, 11360, 'Con esas orejas, la pluma era lo de menos.'),
	// Matrix · Forrest Gump · Pulp Fiction · El padrino · El silencio de los corderos
	card(36, 603, 'Si eliges la pastilla roja, aprendes a esquivar aceitunas.'),
	card(37, 13, 'La vida es como una caja de bombones: alguien se los ha comido.'),
	card(38, 680, 'La mujer del jefe quiere bailar, y quiere el trofeo.'),
	card(39, 238, 'Te hará una oferta que no podrás rechazar. El gato, tampoco.'),
	card(40, 274, 'Un doctor muy educado, detrás del cristal. No lo invites a cenar.'),
	// Terminator 2: El juicio final · Alien, el octavo pasajero · Regreso al futuro · Los cazafantasmas · Gremlins
	card(41, 280, 'Prometió que volvería, pero de la fondue no vuelve nadie.'),
	card(42, 348, 'La cena iba bien hasta que los espaguetis salieron solos.'),
	card(43, 105, 'El rayo cae a las diez y cuatro. La multa ya ha caído.'),
	card(44, 620, 'Pensó en algo inofensivo, y salió una golosina gigante.'),
	card(45, 927, 'Nada de darles de comer después de medianoche. Y ya es y cinco.'),
	// Los Goonies · Karate Kid · Rocky · Dirty Dancing · Fiebre del sábado noche
	card(46, 9340, 'El mapa del desván era bueno: el barco pirata sigue ahí.'),
	card(47, 1885, 'Dar cera, pulir cera... y ahora, a la pata coja.'),
	card(48, 1366, 'Entrena subiendo las escaleras. Las mecánicas estaban al lado.'),
	card(49, 88, 'A la niña no la arrincona nadie: mira hasta dónde la suben.'),
	card(50, 11009, 'Traje blanco, dedo al techo y la pista recién encerada.'),
	// Flashdance · Pretty Woman · Love Actually · Solo en casa · Eduardo Manostijeras
	card(51, 535, 'De día suelda y luego baila. La ducha va incluida.'),
	card(52, 114, 'Viene con flores y limusina, y le dan miedo las alturas.'),
	card(53, 508, 'Se declara en la puerta, con carteles. Ha cogido el de la pizza.'),
	card(54, 771, 'La familia se ha ido de viaje y a él le escuece la colonia de papá.'),
	card(55, 162, 'No le des la mano. Para el jardín, en cambio, es el mejor.'),
	// Pesadilla antes de Navidad · Crepúsculo · El resplandor · El exorcista · It
	card(56, 9479, 'El rey de las calabazas quiere repartir regalos. Trae calcetines.'),
	card(57, 8966, 'Al sol no se quema: brilla. El lobo no lo ve tan claro.'),
	card(58, 694, 'Un hotel vacío todo el invierno, y faltan dos para el parchís.'),
	card(59, 9552, 'La niña no se encuentra bien. El puré de guisantes, tampoco.'),
	card(60, 346364, 'En esta alcantarilla regalan globos. Tú no cojas ninguno.'),
	// La máscara · Señora Doubtfire, papá de por vida · Jumanji · Harry Potter y la piedra filosofal · El señor de los anillos: La comunidad del anillo
	card(61, 854, 'Era un soso de banco hasta que se puso algo verde en la cara.'),
	card(62, 788, 'La niñera no es quien dice ser. Tampoco es mascarilla: es la tarta.'),
	card(63, 8844, 'Te toca tirar. Si sale un cinco, los rinocerontes entran en el salón.'),
	card(64, 671, 'Le dijeron que atravesara el muro. Era la otra columna.'),
	card(65, 120, '«¡No puedes pasar!» Al menos, sin pagar el peaje.'),
	// Gladiator (El gladiador) · 300 · Piratas del Caribe: La maldición de la Perla Negra · El gran Lebowski · Trainspotting
	card(66, 98, 'Lo perdió todo y acabó en la arena. Su vida depende de un «me gusta».'),
	card(67, 1271, '«¡Esto es Esparta!» Y eso, el parque de bolas.'),
	card(68, 22, 'Capitán, por favor: «capitán». El barco acaba de aparcar del todo.'),
	card(69, 115, 'Solo quería que le devolvieran la alfombra. Y jugar a los bolos.'),
	card(70, 627, 'El peor váter de Escocia. Y se le ha caído algo dentro.'),
	// Amélie · El laberinto del fauno · Origen · Del revés (Inside Out) · 2001: Una odisea del espacio
	card(71, 194, 'Placeres pequeños de París: romper la costra. Con martillo, hoy.'),
	card(72, 1417, 'No toques las uvas. Duerme, pero lo ve todo con las manos.'),
	card(73, 27205, 'Una siesta dentro de otra siesta. Si la peonza no cae, sigue durmiendo.'),
	card(74, 150540, 'Cinco vocecitas en la cabeza y un solo mando para todas.'),
	card(75, 62, 'El amanecer de la humanidad: alguien ha inventado la nevera.'),
	// El planeta de los simios · Encuentros en la tercera fase · Independence Day · Men in Black (Hombres de negro) · El show de Truman
	card(76, 871, 'Creía estar muy lejos de casa. Ella lleva siglos tomando el sol.'),
	card(77, 840, 'Este puré significa algo. Cinco notas y vienen a buscarlo.'),
	card(78, 602, 'Han venido de muy lejos, y justo el cuatro de julio, a la casa blanca.'),
	card(79, 607, 'Mirad aquí, por favor. No habéis visto a ningún marciano.'),
	card(80, 37165, 'Navegó hasta el horizonte y le rascó la pintura.'),
	// Atrapado en el tiempo · El sexto sentido · Joker · La La Land (La ciudad de las estrellas) · Spider-Man
	card(81, 137, 'Suena la misma canción de ayer. Y de anteayer. Y el roedor sigue ahí'),
	card(82, 745, 'Un niño ve a gente que no debería estar. Y han cogido número'),
	card(83, 475557, 'Unas escaleras, una cara pintada y un baile que nadie ha pedido'),
	card(84, 313369, 'Zapatos de claqué, un vestido amarillo y nadie se acuerda de dónde aparcó'),
	card(85, 557, 'Un beso boca abajo bajo la lluvia. Se le cae todo de los bolsillos'),
	// Superman · Mad Max: Furia en la carretera · Speed (Máxima potencia) · Thelma & Louise · La tentación vive arriba
	card(86, 1924, 'Se cambia de ropa en una cabina y hay cola para llamar'),
	card(87, 76341, 'Atasco en el desierto, pero con guitarrista en llamas'),
	card(88, 1637, 'Un autobús que no puede frenar, y alguien ha pedido parada'),
	card(89, 1541, 'Dos amigas, un descapotable y un navegador que ya no sabe qué decir'),
	card(90, 10653, 'Una rejilla del metro, mucho aire y un vestido blanco con vida propia'),
	// Desayuno con diamantes · Los pájaros · El gran dictador · Náufrago · Coco
	card(91, 164, 'Gafas de sol, collar de perlas y un cruasán frente al escaparate'),
	card(92, 571, 'Todo empezó con una patata frita. Ahora quieren el kétchup'),
	card(93, 914, 'Baila con el mundo entero, hasta que alguien trae un alfiler'),
	card(94, 8358, 'Su mejor amigo es redondo y nunca le da la razón'),
	card(95, 354912, 'Un puente de pétalos, una guitarra prestada y la familia en los huesos'),
	// Mi vecino Totoro · El club de los poetas muertos · Jungla de cristal · Sonrisas y lágrimas · El doctor Frankenstein
	card(96, 8392, 'Llueve, el autobús no llega y el de al lado ocupa toda la parada'),
	card(97, 207, 'El profe se sube a la mesa. ¿Por los versos o por el ratón?'),
	card(98, 562, 'Fiesta de Navidad en la oficina, y él gateando por el conducto del aire'),
	card(99, 15121, 'Canta en la montaña con los brazos abiertos. Las cabras hacen los coros'),
	card(100, 3035, 'Un rayo, un laboratorio y alguien que pide cinco minutos más'),
]

/** The scenes by their film, as the engine asks for them (`Deps.scenes`) */
export const SCENES: ReadonlyMap<number, SceneCard> = new Map(SCENE_CARDS.map((one) => [one.film, one]))

/** Demo mode has made-up films, numbered from 1: each plays one of the scenes, in order */
export const demoScenes = (films: number): ReadonlyMap<number, SceneCard> => new Map(Array.from({ length: films }, (_, i) => [i + 1, SCENE_CARDS[i % SCENE_CARDS.length]]))
