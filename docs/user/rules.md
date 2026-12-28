# Reglas

## Empezar rápido

1. Abrid Moviola en la tele y pulsad «Crear partida». La primera vez pide el código de anfitrión.
2. Elegid los ajustes y pasad a los equipos.
3. Escanead el QR con el móvil y elegid equipo.
4. Pulsad «Empezar». ¿La sabéis? «¡Lo sé!» y decidla en voz alta.

## Reglas completas

### Sala de espera y partida

- «¿Cómo se juega?», en la portada de la tele y en la sala de espera, abre seis páginas que explican el juego en un minuto. Se pasan con «Siguiente» o las flechas del mando, y se cierran con «Cerrar», «¡A jugar!» en la última o el botón de volver. Nunca se abre sola, ni siquiera en una partida nueva.
- En la tele, todo se maneja con el mando a distancia: las flechas pasan de un botón al más cercano en esa dirección y «OK» lo pulsa. Cada pantalla empieza con el botón principal ya marcado («Crear partida», «Siguiente», «Empezar»). Los ajustes son botones, no listas desplegables.
- La sala de espera va en dos pasos: primero los ajustes de la partida y después los equipos, con el QR para unirse.
- Para unirse, se escanea el QR o se escribe en el móvil el código completo que enseña la tele (por ejemplo, «BCDFG-K7MPQX»). El código cambia cada pocos minutos, y el código de sala solo ya no basta. Un móvil que ya está dentro sigue en la partida aunque recargue la página. El QR y el código solo salen en la sala de espera.
- Desde el móvil se elige equipo o mirar, y se puede añadir un equipo más. Cada mando puede cambiar el nombre de su equipo antes de empezar. Si alguien se equivoca de equipo, en la sala de espera basta con tocar el equipo correcto en su móvil; durante la partida está «Cambiar de equipo» arriba.
- Durante la partida, el móvil de un equipo es solo un mando y cabe en una pantalla sin desplazarse: arriba el equipo que juega, los marcadores en una fila y los botones abajo. Si sobra sitio, también enseña el fotograma o la prueba; si no, eso se queda solo en la tele. El botón «i» de arriba enseña lo que no cabe: la sala, los ajustes de la partida, la conexión y la versión. En la línea de tiempo, «No lo sé» va encima de la línea y «Colocar aquí» debajo; si la línea es larga, se desplaza dentro de su caja.
- Entre turnos, «Siguiente turno» (al final de cada película) y «¡Acción!» (en la claqueta) se pulsan solos a los 3 segundos, porque todos miran la tele y no el móvil. Si un equipo no está listo, cualquier mando (o la tele) pulsa «¡Esperad!»: la cuenta se para y el juego espera a que se pulse el botón.
- Durante la partida, la pantalla tiene «Terminar partida» junto a «Silenciar» y «Pantalla completa»: pide confirmación y vuelve a la sala de espera con los mismos equipos y mandos. Se pierden los puntos de esa partida.
- Al acabar la partida, cualquier mando puede pulsar «Jugar otra» (mismos equipos y ajustes) o «Cambiar equipos o ajustes», igual que desde la pantalla.
- Si la tele enseña una versión antigua: tras un despliegue, la portada tiene el botón «Recargar la última versión»: vacía lo que el navegador tenga guardado y vuelve a pedir la página y sus archivos. El botón sale en todos los stages menos en `prod`. Al lado sale la fecha de la versión cargada, para comparar dos dispositivos de un vistazo.
- Abajo, en todas las pantallas, sale la versión del juego: la etiqueta en `prod` (por ejemplo «v1.0.0 · 27 dic, 14:52») y el commit en `dev`. Si la tele y un móvil enseñan versiones distintas, uno de los dos tiene una copia antigua.

