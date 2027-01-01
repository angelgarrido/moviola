// Scenes 61 to 80. Which film each one plays is in `catalog.ts`.
import type { Mood } from '../../characters'
import {
	AMBER,
	actor,
	at,
	BLUE,
	beard,
	bob,
	bow,
	bowTie,
	box,
	bun,
	cake,
	candle,
	cap,
	cape,
	car,
	cloth,
	cloud,
	curls,
	curtains,
	DARK_WOOD,
	darkGlasses,
	dot,
	drop,
	dust,
	fedora,
	flame,
	frame,
	GREEN,
	glow,
	ground,
	heart,
	hills,
	INK,
	jacket,
	legs,
	limb,
	line,
	longHair,
	mane,
	move,
	necklace,
	note,
	ORANGE,
	oval,
	PINK,
	PURPLE,
	path,
	plaits,
	quiff,
	RED,
	remote,
	repeat,
	room,
	roundGlasses,
	type Scene,
	scarf,
	sea,
	shadow,
	sky,
	skyline,
	smallMoustache,
	smoke,
	sofa,
	spark,
	speed,
	splash,
	spotlight,
	suit,
	sun,
	sword,
	TEAL,
	table,
	tiles,
	umbrella,
	WHITE,
	WOOD,
	waves,
	wheel,
	windowPane,
	words,
} from '../kit'

/** The wide hat with its corners up that pirates wear */
const tricorn = () => path('M4 14 Q10 -4 32 -6 Q54 -4 60 14 Q46 6 32 8 Q18 6 4 14Z', '#3a2415') + line('M6 13 Q18 5 32 7 T58 13', '#c9a06a', 1.6)

/** An ape: our ghost in fur, with its muzzle */
const ape = (x: number, y: number, scale: number, mood: Mood, flip = false) =>
	actor('fantasma', '#5a4030', mood, x, y, scale, { flip, behind: mane('#3f2c20'), wear: path('M14 24 Q18 8 32 10 T50 24 Q42 18 32 20 T14 24Z', '#3f2c20') })

