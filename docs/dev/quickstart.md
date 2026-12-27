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

### Preparar el despliegue desde GitHub (una vez por cuenta)

Ya está hecho en GitHub: los entornos `dev` (solo despliega desde `main`) y `prod` (solo desde etiquetas `v*`), cada uno con la variable `AWS_ROLE_ARN`. En AWS hacen falta el proveedor OIDC de GitHub y el rol `moviola-github-deploy`, que solo acepta esos dos entornos de este repositorio. GitHub identifica el repositorio por sus ids inmutables (`repo:<usuario>@<id>/<repo>@<id>`), no solo por el nombre; el prefijo exacto lo da `gh api repos/angelgarrido/moviola/actions/oidc/customization/sub`:

```bash
ACC=$(aws sts get-caller-identity --profile moviola-temp --query Account --output text)

aws iam create-open-id-connect-provider --profile moviola-temp \
  --url https://token.actions.githubusercontent.com \
  --client-id-list sts.amazonaws.com \
  --thumbprint-list 6938fd4d98bab03faadb97b34396831e3780aea1 \
  --tags Key=project,Value=moviola

cat > /tmp/moviola-trust.json <<JSON
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "Federated": "arn:aws:iam::${ACC}:oidc-provider/token.actions.githubusercontent.com" },
    "Action": "sts:AssumeRoleWithWebIdentity",
    "Condition": { "StringEquals": {
      "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
      "token.actions.githubusercontent.com:sub": [
        "repo:angelgarrido@10210591/moviola@1511486668:environment:dev",
        "repo:angelgarrido@10210591/moviola@1511486668:environment:prod"
      ]
    } }
  }]
}
JSON

aws iam create-role --profile moviola-temp --role-name moviola-github-deploy \
  --assume-role-policy-document file:///tmp/moviola-trust.json --tags Key=project,Value=moviola
aws iam attach-role-policy --profile moviola-temp --role-name moviola-github-deploy \
  --policy-arn arn:aws:iam::aws:policy/AdministratorAccess
```

El rol tiene permisos amplios porque SST toca muchos servicios (CloudFront, Lambda, IoT, S3, IAM, SSM, Route 53, ACM); lo que lo protege es que solo lo pueden usar esos dos entornos.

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