- Ronda relámpago (en la sala de espera, «Ronda relámpago: Sí / No», también en solitario; con «Sí», cada 2 rondas o cada 3): 5 preguntas rápidas de opción A, B, C o D sobre las películas que ya han salido en la partida (año, cuál se estrenó antes, título original, cómo se tituló en España, a quién da vida un actor, quién da vida a un personaje, quién sale en una foto, de qué película es un fotograma, cuál recaudó más, cuál tiene mejor nota en TMDB, cuál NO es de un director) y algunas del banco de preguntas, como curiosidades y frases célebres («¿De qué película es esta frase?»: la tele enseña la frase como se oyó en el doblaje y, debajo, la original; las opciones son títulos de películas de la partida). Los dos equipos responden a la vez en el móvil, con 15 segundos por pregunta; cada acierto vale 1 punto; el equipo con más aciertos gana 1 punto más, y el equipo más rápido de la ronda (entre los que aciertan alguna; una pregunta sin responder cuenta como el tiempo entero) gana otro. Si hay empate, ese punto no es para nadie. Ninguna pregunta se repite en la partida: ni la misma pregunta dos veces, ni dos del mismo tipo sobre la misma película (por ejemplo, dos de «¿en qué año se estrenó?» de una película, aunque una venga del banco).
  - Las preguntas se reparten entre las películas que han salido: ninguna película tiene más de 5 ÷ (películas vistas, redondeando hacia arriba) preguntas en una ronda mientras haya otras de las que preguntar, y lo mismo con las personas (un actor o un director). Las del banco cuentan también: primero una por película.
  - Después de cada respuesta, y en el resumen, el móvil enseña «Siguiente» (o «Ver resumen», «Seguir jugando») con una barra que se llena: cualquier equipo lo pulsa para seguir ya, y si nadie lo pulsa, la ronda sigue sola al llenarse (3 segundos; 5 tras una pregunta del banco). Igual en solitario.
  - Mientras se responde nadie ve qué ha elegido otro equipo. Cuando se acaba el tiempo o han respondido todos, la tele enseña el personaje de cada equipo sobre la opción que eligió, uno a uno; un momento después la buena se pone en verde y las demás en gris. El móvil enseña lo mismo en pequeño, con la opción de su equipo marcada.
  - Cuando la pregunta es sobre una película, su título y su cartel salen encima, salvo si la película es la respuesta («¿Cómo se tituló en España…?», «¿De qué película es este fotograma?»). La foto del actor y el fotograma se ven en grande en la tele y en pequeño en el móvil. El fotograma nunca es el que salió en el turno de esa película. En «¿Quién sale en esta foto?» los cuatro nombres son del reparto de la misma película. «¿Cuál recaudó más?» solo usa películas con taquilla conocida, y «¿Cuál tiene mejor nota en TMDB?» solo películas con al menos 500 votos. En «¿Cuál NO es de…?» salen tres películas del director (de la partida o de las más conocidas de su filmografía) y una de la partida que no es suya, que es la respuesta.
  - Algunas preguntas de la ronda (hasta 2 de las 5) salen del banco de preguntas: curiosidades sobre una película que ya ha salido, con su título y su cartel encima. Pueden ser de A, B, C o D, de «Verdadero» o «Falso», o de «¿Cuál es la mentira?» (A, B o C: dos verdades y una mentira). Cuando la respuesta es un año o una cifra (dinero, cuántos, cuánto dura), salen cuatro opciones cercanas y la buena puede ser la más baja, la más alta o una de en medio. Nunca hay que escribir la respuesta. Se puntúan igual que las demás.
  - Después de cada pregunta del banco, cada móvil puede votar «¿Qué tal la pregunta?»: 👍 Bien, ⚠️ Incorrecta o 👎 Floja. Un voto por móvil y pregunta (se puede cambiar hasta que salga la siguiente), y al final de la ronda se pueden volver a votar todas. Como en la ronda va rápido, en «Resultados», al acabar la partida, salen todas las preguntas del banco que se han jugado con su respuesta correcta: cada móvil las vota con calma, y la tele muestra cuántos votos lleva cada opción, sin decir quién ha votado qué. Ahí el voto también se puede cambiar, hasta empezar otra partida o volver a los ajustes; vale el último de cada móvil, así que nada cuenta dos veces. Las preguntas generadas no se votan. Los votos son anónimos y deciden qué preguntas vuelven a salir; una que varios marcan como incorrecta deja de salir.

### Adivinar la película