export const scenes: Record<number, Scene> = {
	61: {
		// He asked for a quiet table. The tornado took the tablecloths
		views: [
			[640, 300, 320],
			[420, 150, 860],
		],
		draw: () =>
			`${sky('#2a1030', '#7a2450')}${curtains('#8c1f3a', '#4a0f20')}${spotlight(800, 0, 830, 420)}${ground(790, '#3a1a2b', '#a8445f')}${repeat(5, (i) => dot(420 + i * 190, 60, 18, '#ffe08a'))}
			${move(
				'sway',
				790,
				850,
				`${path('M640 860 Q600 800 560 760 H1020 Q980 810 940 860Z', '#e8b72e')}${repeat(5, (i) => line(`M${560 - i * 8} ${640 + i * 46} Q790 ${720 + i * 40} ${1020 + i * 8 - i * 20} ${636 + i * 46}`, i % 2 ? '#ffe27a' : '#f0a92a', 26))}
			${actor('pulpo', '#5fc04a', 'laugh', 790, 720, 8, { turn: -6, wear: `${fedora('#f6c92e', INK)}${jacket('#f6c92e', '#f6c92e')}${path('M28 50 H36 L34 54 L37 61 H27 L30 54Z', '#2b1648')}${path('M22 41 H42 Q40 53 32 53 Q24 53 22 41Z', INK)}${box(23, 41, 18, 4.5, WHITE)}${box(26, 48, 12, 3, WHITE)}` })}`,
			)}
			${limb('M640 620 Q520 560 500 440', '#f6c92e', 36)}${dot(500, 428, 26, WHITE)}${limb('M950 590 Q1060 560 1090 450', '#f6c92e', 36)}${dot(1092, 438, 26, WHITE)}${heart(1010, 330, 1.1)}${note(560, 300)}
			${move('swing', 390, 560, at(390, 560, path('M-80 -20 Q-20 -60 60 -40 L90 30 Q30 10 -10 40 Q-50 20 -90 50Z', WHITE), 1, -12))}${move('drift', 1240, 380, at(1240, 380, `${oval(0, 0, 54, 14, WHITE)}${dot(0, -14, 20, RED)}`, 1, 24))}
			${actor('dino', PINK, 'starstruck', 250, 850, 4.4, { wear: necklace() })}${actor('robot', '#8d99a8', 'shocked', 1380, 850, 4.6, { wear: bowTie(RED) })}${at(1180, 860, `${oval(0, -34, 56, 30, '#d9b98a')}${dot(48, -74, 28, '#5fc04a')}${path('M30 -94 L26 -120 L46 -98Z M58 -98 L74 -118 L72 -90Z', '#d9b98a')}${dot(56, -80, 5, INK)}${path('M44 -62 h30 v10 h-26z', WHITE)}${line('M-30 -8V0M30 -8V0', '#d9b98a', 12)}`)}`,
	},
	62: {
		// «¿Diga? Sí, soy la señora de la limpieza», with half a cake for a face
		views: [
			[640, 500, 330],
			[430, 260, 820],
		],
		draw: () =>
			`${room('#f3dfb8', '#a8764a', 730)}${tiles(0, 380, 1600, 324, 72, '#e9ecd8')}${windowPane(150, 120, 280, 230, '#bfe3f2')}${box(1180, 120, 300, 640, '#e6ecef', 20)}${box(1180, 380, 300, 12, '#b9c4cc')}${box(1206, 230, 16, 100, '#8d99a8', 8)}${box(1206, 430, 16, 160, '#8d99a8', 8)}${box(1290, 190, 90, 70, '#ffe27a', 4, 'transform="rotate(-6 1290 190)"')}
			${actor('heroe', '#e9b98f', 'gulp', 780, 790, 9, { wear: `${curls('#b9b4bf')}${path('M11 32 Q8 12 32 10 T53 32 L53 46 Q48 54 44 47 Q40 58 36 49 Q32 60 28 49 Q23 57 20 48 Q15 54 11 46Z', '#fffaf0')}${dot(24, 31, 6.4, WHITE)}${dot(40, 31, 6.4, WHITE)}${dot(24, 32, 2.4, INK)}${dot(40, 32, 2.4, INK)}${roundGlasses('#c98a22')}${oval(32, 44, 4, 2.6, RED)}${path('M12 52 H52 V62 H12Z', '#4f7a9a')}${repeat(5, (i) => dot(16 + i * 8, 57, 1.8, '#f6d0dc'))}${dot(20, 15, 2.4, RED)}` })}
			${box(300, 760, 860, 30, '#c98d55', 8)}${box(330, 790, 800, 110, '#8a5a34')}${limb('M610 690 Q540 720 560 756', '#4f7a9a', 44)}${limb('M950 690 Q1040 690 1040 590', '#4f7a9a', 44)}${at(1040, 560, `${path('M-50 30 Q-60 -50 0 -60 Q60 -50 50 30 L26 22 Q30 -26 0 -28 Q-30 -26 -26 22Z', RED)}`, 1, 24)}
			${at(470, 760, `${oval(0, -4, 130, 20, '#dfe6ea')}${box(-96, -80, 192, 76, '#e8b0c0', 12)}${path('M-96 -62 q0 -26 30 -26 h40 q26 50 52 0 h40 q30 0 30 26 q-15 26 -32 0 q-16 26 -32 0 q-16 26 -32 0 q-16 26 -32 0 q-16 26 -32 0 q-16 26 -32 0z', WHITE)}${dot(-70, -96, 12, RED)}${dot(72, -96, 12, RED)}`)}
			${actor('ninja', '#b98a6a', 'hmm', 250, 860, 5, { wear: `${bun('#6b4226')}${jacket('#3f5a4a', WHITE)}` })}${at(1000, 760, `${path('M-46 -90 H46 L36 0 H-36Z', '#b9d6e6')}${repeat(3, (i) => line(`M${-20 + i * 20} -90 V-160`, ['#c98d55', '#8d99a8', '#c98d55'][i], 9))}`)}${drop(700, 690, 0.9, '#fffaf0')}${drop(880, 680, 0.7, '#fffaf0')}`,
	},
	63: {
		// It was this or the parchís. Roll again and let them out of the living room
		views: [
			[650, 560, 330],
			[380, 300, 860],
		],
		draw: () =>
			`${room('#5f7a6b', '#7a4f34', 720)}${repeat(8, (i) => line(`M${100 + i * 200} 0V694`, '#55705f', 24))}${frame(260, 230, 180, 140, '#9fc4d9')}
			${path('M880 720 L850 560 L900 480 L860 360 L960 290 L1010 180 L1140 200 L1260 140 L1360 240 L1480 260 L1470 400 L1540 520 L1490 720Z', '#1f2a24')}${path('M880 720 L850 560 L900 480 L860 360 L960 290 L1010 180 L1140 200 L1260 140 L1360 240 L1480 260 L1470 400 L1540 520 L1490 720', 'none', 'stroke="#d9cbb0" stroke-width="18"')}${repeat(7, (i) => path(`M${820 + i * 108} ${740 + (i % 2) * 30} l46 -24 l30 30 l-40 22z`, ['#d9cbb0', '#b85a44'][i % 2]))}
			${[
				[1330, 560, 4.6, '#6f7a80'],
				[1060, 600, 5, '#7c878d'],
				[1230, 740, 7, '#8d979c'],
			]
				.map(([x, y, s, c], i) =>
					move(
						'bob',
						x as number,
						y as number,
						actor('zombi', c as string, ['angry', 'hate', 'ecstatic'][i] as Mood, x as number, y as number, s as number, {
							wear: `${path('M10 20 L4 2 L20 12Z M54 20 L60 2 L44 12Z', c as string)}${path('M26 41 Q30 16 34 8 Q36 24 40 41Z', '#f3ead2')}${path('M28 24 Q30 14 33 10 Q34 18 35 25Z', '#d9cba6')}`,
						}),
						0.5 + i * 0.1,
					),
				)
				.join('')}
			${dust(980, 790, 1.4)}${dust(1420, 800, 1.5)}
			${table(620, 860, 520, 150)}${at(620, 690, `${path('M-190 0 L-150 -60 H150 L190 0Z', '#7a4a24')}${path('M-164 -6 L-132 -52 H132 L164 -6Z', '#c99a4a')}${oval(0, -30, 44, 16, '#14352b')}${oval(0, -30, 30, 10, '#3fae7a')}${line('M-150 -12 Q-90 -54 -50 -32 M150 -12 Q90 -54 50 -32 M-110 -48 Q-70 -14 -44 -28', '#7a4a24', 6)}${dot(-90, -26, 9, '#f3ead2')}${dot(96, -30, 9, INK)}`)}
			${move('drop', 620, 560, `${box(560, 560, 44, 44, WHITE, 8)}${dot(572, 572, 5, INK)}${dot(592, 592, 5, INK)}${dot(582, 582, 5, INK)}${box(640, 540, 44, 44, WHITE, 8)}${dot(652, 552, 5, INK)}${dot(672, 572, 5, INK)}`, 3)}
			${actor('vaquero', '#e0b08a', 'shocked', 330, 850, 6, { wear: `${beard('#8a5a34')}${path('M8 18 Q12 -6 20 8 Q28 -12 34 6 Q44 -12 48 8 Q58 -4 58 18 Q44 10 32 12 T8 18Z', '#4f8f3f')}` })}${actor('pulpo', PURPLE, 'frozen', 790, 860, 4.6, { wear: curls('#c98a3a') })}`,
	},
	64: {
		// Run at the wall, they said. It is the other column
		views: [
			[850, 500, 330],
			[480, 300, 860],
		],
		draw: () =>
			`${sky('#6f5a4c', '#a88a6a')}${repeat(4, (i) => `${path(`M${i * 420 - 20} 320 Q${190 + i * 420} 60 ${400 + i * 420} 320`, 'none', 'stroke="#3a3038" stroke-width="18"')}${line(`M${i * 420 - 10} 320 V720`, '#3a3038', 22)}`)}
			${at(260, 690, `${box(-300, -210, 420, 190, '#a3262e', 20)}${box(-320, -330, 190, 300, '#a3262e', 12)}${box(-334, -350, 220, 30, '#5c1419', 8)}${box(-290, -290, 120, 90, '#ffe3a0', 6)}${box(40, -300, 50, 100, INK, 6)}${dot(120, -116, 84, '#3a1418')}${dot(120, -116, 56, '#c9a06a')}${wheel(-220, 0, 44)}${wheel(-90, 0, 44)}${wheel(40, 0, 44)}`)}${smoke(330, 390, 1.2, '#efe6da')}
			${ground(740, '#8f8578', '#c9bda8')}
			${box(1000, 60, 330, 760, '#a8583c')}<g stroke="rgba(50,15,10,.35)" stroke-width="6">${repeat(15, (r) => `<path d="M1000 ${60 + r * 51}H1330"/>${repeat(3, (c) => `<path d="M${1050 + c * 110 + (r % 2) * 50} ${60 + r * 51}v51"/>`)}`)}</g>${box(970, 30, 390, 50, '#c9bda8', 6)}${box(970, 780, 390, 50, '#c9bda8', 6)}
			${at(1165, 220, `${box(-130, -50, 260, 100, '#22304f', 50, 'stroke="#f4f7fb" stroke-width="7"')}${words(0, 20, 56, '9 Y PICO', WHITE)}`)}
			${at(940, 830, `${line('M-170 -230 L-130 -40 H110', '#8d99a8', 14)}${box(-120, -130, 210, 86, '#7a4a2a', 10)}${box(-100, -200, 180, 70, '#3a5f4f', 10)}${line('M-60 -130v86M30 -130v86', '#c9a06a', 9)}${wheel(-100, -18, 22)}${wheel(70, -18, 22)}`)}
			${at(1000, 628, `${path('M-64 0 V-90 Q0 -170 64 -90 V0Z', 'rgba(20,20,30,.15)')}${actor('dino', '#f2efe6', 'bored', 0, -4, 2, { wear: `${box(12, 4, 40, 14, '#f2efe6', 8)}${path('M29 37 L32 44 L35 37Z', AMBER)}` })}${line('M-64 0 V-90 Q0 -170 64 -90 V0Z M-32 0V-122M0 0V-130M32 0V-122', '#c9a06a', 5)}`)}
			${actor('fantasma', '#f2cfb4', 'dizzy', 690, 850, 7, { wear: `${path('M12 28 Q6 8 20 10 Q24 0 34 8 Q46 0 48 12 Q58 12 52 28 Q46 16 36 20 Q24 14 12 28Z', '#1c1712')}${roundGlasses()}${line('M37 20l-3 3 4 1 -3 3', '#c9584a', 1.5)}${box(10, 50, 44, 8, '#8c2f3c', 3)}${repeat(4, (i) => box(14 + i * 11, 50, 5, 8, AMBER))}` })}${limb('M800 720 Q830 680 780 620', '#1c1f2b', 26)}${repeat(3, (i) => spark(590 + i * 100, 430 - (i % 2) * 40, 0.7))}
			${actor('robot', '#2f4a6b', 'whistle', 1460, 850, 5, { wear: cap('#1b2c44') })}`,
	},
	65: {
		// «No puedes pasar»... without paying the toll
		views: [
			[1010, 450, 330],
			[380, 190, 860],
		],
		draw: () =>
			`${sky('#120c14', '#3a1612', '#a8401a')}${repeat(5, (i) => `${box(60 + i * 350, 0, 90, 900, '#1f161c')}${box(40 + i * 350, 90, 130, 30, '#2b1f26')}`)}${glow(1180, 420, 620, '#ff7a2f', 0.6)}
			${repeat(9, (i) => flame(80 + i * 190, 920, 1 + (i % 3) * 0.3))}${path('M0 690 H1600 V740 Q1300 744 1230 800 Q1160 740 860 740 Q640 742 600 800 Q560 740 0 742Z', '#4a3a3f')}${line('M0 690H1600', '#7a626a', 10)}
			${path('M960 520 Q820 260 980 130 Q960 300 1080 400Z M1400 520 Q1560 250 1420 110 Q1420 300 1290 400Z', '#1c1014')}${repeat(4, (i) => flame(1060 + i * 80, 330 + (i % 2) * 20, 1.1))}
			${actor('dino', '#3a1a18', 'angry', 1180, 690, 9, { wear: `${path('M14 20 Q-8 16 -6 -8 Q4 6 24 10Z M50 20 Q72 16 70 -8 Q60 6 40 10Z', '#d9b27a')}${line('M16 52 L24 47 L30 54 L38 48 L48 54', '#ff9a2f', 2)}` })}${line('M1380 560 Q1500 520 1480 640 Q1460 740 1560 700', '#ffb02e', 14)}
			${line('M850 690 V560', '#c9d0d6', 20)}${box(824, 540, 54, 60, AMBER, 8)}${line('M850 566 L560 530', WHITE, 24)}${line('M850 566 L560 530', RED, 24, 'stroke-dasharray="40 46"')}${at(900, 470, `${box(-90, -46, 180, 80, '#22304f', 10)}${words(0, 14, 58, 'PEAJE', WHITE)}`)}
			${actor('mago', '#e6c7a8', 'angry', 440, 690, 6.4, { wear: `${path('M14 18 Q24 -22 38 -18 L50 18Z', '#8a919c')}${oval(32, 18, 25, 4, '#747b86')}${beard('#dfe3e8')}` })}${limb('M330 590 Q250 540 270 420', '#8a919c', 34)}${line('M270 700 L262 250', WOOD, 16)}${move('glow', 262, 236, `${glow(262, 236, 130, '#eaf6ff', 1)}${dot(262, 236, 20, WHITE)}`)}${limb('M550 590 Q630 600 640 660', '#8a919c', 30)}${line('M640 690 V520', '#dfe6ee', 12)}
			${actor('pulpo', '#e0b08a', 'shocked', 90, 690, 3, { wear: curls('#8a5a34') })}${actor('alien', '#e0b08a', 'gulp', 190, 690, 3, { wear: curls('#c98a3a') })}`,
	},
	66: {
		// Life or death is up to the thumb. It gives likes
		views: [
			[1070, 190, 330],
			[420, 200, 860],
		],
		draw: () =>
			`${sky('#7fb4d9', '#f2dcae')}${box(0, 180, 1600, 470, '#c9a878')}${repeat(3, (r) => repeat(13, (i) => `${path(`M${10 + i * 126} ${310 + r * 140} V${250 + r * 140} Q${56 + i * 126} ${196 + r * 140} ${102 + i * 126} ${250 + r * 140} V${310 + r * 140}Z`, '#7a5a3c')}${dot(36 + i * 126, 290 + r * 140, 17, [RED, BLUE, AMBER, GREEN, PURPLE][(i + r) % 5])}${dot(76 + i * 126, 294 + r * 140, 15, [PINK, TEAL, ORANGE, WHITE][(i * 3 + r) % 4])}`))}${box(0, 620, 1600, 40, '#a8845a')}${ground(660, '#e6c48a', '#f2d8a8')}
			${box(1030, 300, 420, 220, '#8c2f3c', 8)}${path('M1010 300 H1470 L1440 250 H1040Z', '#c9a24a')}${box(1010, 500, 460, 40, '#e9dcc0')}
			${actor('vampiro', '#f0d9c4', 'smug', 1360, 510, 4, { wear: `${repeat(8, (i) => `<g transform="rotate(${-70 + i * 20} 32 30)">${oval(32, 7, 2.6, 5, '#d9b23a')}</g>`)}${jacket('#5f2f7a', WHITE)}` })}
			${move('sway', 1180, 500, at(1190, 440, `${path('M-70 60 V-60 Q-70 -84 -40 -84 H-30 Q-4 -130 -6 -190 Q30 -214 44 -170 Q50 -130 36 -88 H96 Q124 -84 118 -56 Q130 -36 114 -20 Q122 4 104 16 Q106 44 80 46 H-30Z', BLUE)}${box(-112, -74, 50, 140, '#22304f', 8)}${line('M60 -50h54M56 -16h54M52 18h48', '#2f7fd6', 7)}`))}
			<g transform="translate(0 -70)">${shadow(640, 900, 190)}${actor('heroe', '#d9a878', 'hmm', 640, 840, 7, { behind: legs('#d9a878', '#6b4226'), wear: `${path('M10 34 V22 Q10 4 32 4 T54 22 V34 L47 30 V24 H17 V30Z', '#8d99a8')}${path('M28 6 Q32 -12 36 6 L36 14 H28Z', '#a3262e')}${path('M12 48 H52 V58 H12Z', '#6b4226')}${line('M16 50v10M24 50v10M32 50v10M40 50v10M48 50v10', '#c9a06a', 2)}` })}${limb('M780 700 Q860 690 890 620', '#d9a878', 36)}${sword(892, 610, 230, 24)}${limb('M500 700 Q440 710 430 750', '#d9a878', 36)}${dot(400, 750, 92, '#a3262e')}${dot(400, 750, 62, '#c9a24a')}${dot(400, 750, 24, '#a3262e')}</g>
			${actor('tiburon', ORANGE, 'sleepy', 1090, 850, 5.6, { wear: `${line('M12 30h7M12 38h8M52 30h-7M52 38h-8', INK, 3)}${path('M22 40 Q32 34 42 40 Q40 50 32 50 Q24 50 22 40Z', WHITE)}${line('M28 44 q4 4 8 0', INK, 2)}` })}`,
	},
	67: {
		// One kick, and down into... the ball pit
		views: [
			[1010, 580, 330],
			[430, 320, 860],
		],
		draw: () =>
			`${sky('#c9853f', '#f2cf8a')}${sun(300, 260, 90, '#fff0c0')}${repeat(5, (i) => `${box(60 + i * 130, 380, 90, 260, ['#d9a86a', '#c99658'][i % 2])}${box(86 + i * 130, 430, 30, 50, '#7a5230')}`)}${ground(640, '#b87f45', '#e0ad6a')}
			${oval(1140, 760, 380, 110, '#5f3c20')}${oval(1140, 772, 350, 92, '#1a0f0a')}${repeat(64, (i) => dot(1140 + Math.cos(i * 2.4) * 310 * Math.sqrt(i / 64), 790 + Math.sin(i * 2.4) * 62 * Math.sqrt(i / 64), 25, [RED, BLUE, AMBER, GREEN, PINK, PURPLE][i % 6]))}
			${move('bob', 1180, 520, `${actor('mago', '#a8703f', 'shocked', 1130, 640, 5.4, { turn: 38, wear: `${path('M12 24 Q12 2 32 2 T52 24 L48 18 H16Z', '#5f2f7a')}${dot(32, 10, 4, AMBER)}${path('M12 48 H52 V61 H12Z', '#5f2f7a')}` })}${limb('M1160 480 Q1100 400 1130 340', '#5f2f7a', 26)}${limb('M1290 600 Q1380 600 1400 530', '#5f2f7a', 26)}`)}
			${at(1420, 400, `${path('M-50 -40 Q0 -60 50 -40 V40 Q0 56 -50 40Z', '#f3e2b6')}${line('M-30 -16h60M-30 4h60M-30 24h36', '#a8865a', 5)}`, 1, 18)}
			${shadow(560, 830, 190)}${limb('M650 720 Q800 700 960 580', '#d9a878', 48)}${path('M940 540 L990 600 L964 626 L920 590Z', '#6b4226')}${limb('M530 760 V820', '#d9a878', 48)}${box(496, 812, 90, 24, '#6b4226', 8)}
			${actor('heroe', '#d9a878', 'angry', 550, 770, 7.6, { turn: -10, behind: cape('#b3202c'), wear: `${path('M10 46 V22 Q10 3 32 3 T54 22 V46 H46 L44 34 L48 25 H34 V38 H30 V25 H16 L20 34 L18 46Z', '#c98a3a')}${path('M14 4 Q32 -18 52 6 L48 12 Q32 -4 18 10Z', '#b3202c')}${beard('#2b1a12')}` })}${limb('M420 640 Q340 640 330 720', '#d9a878', 34)}${dot(300, 720, 100, '#c98a3a')}${dot(300, 720, 76, '#8a5a24')}${path('M300 666 L340 772 H316 L300 720 L284 772 H260Z', AMBER)}
			${actor('ninja', '#a8703f', 'frozen', 1480, 660, 4, { wear: cap('#5f2f7a') })}`,
	},
	68: {
		// The best arrival in the harbour. The boat, a bit less
		views: [
			[600, 190, 330],
			[480, 60, 860],
		],
		draw: () =>
			`${sky('#4fa8dc', '#dff2e6')}${sun(300, 180, 70)}${cloud(560, 140, 1)}${cloud(1380, 120, 1.2)}${hills(560, '#5f9a6b', 100)}${repeat(5, (i) => `${box(1060 + i * 110, 400 - (i % 2) * 40, 96, 190, ['#f2e0c0', '#e6b89a', '#f2f0e6'][i % 3])}${path(`M${1050 + i * 110} ${404 - (i % 2) * 40} L${1108 + i * 110} ${340 - (i % 2) * 40} L${1166 + i * 110} ${404 - (i % 2) * 40}Z`, '#b85a44')}`)}
			${sea(590, '#3f9ec0', '#155a7a')}
			<g transform="translate(0 64)">${move(
				'sway',
				720,
				760,
				`${line('M740 860 L720 250', DARK_WOOD, 26)}${line('M600 400 H860', DARK_WOOD, 16)}${path('M610 410 Q730 440 850 410 L836 640 Q730 600 622 650Z', '#e6dcc0')}${path('M640 500 l60 -6 v60 l-54 4z', '#c9a87a')}${path('M560 780 Q600 720 660 770 L640 860 H560Z', '#6b4226')}
			${box(660, 244, 124, 20, DARK_WOOD, 6)}${actor('vaquero', '#d9a878', 'proud', 722, 246, 4.6, { wear: `${longHair('#3a2415')}${box(11, 18, 42, 6, '#b3202c')}${tricorn()}${smallMoustache('#3a2415')}${line('M29 50v6M35 50v6', '#3a2415', 2.4)}${jacket('#4a3a4f', WHITE)}` })}${limb('M640 190 Q580 190 560 140', '#4a3a4f', 22)}${limb('M810 190 Q850 200 846 236', '#4a3a4f', 22)}`,
			)}</g>
			${waves(740, '#1f6f94')}${splash(720, 780, 1.1)}${repeat(5, (i) => dot(600 + i * 60, 800 + (i % 2) * 20, 12, '#bfe6f2'))}
			${box(960, 690, 660, 40, '#a8784a', 6)}${repeat(6, (i) => box(990 + i * 110, 730, 30, 170, '#6b4a2c'))}${repeat(8, (i) => line(`M${1000 + i * 80} 692v36`, '#7a5230', 5))}
			${actor('robot', '#e0b08a', 'bored', 1230, 690, 6, { wear: `${path('M12 24 Q12 8 32 8 T52 24 Q56 34 54 42 Q46 38 46 26 H18 Q18 38 10 42 Q8 34 12 24Z', WHITE)}${tricorn()}${jacket('#22304f', WHITE)}` })}${limb('M1110 600 Q1060 590 1050 540', '#22304f', 26)}${at(1030, 490, `${box(-54, -60, 108, 110, '#fff6e0', 4)}${words(0, -10, 44, 'ZONA', BLUE)}${words(0, 34, 44, 'AZUL', BLUE)}`, 1, -8)}${actor('dino', AMBER, 'laugh', 1450, 690, 4)}`,
	},
	69: {
		// All he wanted was the rug back. It really tied the room together
		views: [
			[420, 500, 330],
			[380, 280, 860],
		],
		draw: () =>
			`${sky('#2b1f4a', '#6b3a6f')}${repeat(7, (i) => `${spark(100 + i * 240, 110 + (i % 2) * 60, 1.5, ['#ffd24a', '#ff8ab0', '#9fe0ff'][i % 3])}`)}${box(0, 240, 1600, 180, '#1a1230')}${repeat(4, (i) => `${box(70 + i * 400, 270, 340, 150, '#0d0a1a', 8)}`)}${repeat(4, (k) => repeat(6, (i) => at(140 + k * 400 + i * 40, 412, `${path('M-12 0 Q-20 -40 -8 -60 Q-12 -84 0 -86 Q12 -84 8 -60 Q20 -40 12 0Z', WHITE)}${box(-8, -66, 16, 5, RED)}`)))}
			${path('M0 420 H1600 V900 H0Z', '#d9a45f')}${repeat(5, (i) => line(`M${(i - 2) * 200 + 800} 420 L${(i - 2) * 520 + 800} 900`, '#a8743a', 14))}${repeat(3, (i) => path(`M${700 + i * 100} 560 l16 -30 16 30z`, '#a8743a'))}
			${at(620, 838, `${path('M-420 30 L-330 -60 H330 L420 30Z', '#8c2f3c')}${path('M-360 16 L-294 -46 H294 L360 16Z', '#c9a24a')}${path('M-310 6 L-258 -38 H258 L310 6Z', '#22406b')}${repeat(5, (i) => at(-180 + i * 90, -16, path('M-30 0 L0 -14 L30 0 L0 14Z', i % 2 ? '#c9a24a' : '#b8434a')))}${line('M-420 30 l-12 24 M-340 30 l-8 24 M-250 30 l-6 24 M-150 30 v24 M-50 30v24 M50 30v24 M150 30v24 M250 30l6 24 M340 30l8 24 M420 30l12 24', '#e9dcc0', 6)}`)}
			${actor('zombi', '#e6b894', 'cool', 590, 840, 8.4, { wear: `${longHair('#a8824a')}${beard('#a8824a')}${path('M10 50 L26 48 L32 61 L38 48 L54 50 V62 H10Z', '#c9b8a0')}${path('M26 48 L32 61 L38 48Z', WHITE)}${line('M26 48 L32 61 L38 48', '#a8937a', 2)}${darkGlasses()}` })}
			${limb('M430 700 Q350 660 360 590', '#c9b8a0', 44)}${at(356, 560, `${box(-44, -110, 88, 130, WHITE, 4)}${path('M-44 -110 L-22 -150 H22 L44 -110Z', '#dfe9f2')}${box(-44, -60, 88, 40, BLUE)}${words(0, -28, 34, 'LECHE', WHITE)}`, 1, -8)}${limb('M750 710 Q830 740 850 780', '#c9b8a0', 44)}
			${move('spin', 900, 800, `${dot(900, 800, 62, '#3a5fb0')}${dot(884, 776, 8, INK)}${dot(908, 770, 8, INK)}${dot(900, 794, 8, INK)}${path('M850 830 q40 30 90 8', 'none', 'stroke="#6f94e0" stroke-width="9"')}`, 3)}
			${actor('heroe', '#d9a878', 'angry', 1240, 840, 6.8, { wear: `${box(12, 13, 40, 6, '#5f4a34', 3)}${path('M15 27 H30 V36 H16Z M34 27 H49 L48 36 H34Z', '#e8a83a', 'opacity=".8"')}${beard('#4a3424')}${jacket('#7a7a4f', '#5f5f3f')}` })}${actor('fantasma', '#e6c7a8', 'gulp', 1460, 840, 5, { wear: `${quiff('#6b4226')}${jacket('#c98a9c', WHITE)}` })}`,
	},
	70: {
		// He dropped something important down there. The remote, obviously
		views: [
			[590, 180, 340],
			[400, 290, 860],
		],
		draw: () =>
			`${tiles(0, 0, 1600, 700, 80, '#a8b08a', 'rgba(40,50,20,.28)')}${repeat(9, (i) => oval(90 + i * 190, 90 + ((i * 233) % 520), 60 + (i % 3) * 30, 34, '#7a7f4a', 'opacity=".35"'))}${ground(700, '#6b6a4f', '#8a8a68')}${repeat(5, (i) => oval(200 + i * 300, 800 + (i % 2) * 40, 100, 18, '#8fa8a0', 'opacity=".5"'))}
			${at(330, 700, `${box(-150, -560, 300, 560, '#5f7a6b', 4)}${box(-110, -520, 220, 220, '#6f8c7a')}${line('M-80 -470 l40 30 M-60 -400 q40 -30 90 0 M20 -460 l40 50', '#3f5246', 8)}${words(0, -180, 60, 'FUERA DE', '#2b3a30')}${words(0, -116, 60, 'SERVICIO', '#2b3a30')}${dot(116, -250, 12, AMBER)}`)}
			${box(660, 250, 300, 170, '#e6e6d2', 16)}${box(640, 236, 340, 30, '#d2d2ba', 10)}${line('M940 300 h60 v160', '#8a8f7a', 10)}${dot(1000, 470, 14, WOOD)}${path('M770 420 H850 V540 H770Z', '#e6e6d2')}
			${move('sway', 810, 560, `${limb('M780 600 Q700 470 720 340 L640 260', '#4a6a94', 52)}${limb('M840 600 Q900 480 890 340 L980 290', '#4a6a94', 52)}${path('M600 230 L660 206 L682 268 L640 290Z', WHITE)}${line('M620 250l40 -14', RED, 9)}${path('M1014 250 L962 236 L956 306 L1000 320Z', WHITE)}${line('M1000 272l-36 -6', RED, 9)}`)}
			${oval(810, 580, 230, 62, '#f2f2e0')}${oval(810, 580, 180, 40, '#5f6a3a')}${path('M580 580 Q580 720 700 770 L680 880 H940 L920 770 Q1040 720 1040 580 Q1030 650 810 650 Q590 650 580 580Z', '#f2f2e0')}${path('M640 660 Q680 740 740 762', 'none', 'stroke="#c9c9a8" stroke-width="12"')}${path('M610 590 q20 30 6 70 q-16 -20 -6 -70z M960 600 q24 40 6 90 q-18 -30 -6 -90z', '#8a8a4a')}${splash(700, 590, 0.7, '#9fb07a')}${splash(930, 590, 0.6, '#9fb07a')}
			${actor('pulpo', TEAL, 'nervous', 1260, 860, 5.6)}${limb('M1160 780 Q1110 760 1110 720', TEAL, 24)}${at(1110, 690, `${dot(0, 0, 44, WHITE)}${dot(0, 0, 17, '#c9c9b8')}${path('M30 30 L64 110 L20 116 L0 40Z', WHITE)}`)}${actor('robot', ORANGE, 'angry', 1480, 860, 4.6, { wear: cap(BLUE) })}${at(1380, 860, `${line('M0 0V-130', WOOD, 11)}${path('M-44 -10 Q-44 -60 0 -60 T44 -10Z', RED)}`)}`,
	},
	71: {
		// Small pleasures: cracking the crust. With a hammer, this time
		views: [
			[640, 610, 330],
			[400, 290, 860],
		],
		draw: () =>
			`${room('#a3343a', '#5a3a24', 740)}${repeat(9, (i) => line(`M${i * 200} 0V714`, '#b8434a', 20))}${box(0, 480, 1600, 20, '#6b1f24')}${windowPane(930, 90, 440, 340, '#9fd0b8', '#3f6b4a')}${path('M1230 424 L1264 180 H1276 L1310 424 H1290 L1276 340 H1264 L1250 424Z', '#5a6b60')}${line('M1246 330h48', '#5a6b60', 9)}
			${frame(300, 250, 200, 240, '#f2e0b8', '#c9a24a')}${actor('dino', '#3f8f6b', 'happy', 300, 360, 3, { wear: bow(RED) })}
			${actor('fantasma', '#ffe6d6', 'smug', 740, 790, 9, { wear: `${bob('#17120f')}${path('M17 27 Q24 20 47 27 V22 Q32 14 17 22Z', '#17120f')}${path('M12 50 Q32 58 52 50 V62 H12Z', '#3f7a4a')}${dot(32, 56, 2.4, RED)}` })}
			${cloth(800, 890, 920, 130, '#f4efe2')}${repeat(6, (i) => box(370 + i * 160, 770, 70, 20, RED, 0, 'opacity=".5"'))}
			${at(800, 768, `${oval(0, 0, 150, 26, WHITE)}${path('M-110 -46 H110 L92 0 H-92Z', '#f6efe0')}${oval(0, -46, 110, 22, '#c9822a')}${path('M-60 -54 L-20 -44 L-34 -32 L8 -38 L20 -54 L60 -42', 'none', 'stroke="#5f3510" stroke-width="6"')}`)}${limb('M910 700 Q1010 690 1000 600', '#3f7a4a', 44)}${move('swing', 1000, 600, at(1000, 590, `${line('M0 10 L-110 -60', WOOD, 16)}${path('M-150 -110 L-88 -74 L-112 -32 L-174 -68Z', '#8d99a8')}`, 1, -14))}${spark(880, 640, 0.8)}${spark(760, 660, 0.6)}
			${actor('mago', '#f0c9a0', 'proud', 1260, 800, 4.4, { wear: `${path('M14 18 L32 -18 L50 18Z', RED)}${beard(WHITE)}` })}${at(1150, 776, `${box(-40, -66, 80, 66, WOOD, 8)}${box(-26, -52, 30, 22, '#9fd0e6', 2)}${line('M-16 -66 v-14 h32 v14', DARK_WOOD, 7)}`)}`,
	},
	72: {
		// The eyes in the hands. Handy for finding the grapes, which are not to be touched
		views: [
			[520, 190, 320],
			[380, 130, 860],
		],
		draw: () =>
			`${sky('#3a1410', '#8c3a1f')}${repeat(5, (i) => path(`M${i * 330 - 20} 620 V300 Q${135 + i * 330} 60 ${290 + i * 330} 300 V620Z`, i % 2 ? '#5f2416' : '#6b2a1a'))}${glow(800, 300, 520, '#ff9a3a', 0.45)}${ground(640, '#3a1a14')}
			${box(740, 250, 260, 500, '#4a2418', 16)}${path('M740 260 L770 180 L800 250 L870 160 L940 250 L970 180 L1000 260Z', '#4a2418')}
			${actor('fantasma', '#f0dccb', 'evil', 870, 720, 9, { wear: `${box(14, 18, 36, 20, '#f0dccb', 6)}${line('M18 24 q14 4 28 0 M18 30 q14 4 28 0 M20 36 q4 3 8 1', '#cfae9c', 1.4)}${line('M30.5 38v2M34 38v2', '#8a6a5a', 1.6)}` })}
			${[
				[640, 270],
				[1100, 270],
			]
				.map(
					([x, y], i) =>
						`${limb(i ? 'M1020 620 Q1130 560 1100 360' : 'M720 620 Q610 560 640 360', '#f0dccb', 36)}${line([-60, -32, 0, 32, 58].map((a) => `M${x} ${y} L${x + a * 1.1} ${y - 104 + Math.abs(a) * 0.6}`).join(' '), '#f0dccb', 22)}${dot(x, y + 20, 62, '#f0dccb')}${oval(x, y + 20, 42, 28, WHITE)}${dot(x + (i ? -12 : 12), y + 20, 17, '#8c2f2a')}${dot(x + (i ? -12 : 12), y + 20, 8, INK)}`,
				)
				.join('')}
			${path('M60 900 L180 700 H1420 L1540 900Z', '#8c2530')}${path('M180 700 H1420 L1432 724 H168Z', '#c9a24a')}${at(
				500,
				790,
				`${oval(0, 0, 110, 24, '#c9a24a')}${[
					[-40, -30],
					[0, -30],
					[40, -30],
					[-20, -62],
					[20, -62],
					[0, -92],
				]
					.map(([x, y]) => dot(x, y, 24, '#6b3a9a'))
					.join('')}${line('M0 -116 q10 -20 26 -22', '#4f8f3f', 7)}`,
			)}${cake(800, 830, 1.1)}${at(1120, 800, `${oval(0, 0, 130, 24, '#c9a24a')}${path('M-90 -8 Q-80 -80 10 -80 Q90 -70 90 -8Z', '#b8743a')}${line('M90 -30 L140 -60', '#f3ead2', 14)}`)}${candle(340, 780, 110)}${candle(1290, 780, 110)}
			${actor('ninja', '#f2cfb4', 'gulp', 250, 860, 5.4, { wear: `${bob('#2b1a12')}${jacket('#3f6b4a', WHITE)}` })}${limb('M340 790 Q400 790 430 750', '#3f6b4a', 24)}${actor('alien', '#9ad98a', 'shocked', 1440, 620, 2.6, { behind: path('M32 30 L0 8 L8 40Z M32 30 L64 8 L56 40Z', '#dff6ff', 'opacity=".7"') })}`,
	},
	73: {
		// The street is folding over them, and nobody knows if the nap is over
		views: [
			[1060, 540, 330],
			[380, 340, 860],
		],
		draw: () =>
			`${sky('#8fa8b8', '#dfe6e6', '#8fa8b8')}${skyline(720, '#6f8494', '#ffe9b8', 12, 120, 330)}<g transform="translate(1600 0) rotate(180) translate(0 -140)">${skyline(180, '#5f7484', '#ffe9b8', 14, 130, 330)}</g>${box(0, 0, 1600, 40, '#4a5a68')}${path('M1600 0 Q1380 360 1600 720Z', '#54687a')}${path('M0 0 Q220 360 0 720Z', '#54687a')}${line('M120 20 h80 M320 20 h80 M520 20 h80 M720 20h80 M920 20h80 M1120 20h80 M1320 20h80', '#ffe27a', 7)}<g transform="translate(560 40) rotate(180) translate(-560 0)">${car(560, 0, 0.34, RED, '#9c2a30')}</g><g transform="translate(1040 40) rotate(180) translate(-1040 0)">${car(1040, 0, 0.34, AMBER, '#b88420')}</g>
			${ground(720, '#55616e', '#8a97a5')}${sofa(620, 850, 1.05, '#7a5a8a', '#543a63')}
			${actor('vampiro', '#e9c0a0', 'sleepy', 420, 790, 4.8, { wear: `${quiff('#c98a3a')}${suit('#3a3f4b', BLUE)}` })}${actor('robot', '#d9a878', 'sleepy', 620, 790, 4.8, { wear: `${quiff('#2b1a12')}${suit('#5a4a3f', RED)}` })}${actor('pulpo', '#f0c9b0', 'sleepy', 820, 790, 4.8, { wear: longHair('#4a2a1a') })}${line('M420 830 Q520 880 620 830 T820 830 Q940 860 1000 800', '#c9d0d6', 6)}${box(970, 770, 90, 56, '#c9d0d6', 8)}${dot(996, 798, 11, RED)}${dot(1030, 798, 11, GREEN)}
			${table(1220, 890, 300, 130)}${move('sway', 1220, 748, at(1220, 744, `${path('M-80 -96 Q0 -130 80 -96 Q50 -40 8 -16 L0 4 L-8 -16 Q-50 -40 -80 -96Z', '#b9852f')}${oval(0, -98, 80, 19, '#e6b85a')}${line('M0 -104 V-176', '#b9852f', 15)}${dot(0, -180, 12, '#e6b85a')}${line('M-52 -70 Q0 -44 52 -70', '#f6dc9a', 7)}`), 0.7)}${speed(1330, 620, 60)}${actor('fantasma', '#f0cfae', 'hmm', 1460, 850, 5, { wear: `${quiff('#8a5a34')}${suit('#22304f', AMBER)}` })}`,
	},
	74: {
		// Five at the controls and only one remote
		views: [
			[690, 620, 330],
			[380, 340, 860],
		],
		draw: () =>
			`${sky('#3a2a6b', '#a86fb8', '#f2b0c0')}${box(180, 60, 1240, 400, '#bfe3f2', 200)}${box(210, 90, 1180, 340, '#8fc8e6', 170)}${cloud(480, 240, 1.1)}${cloud(1120, 200, 1.3)}${sun(800, 230, 60)}${repeat(2, (s) => repeat(10, (i) => dot(s ? 1480 + (i % 2) * 70 : 50 + (i % 2) * 70, 110 + Math.floor(i / 2) * 110, 30, [AMBER, BLUE, RED, GREEN, PURPLE][(i * 3 + s) % 5])))}
			${ground(640, '#5a3f8a', '#8a6ab8')}
			${actor('fantasma', AMBER, 'ecstatic', 640, 800, 6.4, { wear: `${path('M11 26 Q8 4 24 6 Q30 -4 40 4 Q56 4 53 26 L46 16 L38 20 L30 13 L20 20Z', '#3a6fd0')}${path('M12 50 H52 V58 H12Z', '#a3d94a')}` })}${actor('pulpo', '#4f8fe0', 'crying', 360, 830, 5.8, { wear: `${bob('#2f5fae')}${roundGlasses()}${box(11, 48, 42, 12, WHITE, 5)}` })}${actor('zombi', RED, 'angry', 1000, 800, 5.6, { wear: `${flame(32, 14, 0.2)}${flame(22, 15, 0.14)}${flame(42, 15, 0.14)}${suit('#f2efe6', '#8c2530')}` })}${actor('ninja', GREEN, 'bored', 1230, 820, 5.4, { wear: `${longHair('#3f8f4a')}${path('M12 50 H52 V61 H12Z', '#3f8f4a')}${scarf(PINK)}` })}${actor('alien', PURPLE, 'nervous', 1430, 830, 5, { wear: `${bowTie(RED)}${line('M14 53h36M14 57h36', '#e6dcc0', 2)}` })}
			${path('M420 900 L480 770 Q800 730 1120 770 L1180 900Z', '#e6e0f2')}${path('M480 770 Q800 730 1120 770 L1126 786 Q800 748 474 786Z', WHITE)}${repeat(7, (i) => dot(560 + i * 80, 830 + (i % 2) * 24, 17, [RED, AMBER, GREEN, BLUE, PINK][i % 5]))}${line('M930 800 V740', '#8d99a8', 11)}${dot(930, 736, 17, RED)}
			${limb('M760 690 Q800 690 820 720', AMBER, 24)}${limb('M890 690 Q870 690 860 720', RED, 24)}${move('shake', 842, 700, remote(842, 700, 0.8, 24))}`,
	},
	75: {
		// Dawn of a new era: somebody has invented the fridge
		views: [
			[240, 560, 330],
			[420, 230, 860],
		],
		draw: () =>
			`${sky('#2b2350', '#c9603f', '#ffd08a')}${sun(820, 560, 90, '#fff0c0')}${path('M0 620 L180 540 L330 590 L520 500 L700 610 L900 580 L1120 480 L1300 590 L1460 540 L1600 600 V900 H0Z', '#6b3f34')}${ground(680, '#a8683f', '#c98a55')}${repeat(6, (i) => oval(140 + i * 280, 820 + (i % 2) * 40, 70, 18, '#8a5433'))}
			${glow(840, 430, 460, '#dff0ff', 0.35)}${shadow(840, 786, 190)}${box(700, 130, 280, 650, '#11131a', 6)}${box(700, 130, 36, 650, '#1d212c', 6)}${line('M704 360 H976', '#333a4a', 7)}${box(926, 240, 14, 90, '#8d99a8', 7)}${box(926, 400, 14, 130, '#8d99a8', 7)}${at(800, 250, `${box(-36, -40, 72, 80, '#fff6e0', 3)}${line('M-22 -18h44M-22 0h44M-22 18h26', '#8a949e', 5)}${dot(0, -40, 9, RED)}`, 1, -6)}${heart(860, 460, 0.6)}${path('M790 440 q20 -30 40 -8 q-4 30 -40 8z', AMBER)}
			${ape(330, 860, 6, 'starstruck')}${ape(560, 820, 5, 'shocked')}${ape(1130, 830, 5.4, 'hmm', true)}${ape(1400, 860, 6, 'ecstatic', true)}${limb('M1470 720 Q1540 640 1500 540', '#5a4030', 30)}${move('spin', 1420, 330, at(1420, 330, `${box(-70, -11, 140, 22, '#f3ead2', 10)}${dot(-72, -14, 18, '#f3ead2')}${dot(-72, 14, 18, '#f3ead2')}${dot(72, -14, 18, '#f3ead2')}${dot(72, 14, 18, '#f3ead2')}`, 1, 30), 4)}
			${limb('M660 720 Q690 690 716 700', '#5a4030', 26)}`,
	},
	76: {
		// So this was the beach all along. And she forgot the sun cream
		views: [
			[1060, 330, 330],
			[430, 260, 860],
		],
		draw: () =>
			`${sky('#5fa8cf', '#f2e6c4')}${path('M0 620 V180 Q120 150 200 300 Q260 420 380 470 L470 620Z', '#a88a5f')}${path('M0 620 V260 Q100 260 150 380 Q200 480 300 620Z', '#8f734c')}${sea(560, '#4f9ec0', '#2a6f94')}${path('M0 680 Q400 620 800 690 T1600 640 V900 H0Z', '#e9cf94')}
			<g transform="rotate(14 1180 700)">${limb('M1330 520 Q1420 380 1400 190', '#6fb8a0', 62)}${path('M1350 190 H1450 L1430 130 H1370Z', '#5a9c86')}${flame(1400, 130, 1)}${path('M1010 720 Q1000 560 1100 520 H1280 Q1380 560 1370 720Z', '#6fb8a0')}${line('M1080 560 Q1120 640 1100 720 M1180 540 V720 M1280 560 Q1240 640 1270 720', '#5a9c86', 11)}${actor('pulpo', '#7cc4ac', 'hmm', 1190, 560, 6.4, { wear: `${[-58, -35, -12, 12, 35, 58].map((a) => `<g transform="rotate(${a} 32 24)">${path('M29 6 L32 -16 L35 6Z', '#6fb8a0')}</g>`).join('')}${path('M12 22 Q32 10 52 22 V16 Q32 4 12 16Z', '#5a9c86')}${darkGlasses()}${oval(32, 39, 4, 2.6, '#f07a6a')}${oval(18, 41, 5, 3, '#f07a6a', 'opacity=".8"')}${oval(46, 41, 5, 3, '#f07a6a', 'opacity=".8"')}` })}</g>
			${path('M860 770 Q960 680 1120 720 Q1290 670 1480 760 L1600 740 V900 H840Z', '#e9cf94')}${umbrella(1500, 800, 0.9)}
			${shadow(560, 850, 120)}${actor('zombi', '#e0b08a', 'crying', 560, 840, 5.4, { wear: `${bob('#8a6a3c')}${beard('#8a6a3c')}${path('M12 54 H52 V62 H12Z', '#8a6a4a')}` })}${limb('M650 760 Q740 760 760 840', '#e0b08a', 28)}${limb('M460 760 Q390 780 400 850', '#e0b08a', 28)}
			${at(250, 830, `${oval(0, -130, 130, 62, '#5f4030')}${line('M-90 -90V0M-50 -90V0M60 -90V0M96 -90V0', '#5f4030', 24)}${path('M90 -160 L150 -280 L220 -260 L240 -210 L180 -210 L140 -110Z', '#5f4030')}${path('M140 -290 L90 -180 L120 -190 L164 -284Z', '#2b1a12')}${path('M150 -276 l-4 -26 20 14z', '#5f4030')}${dot(182, -246, 7, INK)}${line('M-128 -140 Q-170 -90 -150 -30', '#2b1a12', 16)}`)}`,
	},
	77: {
		// Everyone at the table, worried: there is no mash left for anybody else
		views: [
			[660, 490, 330],
			[380, 270, 860],
		],
		draw: () =>
			`${room('#c9a678', '#6b4a34', 740)}${repeat(9, (i) => line(`M${i * 200} 0V714`, '#bb9768', 22))}${windowPane(510, 70, 580, 330, '#0f1638')}${repeat(12, (i) => dot(540 + ((i * 97) % 520), 90 + ((i * 53) % 180), 3, WHITE))}${path('M640 392 L740 250 H860 L960 392Z', '#1f2a4f')}
			${move('glow', 800, 180, `${glow(800, 190, 200, '#ffd98f', 0.8)}${oval(800, 190, 130, 30, '#c9d6e6')}${path('M740 180 Q750 130 800 130 T860 180Z', '#e6f0fa')}${repeat(6, (i) => dot(700 + i * 40, 196, 10, [RED, AMBER, GREEN, BLUE, PINK, ORANGE][i]))}`)}<g stroke="${WHITE}" stroke-width="16"><path d="M800 70v330M510 235h580"/></g>
			${actor('heroe', '#e6b894', 'starstruck', 1120, 800, 7.4, { wear: `${quiff('#6b4a34')}${jacket('#8c3a3a', '#8c3a3a')}${line('M14 52h14M38 52h12M14 57h14M38 57h12', '#22304f', 2)}` })}${actor('pulpo', '#f2cfb4', 'sad', 420, 790, 6, { wear: bob('#d9a84a') })}${actor('robot', '#f2c79b', 'hmm', 220, 810, 4.6, { wear: quiff('#a8672a') })}${actor('alien', '#f2c79b', 'crying', 1410, 810, 4.6, { wear: plaits('#a8672a') })}
			${box(100, 760, 1400, 40, '#b87f4a', 10)}${box(140, 800, 1320, 100, '#8a5a34')}
			${at(800, 760, `${oval(0, 0, 250, 32, WHITE)}${oval(0, -4, 200, 22, '#dfe6ea')}${path('M-190 -6 Q-120 -40 -96 -140 Q-84 -236 -60 -244 H60 Q84 -236 96 -140 Q120 -40 190 -6Z', '#f6e6b0')}${line('M-60 -230 Q-76 -130 -130 -30 M-24 -236 Q-30 -120 -50 -20 M16 -236 Q20 -120 30 -20 M54 -232 Q70 -130 110 -30', '#dcc482', 11)}${oval(0, -244, 62, 13, '#fff4cc')}`)}${limb('M1010 690 Q960 660 930 600', '#8c3a3a', 36)}${line('M930 600 L880 540', '#c9d0d6', 11)}${oval(870, 528, 17, 25, '#c9d0d6', 'transform="rotate(-40 870 528)"')}
			${[
				[420, 760],
				[1290, 760],
			]
				.map(([x, y]) => oval(x, y, 90, 14, WHITE))
				.join('')}${dot(400, 744, 11, GREEN)}${dot(426, 746, 11, GREEN)}`,
	},
	78: {
		// Fifteen miles wide, and it still asks if it may park here
		views: [
			[640, 610, 330],
			[380, 330, 860],
		],
		draw: () =>
			`${sky('#3a4a6b', '#c98a6a')}${skyline(740, '#4f5a73', '#ffd98f', 15, 70, 190)}
			${path('M-80 150 Q800 -130 1680 150 L1500 250 Q800 330 100 250Z', '#4a525f')}${path('M100 250 Q800 330 1500 250 L1240 300 Q800 350 360 300Z', '#343a45')}${repeat(14, (i) => box(190 + i * 92, 196 + Math.sin(i * 0.48) * 26, 34, 16, i % 3 ? '#9fe0c0' : '#ffe08a', 4))}${line('M240 130 Q800 -10 1360 130 M420 90 Q800 20 1180 90', '#5f6877', 9)}${oval(800, 318, 130, 22, '#c9fff0')}
			${move('glow', 800, 320, `${path('M720 320 H880 L930 640 H670Z', '#9ff2e0', 'opacity=".75"')}${path('M770 320 H830 L850 640 H750Z', WHITE, 'opacity=".8"')}`, 0.8)}${glow(800, 620, 300, '#dffff6', 0.7)}
			${ground(760, '#4f8a4a', '#6fae62')}${box(420, 590, 760, 190, '#f6f4ee')}${box(400, 570, 800, 26, WHITE)}${repeat(8, (i) => box(450 + i * 92, 630, 40, 70, '#5f7a94', 3))}${box(680, 560, 240, 220, '#fffdf6')}${path('M660 564 L800 500 L940 564Z', WHITE)}${repeat(5, (i) => box(694 + i * 48, 580, 17, 190, '#e0ddd2'))}${line('M800 500 V440', '#8d99a8', 7)}${path('M800 440 h60 v34 h-60z', BLUE)}
			${[520, 1090].map((x, i) => flame(x, 580, 0.8 + i * 0.2)).join('')}
			${actor('alien', GREEN, 'hmm', 1010, 320, 2.8)}${at(1120, 420, `${path('M-110 -50 H110 V36 H-40 L-90 76 L-80 36 H-110Z', WHITE)}${words(0, 12, 52, '¿APARCO?', INK)}`)}
			${actor('heroe', '#a8703f', 'shocked', 330, 870, 5, { wear: cap('#4f5a3a') })}${actor('vampiro', '#f0cfae', 'gulp', 1290, 870, 5, { wear: `${quiff('#8a8f99')}${suit('#22304f', RED)}` })}${actor('ninja', '#e6b894', 'chatter', 1480, 870, 4.2, { wear: roundGlasses() })}`,
	},
	79: {
		// Look here, please. Now nobody remembers where the car is
		views: [
			[780, 360, 320],
			[420, 230, 840],
		],
		draw: () =>
			`${sky('#0f1430', '#2f3a66')}${skyline(740, '#1c2444', '#ffe08a', 27, 160, 420)}${ground(740, '#2a2f45', '#4a5170')}${line('M0 830 h120 M220 830h120 M440 830h120 M660 830h120 M880 830h120 M1100 830h120 M1320 830h120 M1540 830h60', '#c9b45a', 9)}
			${move('glow', 950, 400, `${glow(950, 400, 420, '#ffffff', 0.9)}${repeat(10, (i) => `<g transform="rotate(${i * 36} 950 400)">${path('M942 360 L950 210 L958 360Z', WHITE, 'opacity=".8"')}</g>`)}`, 0.9)}
			${actor('fantasma', '#7a4a30', 'smug', 660, 850, 7.6, { wear: `${path('M12 24 Q12 6 32 6 T52 24 L50 18 H14Z', '#17120f')}${darkGlasses()}${suit(INK, INK)}` })}${limb('M800 720 Q920 680 944 560', INK, 40)}${dot(946, 540, 24, '#8a5a3c')}${box(934, 420, 30, 116, '#c9d0d6', 8)}${dot(949, 414, 17, RED)}
			${actor('zombi', '#e0b898', 'bored', 340, 860, 7.2, { wear: `${path('M12 26 Q12 6 32 6 T52 26 L48 18 L32 15 L16 18Z', '#5f4a3a')}${darkGlasses()}${suit(INK, INK)}${line('M17 41 q-2 5 0 8 M47 41 q2 5 0 8', '#b98a6a', 1.4)}` })}
			${actor('pulpo', PINK, 'dizzy', 1200, 850, 5.6, { wear: curls('#c98a3a') })}${actor('dino', TEAL, 'dizzy', 1420, 850, 5)}${words(1110, 560, 70, '?', AMBER)}${words(1310, 540, 90, '?', AMBER)}${words(1500, 570, 70, '?', AMBER)}
			${at(500, 860, `${box(-36, -50, 72, 50, '#c98d55', 4)}${actor('alien', GREEN, 'whistle', 0, -44, 1.5)}${box(-36, -50, 72, 50, '#c98d55', 4)}`)}`,
	},
	80: {
		// He sailed to the horizon and scratched the paint
		views: [
			[1000, 600, 330],
			[520, 300, 860],
		],
		draw: () =>
			`${sky('#6fb8ea', '#cfeaf7')}${cloud(300, 180, 1.4)}${cloud(720, 110, 1)}${cloud(980, 300, 1.2)}${cloud(1450, 150, 1.1)}${box(1120, 0, 480, 900, '#7fc2ec')}${cloud(1380, 420, 1.1, '#eef8fd')}${line('M1120 0 V900', '#5fa4d0', 7)}${line('M1280 0V900M1440 0V900', '#6fb4de', 4)}
			${at(260, 90, `${box(-60, -60, 120, 70, '#3a4250', 10)}${path('M-44 10 H44 L70 70 H-70Z', '#fff6c8')}${line('M0 -60V-100', '#3a4250', 12)}`, 1, -20)}
			${repeat(6, (i) => box(1230 + i * 40, 660 - i * 54, 400, 60, i % 2 ? '#a8d8f2' : '#b9e0f5'))}${box(1440, 130, 100, 210, INK, 4)}${box(1430, 120, 120, 222, 'none', 4, 'stroke="#e9f6fd" stroke-width="10"')}${at(1490, 90, `${box(-76, -32, 152, 50, GREEN, 8)}${words(0, 10, 42, 'SALIDA', WHITE)}`)}
			${sea(700, '#3f8fc0', '#1f5f90')}
			${move('bob', 800, 720, `${line('M780 700 V200', DARK_WOOD, 18)}${path('M800 220 Q1010 430 1030 640 H800Z', WHITE)}${path('M760 260 Q620 460 590 640 H760Z', '#f2efe6')}${path('M460 680 H1180 L1100 800 Q820 830 560 800Z', WHITE)}${path('M466 690 H1170 L1160 712 H478Z', '#b8342a')}`)}
			${path('M1120 640 L1180 600 L1210 660 L1250 650 L1226 710 L1270 740 L1200 756 L1180 800 L1120 770Z', '#1f2a38')}${path('M1108 680 H1180 L1150 720 H1108Z', WHITE)}${line('M1210 660 L1270 610 M1226 710 L1300 700 M1180 600 L1190 540', '#4f94c0', 6)}
			${actor('ninja', '#f0c9a0', 'ecstatic', 660, 690, 5.6, { wear: `${quiff('#8a5a34')}${jacket('#3a4250', WHITE)}${box(12, 17, 40, 1, '#8a5a34')}` })}${limb('M760 590 Q840 560 850 480', '#3a4250', 24)}${waves(780, '#17507c')}
			${actor('robot', ORANGE, 'nervous', 1390, 860, 4.6, { wear: cap(WHITE) })}${limb('M1310 780 Q1270 760 1270 720', ORANGE, 20)}${at(1266, 690, `${box(-14, -60, 28, 70, WOOD, 6)}${box(-34, -96, 68, 42, '#7fc2ec', 6)}`, 1, -18)}`,
	},
}
