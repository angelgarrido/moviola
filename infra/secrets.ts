/// <reference path="../.sst/platform/config.d.ts" />

// Secrets, loaded per stage from `.secrets.<stage>` with `npm run secrets:load-<stage>` (see `secrets.template`).
// Each is linked only to the functions that need it.

/** TMDB read access token, sent as a Bearer header. The v3 API key is not used by the app. */
export const tmdbToken = new sst.Secret('SecretTmdbToken')
export const roomTokenKey = new sst.Secret('SecretRoomTokenKey')
/** Asked for when creating a room: without it nobody gets the host token that opens the TMDB proxy */
export const hostCode = new sst.Secret('SecretHostCode')
/** Asked for, with the host code, by the admin page (`/admin`); it also signs the admin tokens */
export const adminKey = new sst.Secret('SecretAdminKey')
/** The question bank's model calls (ADR 0015); only its workers get it */
export const anthropicKey = new sst.Secret('SecretAnthropicKey')