- La respuesta se dice en voz alta por defecto; escribir el título es la alternativa. En voz alta, el equipo que lo sabe pulsa «¡Lo sé!» y lo dice; después un rival pulsa «Destapar», el título sale en la pantalla y ese rival decide si acertó. Nadie juzga su propia respuesta. Si ningún rival tiene mando, los botones salen en la pantalla.
- Tiempo para responder (en la sala de espera: 20, 30 o 45 segundos, o sin límite; 30 por defecto): si el equipo no responde a tiempo, cuenta como «No lo sé» y pasa el rebote. El equipo del rebote y el que roba tienen la mitad; si se les acaba, el rebote es «Paso» y el robo cuenta como fallido. «¡Lo sé!» para el reloj, y la moviola lo detiene mientras se ve. El póster oculto tiene sus propios 15 segundos. Colocar en la línea de tiempo también tiene ese tiempo (la mitad en un rebote de línea); si se acaba, cuenta como «No lo sé» al colocar.
- «No lo sé» nunca resta. Fallar sí: −1 al fallar la película (escribiendo, solo si fallan los dos intentos), −1 al colocar en un hueco equivocado y −3 en un robo fallido.
- Dificultad del fotograma (en la sala de espera): «Recorte ampliado», por defecto, enseña primero un trozo ampliado del fotograma, y «Abrir plano» lo enseña entero; «Fotograma completo» lo enseña entero desde el principio.
- Dos intentos para decir la película: 3 puntos a la primera vista, 2 con el plano abierto, 1 tras la moviola. Otra película de la misma saga asegura 1 punto. También para el equipo del rebote y para el que roba: si dicen (o escriben) otra de la saga se llevan ese punto y no la penalización.
- En cuanto se acaba la adivinanza (se acierte o no), la pantalla muestra el título para que todos sepan qué película era; el año sigue oculto hasta el final, porque es lo que se coloca.
- Título original: cuando TMDB lo da y es distinto del título en español, sale en pequeño debajo del título al destapar la respuesta y al final del turno, y también en la lista al escribir el título.
- «Destapar», «Acertó» y «Falló» tardan un segundo y medio en aceptar el toque desde que aparecen, para que nadie destape sin querer al ir a pulsar «¡Robo!» justo cuando roba otro equipo.

### Pruebas

- Pruebas: además del fotograma, el turno puede ser de póster oculto, reparto, personajes, sinopsis, banda sonora o emojis. En la sala de espera se elige cuáles entran y en cada turno sale una al azar, con más peso para unas que para otras: fotograma 4, póster oculto 2, banda sonora 2, emojis 2, sinopsis 1, reparto 1 y personajes 1 (con todas elegidas, más o menos un 31 % el fotograma, un 15 % cada una de póster, banda sonora y emojis, y un 8 % cada una de las otras tres). Valen lo mismo: 3 puntos sin ayuda, 2 con «Más pista» y 1 con «Última pista». Si la película no tiene material para una prueba, sale otra o el fotograma. La tele recuerda qué pruebas se eligieron la última vez; una prueba nueva, que aún no existía entonces, entra marcada.
  - Póster oculto, contra reloj: el cartel sin texto se va descubriendo solo durante 15 segundos (desenfoque, píxeles, casillas que se levantan o un foco que se mueve; cambia cada turno). El descubrimiento va al ritmo del reloj: se nota desde el primer segundo y el cartel queda entero un poco antes de que se acabe el tiempo. Vale 3 los primeros 5 segundos, después 2 y después 1; no tiene «Más pista» ni «Última pista». «¡Lo sé! ¡Para!» (o «¡Para!» si se escribe) y el robo paran el reloj y fijan lo que vale. Después de pararlo, ya no se puede robar. Si se acaba el tiempo, cuenta como «No lo sé». El reloj espera a que se abra el telón.
  - Reparto: primero tres secundarios, después dos más y al final el protagonista. Si solo ponen la voz (películas de animación o papeles de voz), la foto lleva la marca «Voz».
  - Personajes: primero dos personajes secundarios; después los géneros y quién la dirige (nunca la década, que daría pistas para la línea de tiempo), y al final el personaje protagonista. Se saltan los vacíos y los que hacen de sí mismos.
  - Sinopsis: la primera frase; después entera, y al final los géneros y el protagonista. El título se tapa en los textos.
  - Banda sonora: la tele pone 30 segundos de la música de la película (nunca una canción que se llame como ella). Con «Más pista» vuelve a sonar y sale quién firma la música (o los géneros, si no se sabe); con «Última pista», además, los dos protagonistas. Nunca el año ni el título. Solo suena en la tele, no en los móviles. Mientras suena no hay tic-tac del reloj, para no taparla; la barra del tiempo sí sale. Si no se encuentra la música de esa película, el turno es de otra prueba. Ya no forma parte de la ronda relámpago.
  - Emojis: la tele enseña el argumento de la película contado con 3 a 6 emojis, y se adivina en voz alta como cualquier turno. Con «Más pista» salen los géneros; con «Última pista», además, el protagonista. Nunca el año ni el título, y los emojis nunca dibujan el título tal cual (🦈 solo para «Tiburón» no vale; 🦈🩸🏖️👥 sí). Si la película aún no tiene emojis en el banco, el turno es de otra prueba. No sale en la ronda relámpago.

