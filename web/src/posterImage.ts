// The souvenir poster as an image file: the same SVG the page shows, with its fonts inside (an image
// can't use the page's), drawn on a canvas.
import { POSTER_HEIGHT, POSTER_WIDTH, type PosterData, posterSvg } from './posters'

/** Enough for an A4 print at some 240 dots per inch */
const SAVED_WIDTH = 2000
/** Lighter, to travel by email */
const MAILED_WIDTH = 1400
/** Safari says an image is ready before the fonts inside it are, and draws it without them */
const FONTS_SETTLE_MS = 150

const FONTS = [
	{ family: 'Bebas Neue', weight: 400, file: 'bebas-neue.woff2' },
	{ family: 'DM Sans', weight: 700, file: 'dm-sans-700.woff2' },
]

function dataUrl(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader()
		reader.onload = () => resolve(String(reader.result))
		reader.onerror = () => reject(reader.error)
		reader.readAsDataURL(blob)
	})
}

let fonts: Promise<string> | null = null

function fontCss(): Promise<string> {
	fonts ??= Promise.all(
		FONTS.map(async ({ family, weight, file }) => {
			const response = await fetch(`/fonts/${file}`)
			if (!response.ok) throw new Error(`No se ha podido cargar la letra ${family}`)
			return `@font-face{font-family:'${family}';font-weight:${weight};src:url(${await dataUrl(await response.blob())}) format('woff2')}`
		}),
	).then((rules) => rules.join(''))
	fonts.catch(() => {
		fonts = null // the next try loads them again
	})
	return fonts
}

async function draw(data: PosterData, width: number, type: 'image/png' | 'image/jpeg'): Promise<Blob> {
	const image = new Image()
	image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(posterSvg(data, { fonts: await fontCss(), width }))}`
	await image.decode()
	await new Promise((resolve) => setTimeout(resolve, FONTS_SETTLE_MS))
	const canvas = document.createElement('canvas')
	canvas.width = width
	canvas.height = Math.round((width * POSTER_HEIGHT) / POSTER_WIDTH)
	canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
	return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No se ha podido dibujar el póster'))), type, 0.88))
}

/** The poster for an email: a JPEG in base64, without the data URL's start */
export async function mailedPoster(data: PosterData): Promise<string> {
	return (await dataUrl(await draw(data, MAILED_WIDTH, 'image/jpeg'))).replace(/^[^,]*,/, '')
}

/** On an iPhone or iPad a download ends up in Files; the share sheet is what saves a picture to Photos */
const isIos = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)

/** The last poster drawn: if the phone refuses the share sheet because drawing took too long, the next tap is instant */
let drawn: { key: string; file: File } | null = null

/** Saves the poster: to Photos through the share sheet on an iPhone, as a download anywhere else */
export async function savePoster(data: PosterData): Promise<void> {
	const key = posterSvg(data)
	if (drawn?.key !== key) drawn = { key, file: new File([await draw(data, SAVED_WIDTH, 'image/png')], 'poster-de-la-partida.png', { type: 'image/png' }) }
	const { file } = drawn
	if (isIos() && navigator.canShare?.({ files: [file] })) {
		await navigator.share({ files: [file] }).catch((error: Error) => {
			if (error.name !== 'AbortError') throw error // closing the sheet is no failure
		})
		return
	}
	const link = document.createElement('a')
	link.href = URL.createObjectURL(file)
	link.download = file.name
	link.click()
	setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}
