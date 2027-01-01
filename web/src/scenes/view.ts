// Puts an «Escenas de sofá» scene on the screen and moves its camera. The drawings load apart from the
// rest of the game, 20 to a file, and only when a game may need them.
import { MOTION } from '../fx'
import type { Clue } from '../types'
import { between, shotAt, viewBox } from './camera'
import type { Scene, View } from './kit'
import './scenes.css'

const PER_FILE = 20
const FILES: (() => Promise<{ scenes: Record<number, Scene> }>)[] = [
	() => import('./drawings/scenes-001-020'),
	() => import('./drawings/scenes-021-040'),
	() => import('./drawings/scenes-041-060'),
	() => import('./drawings/scenes-061-080'),
	() => import('./drawings/scenes-081-100'),
]
const MOVE_MS = 750

type SceneClue = Extract<Clue, { kind: 'scene' }>

/** The same markup for the whole turn, so the animations don't start over when the camera moves (see `paintScene`) */
export const sceneHtml = (name: string) => `<div class="scene" role="img" aria-label="Escena por adivinar"></div><p class="clue-kind scene-name">${name}</p><p class="scene-hint" hidden></p>`

/** Fetches every drawing ahead, so the first scene of the game doesn't wait for them */
export function preloadScenes() {
	// A failed one is asked for again when its scene comes up
	for (const file of FILES) file().catch(() => {})
}

function moveCamera(svg: SVGSVGElement, from: View, to: View) {
	const start = performance.now()
	const target = viewBox(to)
	svg.dataset.target = target
	const step = (now: number) => {
		// Another move took over, or the scene is gone
		if (!svg.isConnected || svg.dataset.target !== target) return
		const progress = (now - start) / MOVE_MS
		svg.setAttribute('viewBox', viewBox(between(from, to, progress)))
		if (progress < 1) requestAnimationFrame(step)
	}
	requestAnimationFrame(step)
}

/** Draws the clue's scene at its level, inside what `sceneHtml` left in `box` */
export async function paintScene(box: HTMLElement, clue: SceneClue) {
	const stage = box.querySelector<HTMLElement>('.scene')
	const hint = box.querySelector<HTMLElement>('.scene-hint')
	if (!stage || !hint) return
	hint.textContent = clue.extra.join(' · ')
	hint.hidden = !clue.extra.length
	const shot = `${clue.scene}:${clue.level}`
	if (stage.dataset.shot === shot) return
	stage.dataset.shot = shot
	const file = FILES[Math.floor((clue.scene - 1) / PER_FILE)]
	const drawings = await file?.().catch(() => null)
	// The level may have changed while the drawings loaded: the latest call paints
	if (stage.dataset.shot !== shot) return
	const scene = drawings?.scenes[clue.scene]
	if (!scene) {
		// Nothing drawn: the screen's next snapshot tries again
		delete stage.dataset.shot
		return
	}
	const svg = stage.querySelector('svg')
	const to = shotAt(scene, clue.level)
	if (!svg || stage.dataset.scene !== String(clue.scene)) {
		stage.dataset.scene = String(clue.scene)
		stage.innerHTML = `<svg viewBox="${viewBox(to)}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${scene.draw()}</svg>`
	} else if (!MOTION) svg.setAttribute('viewBox', viewBox(to))
	else {
		const now = svg.viewBox.baseVal
		moveCamera(svg, [now.x, now.y, now.width], to)
	}
}