### Línea del tiempo

- Línea de tiempo: +2 si la colocas en el hueco correcto por año, y te la quedas; −1 si el hueco es otro; «No lo sé» no suma ni resta. En el móvil se toca un hueco para elegirlo, la pantalla lo enseña a todos para que se pueda discutir y «Colocar aquí» lo confirma.

### Rebotes y robos

- Rebote de película: si el equipo dice «No lo sé» o falla escribiendo, el siguiente tiene un intento por 2 puntos; fallarlo resta 1. Con el título ya destapado no hay rebote.
- Rebote de línea: si la coloca mal o dice «No lo sé», el siguiente puede colocarla en la suya (+2 y se la queda; fallar no resta).
- Un rebote, de película o de línea, va a un solo equipo y una sola vez. Con dos equipos pasa solo al otro. Con tres o más hay que pedirlo: sale el botón «¡Rebote!» y se lo lleva el primero que lo pulse; si nadie lo pulsa en 10 segundos, no hay rebote.
- Robo: mientras otro equipo adivina, cualquiera puede pulsar ¡Robo! (2 por equipo y partida). Si acierta se lleva los puntos de la película y la coloca en su línea; cada fallo, de película o de línea, le resta 3. Durante un robo siguen valiendo los rebotes.

### Modo solitario

- En el paso de los equipos, «Modo solitario» deja un solo equipo: juegas tú solo, con un móvil de mando y la tele de pantalla.
- Se juega igual, con el mismo número de rondas y los mismos puntos, pero sin rivales: no hay robos ni rebotes. Si fallas o dices «No lo sé», no se la lleva nadie y pasas a colocarla en tu línea.
- En voz alta, tú pulsas «¡Lo sé!», la dices, la destapas y dices con sinceridad si acertaste. Si prefieres que lo juzgue el juego, elige escribir el título en los ajustes.
- Ronda relámpago en solitario: cada acierto vale 1 punto y no hay puntos por más aciertos ni por ser el más rápido; acertar las 5 («¡pleno!») vale 1 punto más.
- Al acabar, la tele enseña tu récord en esa pantalla y avisa si lo has batido («¡Nuevo récord!»). Se guarda en el navegador de la tele.

### Películas

- Películas: cada categoría saca las suyas de las más votadas en TMDB, a elegir entre «Muy conocidas» (unas 300), «Conocidas» (unas 1.000, por defecto) y «Para cinéfilos» (unas 3.000). Con «Sin cortos», activado por defecto, se dejan fuera las películas de menos de 30 minutos.
- Una película por saga: en una partida no salen en los turnos dos películas de la misma colección de TMDB (por ejemplo, dos de «Jungla de cristal») mientras queden otras.
- Sin repeticiones: la pantalla recuerda las películas ya jugadas y no las repite mientras queden otras en las categorías elegidas. «Olvidar películas jugadas», en la sala de espera, empieza de cero. Las listas de películas de TMDB también se guardan en la pantalla durante 30 días, así que repetir categorías apenas hace peticiones.
