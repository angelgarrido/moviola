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

El modo demostración usa películas inventadas y un canal entre pestañas del mismo navegador: crea la partida en una pestaña y abre el enlace de unirse en otra.

```bash
npm test          # motor del juego, tokens y permisos
npm run typecheck
```

## Desplegar

Perfil `moviola-temp`, región `eu-west-3`. Dominio: `moviola.agp.cat` en `prod` y `{stage}.moviola.agp.cat` en el resto.

```bash
npm install
npm run sso                 # inicio de sesión SSO con el perfil `moviola-temp`
cp secrets.template .secrets.dev   # y rellena los valores
npm run deploy:dev          # carga .secrets.dev y despliega el stage dev
```

| Script | Qué hace |
| --- | --- |
| `npm run sso` | Inicia sesión en AWS por SSO |
| `npm run dev` | `sst dev` en tu stage personal |
| `npm run deploy` | Carga `.secrets` y despliega tu stage personal |
| `npm run deploy:dev` / `deploy:prod` | Carga `.secrets.dev` / `.secrets.prod` y despliega ese stage |
| `npm run secrets:load` / `:load-dev` / `:load-prod` | Solo carga los secretos |
| `npm run remove -- --stage <stage>` | Borra un stage |

Secretos (ver `secrets.template`): `SecretTmdbToken` (token de acceso de lectura de TMDB, que el proxy envía como `Authorization: Bearer`), `SecretRoomTokenKey` y `SecretHostCode` (el código de anfitrión). Los tres tienen que estar en el archivo de secretos del stage antes de desplegar; si falta uno, el despliegue falla. `SecretTmdbApiKey` (la clave corta v3) puede guardarse como respaldo, pero la app no la usa. SST exige que el nombre empiece por mayúscula, así que siguen la forma `SecretXxx` de `today`.

CloudFront, su certificado (us-east-1) y el registro DNS de Route 53 quedan fuera de `eu-west-3`; `npx sst remove --stage <stage>` lo borra todo igualmente.
