# Empezar a desarrollar

Moviola es una app de [SST](https://sst.dev): `web/` (Vite + TypeScript, sin framework), `functions/` (API y autorizador de IoT) y `sst.config.ts`. Las reglas de trabajo están en [`CLAUDE.md`](../../CLAUDE.md).

## Cómo está montado

| Parte | Dónde | Qué hace |
| --- | --- | --- |
| Web | `web/` (Vite + TypeScript, sin framework) | Pantalla, mando y espectador. El motor del juego (`src/game.ts`) solo corre en la pantalla |
| API | `functions/src/api.ts` (Lambda con Function URL) | Crear sala, unirse y proxy de TMDB con la clave en el servidor |
| Tiempo real | `sst.aws.Realtime` (IoT Core, MQTT por WebSocket) | La pantalla publica el estado; los mandos publican órdenes |
| Autorizador | `functions/src/authorizer.ts` | Valida el token de sala y concede los temas según el papel |

No hay base de datos: el backend firma tokens de sala (`sala + papel + caducidad`) y la partida vive en el navegador de la pantalla.

Temas por sala, bajo `moviola/{stage}`:

- `{sala}/state`: lo publica solo la pantalla, lo leen todos.
- `{sala}/cmd`: lo publican los mandos, lo lee solo la pantalla.

## Probar en local sin AWS

```bash
npm run demo   # http://localhost:5173/?demo
```

El modo demostración usa películas inventadas y un canal entre pestañas del mismo navegador: crea la partida en una pestaña y abre el enlace de unirse en otra. El título de «Dibújala» y «Mímica» viaja cifrado con Web Crypto, que el navegador solo da en `https://` o `localhost`: abre la demo en `localhost`, no por la IP de la red local, o quien dibuja no verá el título.

```bash
npm test          # motor del juego, tokens y permisos
npm run typecheck
npm run format    # formatea todo con Biome
npm run check     # comprueba formato y lint, como en CI
```

La página de administración del banco de preguntas también tiene demostración: `http://localhost:5173/admin?demo` (acepta cualquier código y usa unas preguntas inventadas). En un stage desplegado está en `/admin` y pide el código de anfitrión y `SecretAdminKey`.

Al hacer commit, un gancho de Husky comprueba con Biome los ficheros preparados y para el commit si no están formateados: ejecuta `npm run format` y vuelve a añadirlos.

## Desplegar

Perfil `moviola-temp`, región `eu-west-3`. Dominio: `moviola.agp.cat` en `prod` y `{stage}.moviola.agp.cat` en el resto.

Se despliega desde GitHub Actions (`.github/workflows/deploy.yml`):

- **`dev`:** cada vez que se fusiona un PR en `main`.
- **`prod`:** al subir una etiqueta de versión, por ejemplo `git tag v1.0.0 && git push origin v1.0.0`.

Antes, el flujo vuelve a pasar los tests. GitHub no guarda ningún secreto: SST guarda los de cada stage en la cuenta, así que solo hay que cargarlos una vez por stage, y de nuevo cuando cambian:

```bash
npm install
npm run sso                          # inicio de sesión SSO con el perfil `moviola-temp`
cp secrets.template .secrets.prod    # y rellena los valores
npm run secrets:load-prod            # antes de la primera etiqueta
```

Desplegar desde el portátil (`npm run deploy:dev`) sigue funcionando, pero solo para emergencias.

### Preparar el despliegue desde GitHub (una vez por repositorio)

Ya está hecho para Moviola. Los pasos completos, con los comandos y válidos también para La Gira, están en [`github-deploy-setup.md`](github-deploy-setup.md).

| Script | Qué hace |
| --- | --- |
| `npm run sso` | Inicia sesión en AWS por SSO |
| `npm run dev` | `sst dev` en tu stage personal |
| `npm run deploy` | Carga `.secrets` y despliega tu stage personal |
| `npm run deploy:dev` / `deploy:prod` | Carga `.secrets.dev` / `.secrets.prod` y despliega ese stage |
| `npm run secrets:load` / `:load-dev` / `:load-prod` | Solo carga los secretos |
| `npm run quiz:enqueue -- 578 603` | Encola películas de `dev` (o de `prod` con `--stage prod`) por su id de TMDB para el banco de preguntas. Cada una cuesta llamadas al modelo y gasta del tope diario. Con `--again` se buscan aunque estén marcadas como agotadas |
| `npm run quiz:seed -- seed.jsonl` | Construye las listas iniciales del banco desde TMDB (las 100 mejor valoradas, 5 por año de 1900 al año en curso, las 100 españolas más votadas y los 100 actores y actrices que protagonizan más de ellas) y las guarda en JSON Lines, con un recuento y los días que tardarían al tope diario. Solo llama a TMDB (gratis). Con `--queue`, y solo entonces, las encola en `dev` (o en `prod` con `--stage prod`) con prioridad `seed`: eso gasta dinero, y lo lanza el dueño. Cada lunes el cron `QuizWeeklySeed` vuelve a construir las listas y encola solo lo nuevo (lo que el banco nunca ha procesado), como mucho el tope diario y nada con la IA apagada |
| `npm run quiz:seed-quotes` | Carga en el banco (de `dev`, o de `prod` con `-- --stage prod`) las 100 frases célebres del AFI (tabla de Wikipedia), con la frase del doblaje de Wikiquote cuando la hay. Gasta una llamada al modelo por frase con página en Wikiquote (unas cien como mucho); si se repite, salta las que ya están |
| `npm run quiz:export -- --stage prod banco.jsonl` | Guarda el banco de una etapa en JSON Lines para copiarlo a la otra (las preguntas solo se generan en `prod`). Solo lee. Con `--what questions` o `--what facts` exporta solo eso (más las entidades que necesitan); por defecto, todo |
| `npm run quiz:review-export -- --stage prod revision.jsonl [--since <fecha>] [--type trivia\|quote\|emoji-plot\|soundtrack] [--film <id>] [--english-quotes] [--unreviewed]` | Guarda en JSON Lines las preguntas a revisar con la skill `bank-review`, una fila por pregunta (claves, película con su título y año, tipo, estado, dificultad, prompt, calidad, cuerpo, fuentes, votos y su `hash` y `updatedAt`). `--since` deja las creadas desde esa fecha, `--film` las de un id de TMDB , `--english-quotes` solo las frases que siguen en inglés y `--unreviewed` solo las activas que ninguna revisión ha mirado aún (sin `reviewedAt`); se combinan entre sí. La revisión semanal usa `--unreviewed --since` con la fecha de hace 7 días. Solo lee; nunca llama al modelo |
| `npm run quiz:review-apply -- --stage prod cambios.jsonl [--yes]` | Aplica los cambios de una revisión que el dueño ha aprobado: cada línea edita una pregunta (cuerpo nuevo y/o dificultad), la oculta (como «Retirar» en la administración) o la da por buena (`ok`: solo la marca como revisada, con `reviewedAt` y el motivo «ok», para que `--unreviewed` no la vuelva a sacar), con su motivo y el `hash` y `updatedAt` de la exportación. Sin `--yes` solo imprime el antes y el después de cada cambio; con `--yes` escribe, y solo si la pregunta no ha cambiado desde la exportación. Guarda `reviewedAt`, `reviewReason` y lo anterior en `previous` para poder deshacerlo. Las líneas que fallan salen al final y el script termina con 0. Nunca llama al modelo |
| `npm run quiz:import -- --stage dev banco.jsonl` | Carga un fichero de `quiz:export` en una etapa. Valida cada línea y su huella (`hash`), no duplica: el mismo id se salta (o actualiza solo su estado si es más reciente) y el mismo contenido con otro id se salta como duplicado. Los contadores (`shown`, votos) empiezan a 0 salvo con `--keep-counts`. Imprime añadidas, actualizadas, saltadas, duplicadas e inválidas con su número de línea. `--dry-run` hace todo el informe sin escribir. Nunca llama al modelo ni encola. En `prod` exige `--yes` |
| `npm run quiz:year-events -- --stage dev` | Guarda en el banco hasta 20 acontecimientos por año, cada uno con su fama (de 1 a 3), (de 1900 a este año), sacados de la página del año en es.wikipedia.org, para la pista de las preguntas de año de la ronda relámpago. Gasta una llamada a Haiku por año sin acontecimientos (unas 127 la primera vez, menos de un dólar) e imprime antes el coste estimado; respeta el interruptor del banco (`aiEnabled`) y el `robots.txt`. `--from 1950 --to 1999` limita los años; `--dry-run` solo cuenta y estima. En `prod` exige `--yes`. Con `--refresh` vuelve a pedir los años con menos de 10 acontecimientos (los de la primera versión). Si se repite, salta los años que ya están |
| `npm run quiz:soundtracks-artwork -- --stage dev [--write]` | Rellena la carátula del álbum de las pistas guardadas antes de que se guardaran carátulas, preguntando a iTunes por su id. Gratis. Sin `--write` solo cuenta las que rellenaría; en `prod`, escribir exige además `--yes` |
| `npm run quiz:soundtracks-rerank -- --stage dev [ids…] [--margin <n>] [--write]` | Vuelve a preguntar a iTunes por las películas que ya tienen pista guardada (todas, o los ids de TMDB que se den) y, si la mejor pista de hoy supera a la que suena por 2 puntos o más (`--margin` lo cambia) o el nombre de la que suena delata el título, la adelanta (o la guarda si no estaba). Gratis y al ritmo de iTunes. Sin `--write` solo lista lo que cambiaría; en `prod`, escribir exige además `--yes` |
| `npm run quiz:emojis -- --stage dev [--dry-run] [--yes] [--retry-rejected] [ids…]` | Añade a cada película con emojis en el banco (o a los ids de TMDB que se den) la variante que le falte (título o argumento en emojis): una llamada a Opus y su revisión por película a la que le falte alguna; las que tienen las dos se saltan, y también las variantes ya intentadas sin éxito con el mismo prompt (rechazadas, de poca calidad o inválidas), salvo con `--retry-rejected`. Un fallo o rechazo del modelo no cuenta como intento. Imprime antes el coste estimado y cuántas se salta; `--dry-run` no llama a ningún modelo ni escribe; en `prod` hace falta `--yes`. Al final lista las películas que fallaron con su motivo y sale con 0 (solo un error del script, como no tener acceso a AWS o el interruptor apagado, sale con otro código). Cuesta dinero |
| `npm run quiz:soundtracks-pick -- --stage dev [--dry-run] [--sample] [--yes] [--redo] [ids…]` | Pide a Haiku, para cada película con pistas guardadas (o los ids de TMDB que se den), la fama de cada pista de 0 a 3 (0: no se reconoce, no suena nunca; 3: la conoce todo el mundo) con un motivo, y la guarda en cada pista: el turno de banda sonora sortea entre las de fama 1 o más, más a menudo cuanto más famosas. Nunca toca una pista cambiada a mano en la administración («manual»). Salta las películas ya juzgadas con el prompt actual, así que si se corta basta con repetirlo; `--redo` las juzga otra vez. Imprime antes el coste estimado (unos 0,08 $ para 470 películas). Respeta el interruptor `aiEnabled`, el presupuesto del mes y `pausedUntil`, y apunta el gasto como el resto de tareas. `--dry-run` solo cuenta y estima, sin llamar a nada ni escribir. `--sample --yes 1366 155 597` juzga solo esas películas e imprime el veredicto sin escribir nada, para revisarlo antes de la pasada completa. Imprime cada película en cuanto la juzga, con el avance (hechas, pendientes) y la hora estimada de fin. Una película que falla sale al final en la lista de fallos y el script termina con 0. En `prod` exige `--yes` |
| `npm run quiz:film-entities -- --stage dev [--write] [--yes]` | Crea la fila de entidad (`entity#film:<id>` / `meta`) de las películas que tienen pistas de banda sonora en el banco pero no entidad, que `quiz:soundtracks-pick` y `quiz:soundtracks-rerank` necesitan para leer el título y el año (sin ella saltan la película). Lee cada película de TMDB en español y la guarda como la guarda el pipeline, con su saga, su director y sus protagonistas si faltan. Gratis (ni modelo ni cola: no crea la fila `run`, así que el trabajo nocturno no la recoge), a una petición cada 250 ms, y nunca sobrescribe una fila. Sin `--write` solo lista lo que crearía. Una película que falla sale al final y el script termina con 0. En `prod`, `--write` exige `--yes` |
| `npm run quiz:soundtracks-famous -- --stage dev [--dry-run] [--sample] [--yes] [--redo] [ids…]` | Para cada película con pistas guardadas (o los ids de TMDB que se den), busca en iTunes su propio álbum de banda sonora y pide a Haiku que elija por número, de esa lista, las piezas conocidas («My Heart Will Go On» en Titanic), con su fama (1–3) y un motivo; también puede nombrar hasta 2 canciones famosas que no estén en el álbum (un éxito publicado como single). Solo se añaden las de fama 2 o más: las de fama 1 salen en la salida como «skipped» («fama 1, no añadida») y no se guardan ni se buscan. Solo las de fuera del álbum se buscan en iTunes por canción y artista y se guardan si están en un álbum de la película, con preview de Apple, sin dar el título y sin ser versión ni remix. Sin álbum de la película, solo queda esa segunda vía. Salta las que ya están (mismo id o mismo nombre). Una película guarda como mucho 6 pistas. Después vuelve a juzgar la fama de todas sus pistas no manuales juntas (como `quiz:soundtracks-pick`); nunca toca una pista «manual». Apunta en la película que ya se buscó, con el prompt y la fecha, y la salta al repetir; `--redo` la busca otra vez. Una película sin entidad en el banco se salta. Imprime antes el coste estimado (unos 0,19 $ para 474 películas, dos llamadas a Haiku cada una como mucho, y hasta 5 peticiones a iTunes al ritmo de una cada 3,5 s). Respeta el interruptor `aiEnabled`, el presupuesto del mes y `pausedUntil`, y apunta el gasto. `--dry-run` solo cuenta y estima, sin llamar a nada ni escribir. `--sample --yes 597 1366 155` llama a Haiku e iTunes para esas películas e imprime qué añadiría y la fama de cada pista, sin escribir nada. Imprime cada película en cuanto termina, con el avance (hechas, pendientes) y la hora estimada de fin. Una película que falla sale al final en la lista de fallos y el script termina con 0. En `prod` exige `--yes` |
| `npm run quiz:soundtracks-album-check -- --stage dev [--dry-run] [--sample] [--yes] [--redo] [ids…]` | Comprueba que el álbum de las pistas de banda sonora ya guardadas es el de la película y no el de un remake, una secuela, otra película con el mismo título o un videojuego (Chantaje de 1929 tenía un «Blackmail» hindi de 1973; Scarface de 1932, las pistas del remake de 1983). Agrupa las pistas de cada película (o de los ids de TMDB que se den) por álbum; unas reglas gratis deciden lo que dejan claro el nombre y el año del álbum, y una llamada a Haiku por película juzga el resto con el compositor, la década y las primeras pistas (una consulta a iTunes por álbum, al ritmo de una cada 3,5 s). Las pistas de un álbum de otra película quedan apagadas (`playable: false`) con el veredicto y el motivo; nunca toca una pista «manual», y en la administración se puede volver a encender cualquiera. Si la respuesta no es válida no apaga nada y la película sale al final en la lista de fallos. Salta las pistas ya comprobadas con el prompt actual; `--redo` las comprueba otra vez (y vuelve a encender la de un álbum que ahora sí es de la película). **Sin `--yes` es siempre una prueba en seco**: imprime las películas, el veredicto de las reglas gratis sobre cada álbum y el coste estimado (unos 0,07 $ para 475 películas), sin llamar a iTunes ni al modelo ni escribir nada. `--sample --yes <ids…>` llama a iTunes y Haiku para esas películas e imprime película, álbum, veredicto y motivo sin escribir nada. Con `--yes` comprueba y escribe, imprime cada película en cuanto termina con el avance y la hora estimada de fin, respeta el interruptor `aiEnabled`, el presupuesto del mes y `pausedUntil`, y apunta el gasto. El trabajo nocturno hace lo mismo con las pistas nuevas antes de juzgar su fama |
| `npm run quiz:soundtracks -- --stage dev semilla.jsonl` | Guarda en el banco hasta 3 pistas de banda sonora por película (el tema principal, que es la que suena en la partida, y una o dos piezas más que se guardan sin usar), buscadas en iTunes: las películas de un fichero de `quiz:seed` o ids de TMDB que ya estén en el banco (`… -- 578 603`). Gratis (ni modelo ni clave), a una petición cada 3,5 s y reintentando si iTunes responde 403 o 429. Salta las películas que ya tienen pista, así que si se corta basta con repetirlo. Imprime encontradas, ya guardadas, sin pista y fallidas. `--dry-run` busca sin escribir. En `prod` exige `--yes` |
| `npm run quiz:costs -- --stage prod` | Imprime lo que ha costado el banco de preguntas: por día, las entidades procesadas, los dólares, los dólares por entidad y las preguntas guardadas; luego las medias por entidad y por pregunta, y el gasto del mes frente al presupuesto (`monthlyBudgetUsd`, 150 $ por defecto) y si está en pausa. `--days 30` mira más atrás (7 por defecto). Solo lee |
| `npm run quiz:resume -- --stage prod` | Quita la pausa del banco (`pausedUntil`), que se pone sola cuando Anthropic responde que no queda crédito o se ha llegado a un límite. Para cuando el dueño recarga antes de que acabe la pausa; no sube el presupuesto del mes. Las películas en espera vuelven a la cola con el trabajo nocturno |
| `npm run quiz:backfill-hash -- --stage dev` | Escribe la huella de cada pregunta y hecho guardados antes de que existieran, para que la guarda contra duplicados los cubra. Una vez por etapa, antes del primer import; repetirlo no cambia nada. En `prod` exige `--yes` |
| `npm run quiz:compare-plan -- 578 603` | Compara el paso de plan con Haiku y con Opus sobre los hechos ya guardados en `dev` (no guarda nada). Gasta dinero, sobre todo en Opus |
| `npm run remove -- --stage <stage>` | Borra un stage |

Secretos (ver `secrets.template`): `SecretTmdbToken` (token de acceso de lectura de TMDB, que el proxy envía como `Authorization: Bearer`), `SecretRoomTokenKey`, `SecretHostCode` (el código de anfitrión), `SecretAdminKey` (la clave de la página `/admin`, de la que se deriva la firma de sus sesiones; un valor aleatorio de al menos 24 caracteres, por ejemplo `openssl rand -base64 32`, o nadie podrá entrar) y `SecretAnthropicKey` (la clave de la API de Anthropic del banco de preguntas). Los cinco tienen que estar en el archivo de secretos del stage antes de desplegar; si falta uno, el despliegue falla. `SecretTmdbApiKey` (la clave corta v3) puede guardarse como respaldo, pero la app no la usa. SST exige que el nombre empiece por mayúscula, así que siguen la forma `SecretXxx` de `today`.

CloudFront, su certificado (us-east-1) y el registro DNS de Route 53 quedan fuera de `eu-west-3`; `npx sst remove --stage <stage>` lo borra todo igualmente.
