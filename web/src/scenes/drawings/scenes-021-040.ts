// Scenes 21 to 40. Which film each one plays is in `catalog.ts`.
import {
	AMBER,
	actor,
	at,
	BLUE,
	balloon,
	bareTree,
	bench,
	bob,
	bow,
	bowTie,
	box,
	candle,
	cap,
	clock,
	cloud,
	curls,
	curtains,
	DARK_WOOD,
	darkGlasses,
	dot,
	dress,
	ears,
	fade,
	flower,
	frame,
	GREEN,
	glow,
	gown,
	ground,
	heart,
	horns,
	INK,
	jacket,
	legs,
	limb,
	line,
	longHair,
	moon,
	mountains,
	move,
	note,
	ORANGE,
	oval,
	overalls,
	PINK,
	PURPLE,
	palm,
	path,
	pointyEars,
	RED,
	repeat,
	room,
	roundGlasses,
	type Scene,
	scarf,
	scatter,
	sea,
	shadow,
	sky,
	skyline,
	smoke,
	snow,
	sofa,
	spark,
	splash,
	spotlight,
	stars,
	stones,
	suit,
	sun,
	TEAL,
	tiles,
	topHat,
	tree,
	WHITE,
	WOOD,
	waves,
	windowPane,
	words,
} from '../kit'

export const scenes: Record<number, Scene> = {
	21: {
		// Singing on the rock, combing her hair with a fork
		views: [
			[540, 250, 340],
			[440, 120, 800],
		],
		draw: () =>
			`${sky('#2a5f9e', '#79c3e6', '#ffe3b0')}${sun(1260, 430, 80, '#fff0b8')}${cloud(320, 170, 1.1)}${at(1180, 520, `${path('M-60 0 L-46 -120 L0 -160 L46 -120 L60 0Z', '#8b93b8')}`)}${sea(520, '#3f9fc4', '#12476e')}
			${splash(760, 560, 3.1, '#e6f8ff')}${path('M420 900 Q440 700 620 690 Q760 620 900 680 Q1120 700 1180 900Z', '#4c4f63')}${path('M620 690 Q760 620 900 680 L860 730 Q740 680 650 730Z', '#6a6e86')}
			${move('sway', 800, 720, `${actor('pulpo', '#ffd3b8', 'dance', 790, 640, 5.8, { behind: path('M4 62 Q-12 6 30 2 Q64 -4 62 36 Q66 56 76 64 Q58 66 50 56Z', '#d8332f'), wear: `${path('M10 30 Q6 4 34 4 Q58 4 56 28 Q46 12 32 16 Q16 14 10 30Z', '#d8332f')}${dot(24, 53, 6, PURPLE)}${dot(40, 53, 6, PURPLE)}` })}${path('M690 620 H890 Q900 720 1010 740 Q1080 750 1100 700 Q1180 690 1190 770 Q1130 760 1110 790 Q900 850 740 760 Q690 710 690 620Z', '#2fae8a')}${line('M740 660q24 20 48 0t48 0M760 710q24 20 48 0t48 0t48 0M880 760q24 20 48 0t48 0', '#1f8468', 6)}`)}
			${limb('M690 560 Q600 540 620 440', '#ffd3b8', 24)}${at(622, 420, `${box(-7, -10, 14, 120, '#dfe6ee', 6)}${path('M-26 -96 V-40 Q-26 -14 0 -10 Q26 -14 26 -40 V-96 H14 V-46 H6 V-96 H-6 V-46 H-14 V-96Z', '#dfe6ee')}`, 1, 24)}
			${actor('tiburon', '#f6c52e', 'laugh', 1330, 820, 2.8)}${actor('alien', RED, 'starstruck', 320, 850, 3)}${note(1010, 300)}${note(1100, 380, 0.8)}`,
	},
	22: {
		// A flight over the domes, with a stop at the lights
		views: [
			[1130, 190, 320],
			[520, 230, 820],
		],
		draw: () =>
			`${sky('#141a4a', '#4b3b8f', '#b06aa8')}${stars(80, 500)}${moon(330, 220, 120)}${repeat(5, (i) => `${box(40 + i * 340, 740, 170, 200, '#2a2360')}${path(`M${30 + i * 340} 740 Q${20 + i * 340} 650 ${125 + i * 340} 580 Q${230 + i * 340} 650 ${220 + i * 340} 740Z`, i % 2 ? '#3b4fa0' : '#5a3f95')}${line(`M${125 + i * 340} 580 v-40`, AMBER, 8)}${box(250 + i * 340, 660, 50, 260, '#221c52')}${path(`M${244 + i * 340} 660 L${275 + i * 340} 600 L${306 + i * 340} 660Z`, AMBER)}`)}
			${move('bob', 760, 540, `${path('M420 560 Q560 500 760 570 T1120 540 L1180 620 Q980 680 790 640 T480 650Z', '#7a2f8f')}${path('M450 574 Q580 524 770 590 T1110 560 L1146 608 Q960 656 790 622 T490 634Z', '#c9489b')}${repeat(4, (i) => dot(560 + i * 150, 600 - (i % 2) * 12, 16, AMBER))}${line('M420 560l-34 -14M480 650l-36 20M1120 540l34 -26M1180 620l40 6', AMBER, 10)}${actor('heroe', '#d9a066', 'smug', 660, 590, 5.2, { wear: `${path('M14 20 Q14 2 34 0 Q52 2 50 20 Q40 12 14 20Z', '#1b1620')}${jacket('#6b3fa0', '#d9a066')}${box(24, 5, 18, 8, RED, 4)}` })}${actor('pulpo', '#d9a066', 'starstruck', 900, 590, 5, { wear: `${longHair('#1b1620')}${box(14, 15, 36, 5, '#3bb6c9', 2)}${dot(32, 17, 4, BLUE)}` })}`)}
			${line('M1290 560 V330', '#2b2f3b', 18)}${box(1236, 200, 108, 250, '#1b1f2a', 20)}${dot(1290, 245, 30, RED)}${glow(1290, 245, 110, '#ff5d5d', 0.7)}${dot(1290, 322, 30, '#4a3d1b')}${dot(1290, 398, 30, '#1f3f2a')}${cloud(1290, 590, 0.9, '#8b7bc0')}${cloud(240, 480, 0.8, '#6b5bab')}`,
	},
	23: {
		// To infinity, tied to a rocket with a receipt still on it
		views: [
			[720, 240, 340],
			[480, 130, 800],
		],
		draw: () =>
			`${sky('#3b8fe0', '#bfe6ff')}${repeat(6, (i) => cloud(140 + i * 280, 130 + ((i * 190) % 560), 0.8 + (i % 3) * 0.25))}${skyline(900, '#9cc4e6', '#e9f6ff', 12, 60, 180)}
			${move(
				'bob',
				800,
				420,
				`${at(620, 560, `${box(-46, -250, 92, 250, RED, 10)}${path('M-46 -250 L0 -330 L46 -250Z', WHITE)}${path('M-46 -60 L-92 20 H-46Z M46 -60 L92 20 H46Z', '#a8272c')}${box(-46, -180, 92, 34, AMBER)}${move('flicker', 0, 20, path('M-30 2 Q-50 110 0 190 Q50 110 30 2Z', '#ffb02e') + path('M-14 2 Q-20 60 0 110 Q20 60 14 2Z', WHITE))}`, 1.1, 66)}
			${path('M700 440 L470 300 L640 470Z M900 440 L1130 300 L960 470Z', '#eef2f7')}${path('M560 352 L470 300 L528 372Z M1040 352 L1130 300 L1072 372Z', RED)}${actor('robot', '#dfe9d6', 'proud', 800, 560, 6, { wear: `${box(10, 47, 44, 14, WHITE, 5)}${box(24, 49, 16, 8, '#3f9a55', 2)}${dot(18, 53, 3, RED)}${dot(46, 53, 3, BLUE)}<path d="M9 48 V28 Q9 6 32 6 T55 28 V48" fill="#cfeaff" fill-opacity=".28" stroke="#8a6ac0" stroke-width="3"/>` })}
			${actor('vaquero', '#f2c79b', 'laugh', 830, 720, 4.3, { turn: -8, behind: legs('#3a5f9a', DARK_WOOD), wear: `${path('M12 50 H26 L30 61 H12Z M52 50 H38 L34 61 H52Z', '#4a3a2a')}${box(28, 50, 8, 11, AMBER)}` })}${limb('M750 620 Q690 600 720 530', AMBER, 22)}${limb('M910 620 Q960 590 900 530', AMBER, 22)}`,
			)}
			${smoke(360, 860, 1.6, '#eef3f8')}${smoke(250, 760, 1.2, '#eef3f8')}${at(450, 480, `${line('M0 0 q40 20 60 -10', WHITE, 4)}${box(-70, -4, 76, 100, WHITE, 4)}${line('M-58 20h50M-58 38h40M-58 56h50M-58 76h26', '#8a949e', 5)}`)}`,
	},
	24: {
		// Support group: «los peces son amigos»... and a fish finger in the biscuit tin
		views: [
			[890, 560, 360],
			[480, 290, 860],
		],
		draw: () =>
			`${sky('#1f7fb8', '#0a2f5e')}${path('M300 0 L120 900 H420 L460 0Z M900 0 L800 900 H1160 L1060 0Z', '#8fe0ff', 'opacity=".1"')}${path('M0 760 Q400 700 800 760 T1600 740 V900 H0Z', '#c9b27a')}${repeat(8, (i) => line(`M${60 + i * 210} 790 q-30 -60 0 -110 t0 -110`, i % 2 ? '#3fa36b' : '#d8567a', 18))}
			${actor('tiburon', '#8fa6bb', 'eager', 420, 760, 7.4)}${actor('tiburon', '#6f9a9a', 'crying', 1230, 760, 7)}${actor('tiburon', '#a99ab5', 'smug', 830, 620, 5.6, { wear: bow(RED, 32, 56) })}
			${move('bob', 720, 720, at(700, 760, `${path('M-96 0 Q-50 -70 40 -52 Q96 -30 96 0 Q96 30 40 52 Q-50 70 -96 0Z', '#ff8c2f')}${path('M-90 0 L-150 -46 V46Z', '#ff8c2f')}${path('M-30 -56 Q-12 0 -30 56 L2 56 Q20 0 4 -56Z M44 -50 Q56 0 44 50 L66 42 Q78 0 66 -42Z', WHITE)}${oval(76, -14, 13, 16, WHITE)}${dot(79, -12, 7, INK)}${line('M76 20 q10 -8 16 -2', INK, 5)}`, 1.05))}
			${move('bob', 980, 730, at(980, 760, `${oval(0, 0, 96, 66, '#3b6fe0')}${path('M-80 0 L-140 -50 V50Z', AMBER)}${path('M-40 -50 Q20 -70 70 -30 Q20 -20 -40 -50Z', INK)}${oval(56, -12, 15, 18, WHITE)}${dot(60, -10, 8, INK)}${path('M50 22 Q72 40 86 14Z', INK)}`, -1), 3, 1)}
			${at(1070, 850, `${box(-60, -70, 120, 70, '#9aa7b5', 8)}${path('M-20 -74 L-10 -130 L10 -124 L2 -74Z M14 -74 L34 -120 L50 -112 L34 -74Z', '#d9903a')}`)}${repeat(9, (i) => dot(540 + (i % 3) * 16, 560 - i * 54, 8 + (i % 3) * 4, WHITE, 'opacity=".45"'))}`,
	},
	25: {
		// The house flew away; so did the sofa, with the one who was having a nap
		views: [
			[700, 620, 330],
			[520, 400, 760],
		],
		draw: () =>
			`${sky('#5cb3ea', '#dff4ff')}${cloud(220, 250, 1.3)}${cloud(1380, 180, 1.2)}${cloud(1300, 640, 1.5)}${cloud(160, 720, 1.1)}${mountains(900, '#8fb8cf')}
			${move(
				'bob',
				800,
				420,
				`${line('M800 430 L680 200 M800 430 L740 120 M800 430 L830 120 M800 430 L900 190 M800 430 L960 250 M800 430 L620 270', 'rgba(20,20,30,.4)', 3)}${repeat(44, (i) => oval(800 + Math.cos(i * 2.4) * 30 * Math.sqrt(i), 190 + Math.sin(i * 2.4) * 22 * Math.sqrt(i), 36, 43, [RED, AMBER, BLUE, GREEN, PINK, PURPLE, ORANGE, TEAL][i % 8], 'stroke="rgba(255,255,255,.35)" stroke-width="4"'))}
			${box(700, 470, 200, 130, '#f2c6d8')}${path('M670 476 L800 380 L930 476Z', '#6b7fb0')}${box(858, 396, 30, 60, '#a8574a')}${box(776, 520, 48, 80, '#3f8f6b')}${windowPane(718, 500, 42, 46, '#dff4ff')}${windowPane(842, 500, 42, 46, '#dff4ff')}${box(690, 594, 220, 14, '#b98a5a')}
			${line('M710 606 L640 690 M890 606 L960 690', '#8a949e', 6)}${sofa(800, 860, 0.72, '#3f9a86', '#2c7464')}${actor('zombi', '#f0cfae', 'sleepy', 800, 810, 4.2, { wear: `${roundGlasses()}${path('M10 26 Q8 14 18 10 Q14 22 14 30Z M54 26 Q56 14 46 10 Q50 22 50 30Z', WHITE)}${bowTie()}` })}`,
			)}
			${actor('robot', ORANGE, 'shocked', 1130, 880, 2.8, { wear: cap(AMBER) })}${balloon(1240, 420, 0.9, RED)}${balloon(360, 560, 0.8, BLUE)}`,
	},
	26: {
		// The tiny chef pulls the strings under the hat
		views: [
			[620, 160, 330],
			[480, 110, 800],
		],
		draw: () =>
			`${tiles(0, 0, 1600, 640, 80, '#f3e8d2', 'rgba(150,110,60,.16)')}${box(140, 120, 420, 18, '#8d99a8')}${repeat(5, (i) => at(190 + i * 80, 138, `${line('M0 0 v40', '#8d99a8', 7)}${oval(0, 76, 34, 36, i % 2 ? '#b8713f' : '#c9d0d6')}`))}${windowPane(1180, 110, 300, 300, '#2b3a6b', '#8a5a34')}${at(1330, 400, `${line('M0 -260 L-46 -10 M0 -260 L46 -10 M-28 -90 H28 M-16 -160 H16', '#f2cf7a', 9)}`)}
			${box(0, 640, 1600, 60, '#8d99a8')}${box(0, 700, 1600, 200, '#55606e')}
			${actor('vampiro', '#ffd9b8', 'dizzy', 800, 690, 8, { wear: `${curls('#d8632f')}${jacket(WHITE)}${scarf(RED)}` })}${limb('M650 560 Q540 540 520 440', WHITE, 40)}${limb('M950 560 Q1060 560 1090 640', WHITE, 40)}${line('M520 430 L470 340', '#8a5a34', 14)}${oval(462, 322, 22, 32, '#8a5a34')}
			${path('M700 330 Q690 200 760 180 Q800 140 850 176 Q920 190 900 330Z', WHITE, 'opacity=".55"')}${box(690, 320, 220, 44, WHITE, 8)}
			${move('sway', 800, 320, `${actor('zombi', '#7f8fa8', 'eager', 800, 330, 2.6, { wear: `${ears('#7f8fa8', PINK)}${dot(32, 38, 3.4, PINK)}` })}`)}${limb('M752 290 L736 350', '#7f8fa8', 11)}${limb('M848 290 L864 350', '#7f8fa8', 11)}${line('M736 350 q-16 30 -6 60 M864 350 q16 30 6 60', '#d8632f', 12)}
			${at(1120, 650, `${path('M-130 -120 H130 L112 0 H-112Z', '#9c4a3a')}${box(-146, -136, 292, 24, '#b85a48', 8)}${smoke(0, -140, 0.8, WHITE)}`)}${at(360, 650, `${dot(-60, -30, 32, RED)}${dot(0, -28, 30, '#7a3f8f')}${dot(56, -30, 32, '#3f9a55')}`)}`,
	},
	27: {
		// A plant in a boot, for the girl who came from the sky
		views: [
			[700, 470, 320],
			[400, 330, 860],
		],
		draw: () =>
			`${sky('#c98a4a', '#efc98a')}${sun(1180, 200, 70, '#fff0c9')}${repeat(6, (i) => `${[0, 1, 2, 3, 4, 5, 6].map((r) => box(20 + i * 280 + (r % 2) * 10, 620 - r * 70 * (0.6 + (i % 3) * 0.3), 150, 64, ['#a8703f', '#96623a', '#b57d4a'][(r + i) % 3], 4, 'opacity=".55"')).join('')}`)}${path('M0 660 Q500 610 900 660 T1600 640 V900 H0Z', '#a86f3c')}
			${shadow(560, 850, 200)}${at(560, 850, `${path('M-200 0 L-170 -90 H-90 L-60 0Z M60 0 L90 -90 H170 L200 0Z', '#3a342e')}${repeat(2, (i) => `${dot(-162 + i * 260, -24, 18, '#6b6257')}${dot(-98 + i * 260, -24, 18, '#6b6257')}${dot(-130 + i * 260, -64, 16, '#6b6257')}`)}${box(-110, -74, 220, 40, '#8a6a3a', 8)}`)}${actor('robot', AMBER, 'starstruck', 560, 786, 6.4, { wear: `${box(14, 49, 36, 9, '#c98a22', 2)}${line('M19 52v4M25 52v4M31 52v4', '#8a6a3a', 2)}` })}${limb('M670 690 Q740 680 800 640', '#6b6257', 22)}
			${at(850, 660, `${path('M-50 -70 H20 V-20 Q70 -16 74 24 H-50Z', '#6b4226')}${box(-54, 20, 132, 14, INK, 4)}${line('M-14 -70 V-120', '#3f9a3a', 8)}${path('M-14 -110 Q-60 -130 -62 -170 Q-18 -164 -14 -110Z M-14 -116 Q20 -150 54 -144 Q36 -108 -14 -116Z', '#5fc04a')}`)}
			${move('bob', 1150, 560, `${fade(0.25, oval(1150, 850, 130, 16, INK))}${actor('fantasma', WHITE, 'kiss', 1150, 790, 6.4, { wear: path('M12 50 H52 V53 H12Z', '#4fc3ff') })}`)}${heart(980, 420, 0.9)}${actor('pulpo', '#6b4a2a', 'happy', 330, 870, 1.5)}`,
	},
	28: {
		// She let it go, and now the whole family has ice cream
		views: [
			[1120, 540, 330],
			[500, 220, 820],
		],
		draw: () =>
			`${sky('#1a2a6b', '#6a8fe0', '#d6ecff')}${stars(50, 300)}${mountains(700, '#8fb6ea')}${ground(700, '#eaf6ff', WHITE)}
			${path('M160 700 V360 L230 240 L300 360 V700Z M300 700 V260 L400 90 L500 260 V700Z M500 700 V400 L560 300 L620 400 V700Z', '#a9dcff', 'opacity=".85"')}${path('M400 90 L500 260 V700 H400Z M230 240 L300 360 V700 H230Z', '#7fc0f2', 'opacity=".8"')}${line('M340 340 L400 420 L460 340 M340 460 L400 540 L460 460', WHITE, 6, 'opacity=".7"')}
			${actor('fantasma', '#ffe3d6', 'ecstatic', 800, 720, 6.4, { behind: gown('#5fb8ec', '#dff4ff'), wear: `${path('M12 24 Q12 2 36 4 Q56 6 52 24 Q40 12 12 24Z', '#f6e7b0')}${path('M48 20 Q66 34 58 62 Q50 66 46 56 Q54 40 44 26Z', '#f6e7b0')}` })}${limb('M700 560 Q620 500 600 400', '#8fd0f4', 26)}${limb('M900 560 Q980 500 1000 400', '#8fd0f4', 26)}
			${[
				[600, 340],
				[1000, 340],
				[560, 240],
				[1050, 250],
				[700, 200],
				[920, 190],
			]
				.map(([x, y], i) => at(x, y, line('M0 -34V34M-30 -17L30 17M-30 17L30 -17', WHITE, 7), 0.7 + (i % 3) * 0.3))
				.join('')}
			${at(1290, 850, `${box(-170, -200, 340, 200, '#ff9ac2', 14)}${box(-170, -200, 340, 30, WHITE, 8)}${line('M-150 -200 V-380 M150 -200 V-380', '#8a949e', 10)}${repeat(6, (i) => path(`M${-180 + i * 60} -400 h60 v50 q-30 30 -60 0z`, i % 2 ? WHITE : RED))}${repeat(3, (i) => `${path(`M${-100 + i * 100 - 26} -216 L${-100 + i * 100} -150 L${-100 + i * 100 + 26} -216Z`, '#d9a05a')}${dot(-100 + i * 100, -234, 30, [PINK, '#fff6e0', '#7fd0b0'][i])}`)}`)}${actor('robot', ORANGE, 'chatter', 1480, 870, 3)}
			${at(1080, 870, `${dot(0, -40, 46, WHITE)}${dot(0, -112, 36, WHITE)}${dot(0, -170, 30, WHITE)}${path('M0 -170 L50 -160 L0 -156Z', ORANGE)}${dot(-10, -180, 4, INK)}${dot(12, -180, 4, INK)}${path('M-18 -154 Q0 -136 18 -154Z', INK)}${line('M-34 -120 L-80 -160 M34 -120 L80 -150', DARK_WOOD, 6)}`)}${snow(40)}`,
	},
	29: {
		// The owner of the swamp comes out. The roll is finished
		views: [
			[990, 560, 330],
			[460, 240, 820],
		],
		draw: () =>
			`${sky('#8fb04a', '#d9dc8a')}${repeat(6, (i) => bareTree(90 + i * 300, 680, 1.5 + (i % 3) * 0.3, '#4a4a22'))}${ground(680, '#5f6b2a', '#7a8736')}${path('M0 820 Q400 760 800 820 T1600 800 V900 H0Z', '#4a5a30')}${repeat(6, (i) => `${oval(120 + i * 270, 850, 50, 12, '#3a4826')}`)}
			${path('M560 760 V330 L800 200 L1040 330 V760Z', '#7a5230')}${repeat(7, (i) => line(`M${600 + i * 66} 330 V756`, '#5c3c22', 7))}${path('M530 340 L800 180 L1070 340 L1040 366 L800 226 L560 366Z', '#5c3c22')}${path('M780 262 a30 30 0 1 0 40 40 a36 36 0 0 1 -40 -40z', '#e9d9a0')}${box(660, 400, 280, 360, '#1d1510')}${path('M940 400 L1100 440 V790 L940 760Z', '#8f6238')}${line('M980 420V764M1030 432V776M1066 440V782', '#6b4628', 7)}
			${actor('alien', '#8fbf3a', 'proud', 800, 800, 8, { behind: legs('#8a5a34'), wear: `${path('M14 14 L2 2 L-2 10 L12 22Z M50 14 L62 2 L66 10 L52 22Z', '#8fbf3a')}${oval(0, 6, 4, 5, '#6b9a2a')}${oval(64, 6, 4, 5, '#6b9a2a')}${path('M12 48 H24 L26 61 H12Z M52 48 H40 L38 61 H52Z', '#7a5230')}${path('M24 48 H40 L38 61 H26Z', '#efe6c9')}` })}
			${at(1110, 700, `${line('M-60 0 H60', '#8a6a44', 12)}${box(-44, -22, 88, 44, '#c9b28a', 20)}${line('M-20 -8 h40 M-20 8 h40', '#a8906a', 4)}`)}${limb('M950 660 Q1010 640 1060 690', '#8fbf3a', 32)}
			${actor('zombi', '#a9a9a9', 'laugh', 330, 850, 4.8, { wear: `${path('M14 18 L8 -14 L26 10Z M50 18 L56 -14 L38 10Z', '#a9a9a9')}${oval(32, 47, 15, 10, '#cfcfcf')}${path('M22 46 H42 Q40 56 32 56 T22 46Z', INK)}${box(26, 46, 5, 5, WHITE)}${box(33, 46, 5, 5, WHITE)}` })}${sign2(1380, 850)}`,
	},
	30: {
		// A scary night shift, and the one who is scared is the monster
		views: [
			[510, 300, 340],
			[380, 200, 860],
		],
		draw: () =>
			`${sky('#2f3f57', '#5b6f8c')}${line('M0 90H1600M0 130H1600', '#8d99a8', 12)}${repeat(7, (i) => at(110 + i * 240, 130, `${line('M0 0V40', '#8d99a8', 10)}${box(-56, 40, 112, 190, ['#e5707a', '#6fb0e5', '#f2c84a', '#9a7fd0', '#6fc08a', '#f09a5a', '#e58ac0'][i], 6)}${dot(38, 140, 7, AMBER)}${path('M-20 90 h40 M0 70 v40', 'none', 'stroke="#fff" stroke-width="9" opacity=".7"')}`))}${ground(740, '#3a465a', '#8d99a8')}${path('M0 800H1600', 'none', 'stroke="#f6b93b" stroke-width="14" stroke-dasharray="60 40"')}
			${box(900, 340, 260, 420, '#1b1f2a', 8)}${box(924, 364, 212, 396, '#ffe9b0')}${path('M924 364 L760 400 V800 L924 760Z', '#f5f0e6')}${repeat(3, (i) => flower(840, 520 + i * 90, 0.8, PINK))}${dot(1030, 318, 20, RED)}${glow(1030, 318, 90, '#ff5d5d', 0.8)}
			${actor('dino', '#3fb0d8', 'frozen', 500, 800, 9.4, { wear: `${horns('#d8d8c8')}${oval(22, 52, 4, 3, '#9a5fc0')}${oval(40, 55, 5, 3.4, '#9a5fc0')}${oval(47, 22, 3.6, 2.6, '#9a5fc0')}${oval(16, 24, 3, 2.4, '#9a5fc0')}${line('M12 26 l-5 3 M12 34 l-5 3 M12 42 l-5 3 M12 50 l-5 3 M52 26 l5 3 M52 34 l5 3 M52 42 l5 3 M52 50 l5 3', '#3fb0d8', 4)}` })}
			${actor('fantasma', PINK, 'laugh', 1030, 770, 3.6, { wear: `${dot(20, 10, 6, INK)}${dot(44, 10, 6, INK)}${bow('#9a5fc0', 32, 54)}` })}
			${at(1320, 800, `${line('M-40 -10V-60M40 -10V-60', GREEN, 16)}${dot(0, -160, 112, GREEN)}${dot(0, -176, 58, WHITE)}${dot(10, -170, 30, '#3f9a86')}${dot(10, -170, 15, INK)}${path('M-60 -100 Q0 -50 60 -100 Q0 -80 -60 -100Z', INK)}${path('M-64 -256 L-80 -300 L-40 -268Z M64 -256 L80 -300 L40 -268Z', '#efe2c4')}${limb('M-100 -150 Q-160 -180 -150 -250', GREEN, 16)}${limb('M100 -150 Q150 -130 160 -90', GREEN, 16)}`)}`,
	},
	31: {
		// A hundred with spots. Well: ninety-nine
		views: [
			[690, 620, 340],
			[420, 420, 840],
		],
		draw: () =>
			`${room('#e7d3b4', '#a8764a', 620)}${windowPane(120, 120, 250, 300, '#bfe0f2', WHITE)}${frame(650, 240, 190, 160, '#9fb8c9')}
			${at(1340, 640, `${path('M-170 20 Q-200 -230 -60 -300 H60 Q200 -230 170 20Z', '#efe6d2')}${repeat(8, (i) => dot(-130 + ((i * 67) % 260), -250 + i * 32, 13, INK))}${actor('vampiro', '#e9e2d2', 'hate', 0, -220, 4.6, { wear: `${path('M32 4 Q4 -4 6 34 L12 32 Q12 12 32 14Z', INK)}${path('M32 4 Q60 -4 58 34 L52 32 Q52 12 32 14Z', WHITE)}${path('M26 44 Q32 50 38 44 Q32 41 26 44Z', RED)}` })}${line('M110 -270 L220 -330', INK, 8)}${smoke(226, -330, 0.4, '#8fbf3a')}${limb('M90 -200 Q130 -210 116 -266', RED, 20)}`)}
			${sofa(560, 640, 0.8, '#5f86c4', '#43659a')}
			${repeat(15, (i) => {
				const x = 110 + (i % 8) * 196 + (i > 7 ? 90 : 0)
				const y = i > 7 ? 870 : 740
				const odd = i === 11
				const next = scatter(i + 3)
				const spots = repeat(6, (k) => dot(15 + next() * 34, k < 2 ? 15 + next() * 8 : 40 + next() * 16, 2.2 + next() * 2, odd ? [RED, BLUE, GREEN, AMBER, PINK, PURPLE][k] : INK))
				return actor('fantasma', WHITE, (['happy', 'calm', 'laugh', 'sleepy', 'eager', 'kiss'] as const)[odd ? 2 : i % 6], x, y, 3, {
					wear: `${path('M14 18 Q-4 20 4 42 Q14 40 18 24Z M50 18 Q68 20 60 42 Q50 40 46 24Z', INK)}${spots}${dot(32, 38, 3, INK)}${box(13, 54, 38, 4, RED, 2)}`,
				})
			})}`,
	},
	32: {
		// Second star to the right; his shadow prefers the bus
		views: [
			[700, 250, 320],
			[420, 120, 820],
		],
		draw: () =>
			`${sky('#0d1b4a', '#2c4a9a')}${stars(90, 560)}${moon(300, 210, 100)}${spark(1380, 130, 1.2, '#fff6c8')}${spark(1290, 200, 0.7, '#fff6c8')}${fade(0.9, skyline(900, '#101a3d', '#ffd98f', 14, 60, 200))}
			${at(1180, 900, `${box(-95, -560, 190, 560, '#6b5a3c')}${box(-110, -570, 220, 26, '#8a7650')}${path('M-95 -570 L0 -760 L95 -570Z', '#3f4a3a')}${clock(0, -450, 76, 8, 15, '#fff0b8', '#3a2f1c')}${repeat(6, (i) => box(-64 + (i % 3) * 52, -320 + Math.floor(i / 3) * 130, 24, 90, '#ffd98f', 10, 'opacity=".7"'))}`)}
			${move(
				'bob',
				700,
				380,
				`${actor('ninja', '#ffd9b8', 'ecstatic', 800, 470, 5, { turn: 62, wear: `${path('M12 18 Q12 2 36 2 Q52 4 62 14 L50 20 Q30 14 12 18Z', '#3f9a3a')}${line('M44 4 Q56 -10 66 -8', RED, 4)}${path('M12 48 H52 V61 H12Z', '#3f9a3a')}${box(12, 53, 40, 3, DARK_WOOD)}` })}${limb('M700 440 L560 460 M690 500 L570 540', '#4fae4a', 24)}${limb('M860 540 L950 590', '#4fae4a', 22)}
			${actor('pulpo', '#ffd9b8', 'starstruck', 520, 320, 3.8, { turn: 20, behind: dress('#9fd0ff'), wear: `${curls('#a8672a')}${bow(BLUE, 48, 8)}` })}${actor('robot', '#f0cfae', 'cool', 350, 470, 3.4, { turn: 14, wear: `${topHat()}${roundGlasses()}` })}${actor('fantasma', '#f0cfae', 'laugh', 560, 620, 3, { turn: 16, wear: ears('#c98a5a', PINK) })}`,
			)}
			${move('glow', 980, 330, `${glow(980, 330, 90, '#fff2a8', 1)}${dot(980, 330, 12, WHITE)}`)}${line('M960 350 q-60 50 -130 20', '#fff2a8', 5, 'stroke-dasharray="2 16"')}
			${fade(0.55, actor('ninja', '#05070f', 'bored', 1290, 880, 2.6))}${line('M1380 890V740', '#8d99a8', 9)}${dot(1380, 720, 30, RED)}${words(1380, 732, 30, 'BUS', WHITE)}`,
	},
	33: {
		// The bare necessities: the river, the belly and bananas
		views: [
			[930, 560, 330],
			[420, 380, 860],
		],
		draw: () =>
			`${sky('#2f7a4a', '#8fd08a')}${repeat(8, (i) => palm(60 + i * 220, 540 + (i % 2) * 40, 1.4 + (i % 3) * 0.2))}${line('M200 0 Q260 260 180 420 M1100 0 Q1040 220 1120 330 M1420 0 Q1480 200 1400 380', '#2c5c2a', 14)}${path('M0 520 Q400 470 800 520 T1600 500 V640 H0Z', '#3f8f4a')}${sea(590, '#3fa8b8', '#145a78')}
			${move(
				'bob',
				760,
				720,
				`${oval(740, 740, 330, 110, '#7d8fa6')}${oval(760, 700, 210, 74, '#c9d3dd')}${actor('zombi', '#7d8fa6', 'happy', 470, 760, 6.2, { turn: -72, wear: `${ears('#7d8fa6', '#5b6b80')}${oval(32, 42, 12, 9, '#c9d3dd')}${oval(32, 38, 5, 3.4, INK)}${path('M24 43 Q32 52 40 43Z', INK)}` })}${limb('M1000 700 L1090 640 M1010 760 L1110 760', '#7d8fa6', 54)}${limb('M560 650 Q600 560 680 590', '#7d8fa6', 44)}
			${actor('heroe', '#b8744a', 'laugh', 810, 650, 4.2, { wear: `${path('M12 24 Q10 2 32 2 T52 24 Q44 14 40 20 Q32 12 24 20 Q18 16 12 24Z', '#1b1620')}${box(12, 53, 40, 8, RED)}` })}${limb('M880 590 Q930 580 950 620', '#b8744a', 20)}`,
			)}
			${at(980, 620, `${path('M-50 -10 Q0 60 70 10 Q10 20 -36 -30Z', '#ffd84a')}${path('M-36 -30 l-10 -14 12 -4 8 12z', DARK_WOOD)}`)}${repeat(3, (i) => at(1240 + i * 80, 760 + (i % 2) * 40, path('M-50 -10 Q0 60 70 10 Q10 20 -36 -30Z', '#ffd84a'), 0.8, i * 40))}${actor('vampiro', '#3a3550', 'bored', 1380, 560, 3.8, { wear: pointyEars('#3a3550') })}
			${waves(810, '#145a78')}`,
	},
	34: {
		// So many fibs that the washing dries on them
		views: [
			[760, 480, 340],
			[620, 330, 860],
		],
		draw: () =>
			`${room('#8a6242', '#5c3f28', 720)}${box(80, 180, 420, 20, DARK_WOOD)}${clock(160, 130, 44, 10, 10)}${clock(270, 120, 56, 3, 30)}${clock(390, 132, 42, 7, 5)}${windowPane(1260, 120, 250, 260, '#2b3a6b', DARK_WOOD)}${box(0, 620, 500, 24, WOOD)}${box(60, 560, 30, 60, '#c9d0d6')}${candle(360, 620, 90)}
			${shadow(480, 860, 190)}${actor('robot', '#f2cf9a', 'nervous', 480, 800, 8, { behind: legs('#e0b87a', '#6b4226'), wear: `${path('M14 14 L24 -6 Q34 -14 44 2 L50 14Z', AMBER)}${path('M44 4 Q58 -10 64 -4 L50 10Z', RED)}${overalls(RED)}${bow(BLUE, 32, 52)}${dot(12, 42, 2, WOOD)}` })}
			${path('M500 580 L1420 440 L1424 462 L506 624Z', '#e0b87a')}${line('M560 590 L1400 458', '#b98a4a', 5)}${line('M1420 450 q50 -40 90 -20 M1420 452 q40 20 70 50', '#8a5a34', 9)}${path('M1500 424 q30 -30 50 0 q-20 24 -50 0z M1486 504 q36 -8 40 20 q-30 12 -40 -20z', '#5fc04a')}
			${at(820, 540, path('M-60 0 H60 L90 50 L60 66 V160 H-60 V66 L-90 50Z', BLUE))}${at(1010, 510, path('M-30 0 H30 V90 L66 118 Q60 146 30 140 L-30 110Z', WHITE) + box(-30, 18, 60, 12, RED))}${at(1160, 486, path('M-60 0 H60 L54 50 Q20 54 0 90 Q-20 54 -54 50Z', PINK))}
			${at(1330, 458, `${path('M-60 -30 Q0 20 60 -30 Q50 14 0 14 T-60 -30Z', '#8a5a34')}${actor('zombi', BLUE, 'laugh', 0, -12, 1.5)}`)}${actor('alien', '#5fae4a', 'nervous', 1140, 850, 2.8, { wear: topHat('#2f5fae', AMBER) })}${actor('heroe', '#7fb6ff', 'bored', 1330, 860, 3)}`,
	},
	35: {
		// With those ears, who needs the feather. He also brought the whole circus's laundry
		views: [
			[790, 165, 300],
			[380, 170, 860],
		],
		draw: () =>
			`${sky('#3f6fc0', '#ffc98a')}${path('M0 900 V520 L340 250 L680 520 V900Z', '#d8434a')}${path('M100 900 V470 L340 250 L230 900Z M450 900 L340 250 L580 470 V900Z', '#fff0d6')}${line('M340 250 V180', DARK_WOOD, 10)}${path('M340 180 L420 205 L340 230Z', AMBER)}${path('M1040 900 V600 L1300 400 L1560 600 V900Z', '#3b8f8a')}${path('M1180 900 V560 L1300 400 L1250 900Z M1380 900 L1300 400 L1450 560 V900Z', '#fff0d6')}
			${move('bob', 800, 420, `${move('stretch', 800, 430, `${path('M700 360 Q560 140 380 200 Q280 300 400 440 Q560 520 710 470Z', '#8fa0b8')}${path('M680 380 Q560 210 420 250 Q350 310 430 410 Q560 470 690 440Z', '#f0b8c4')}${path('M900 360 Q1040 140 1220 200 Q1320 300 1200 440 Q1040 520 890 470Z', '#8fa0b8')}${path('M920 380 Q1040 210 1180 250 Q1250 310 1170 410 Q1040 470 910 440Z', '#f0b8c4')}`, 0.9)}${actor('zombi', '#8fa0b8', 'ecstatic', 800, 560, 6.4, { behind: legs('#7d8da6', '#7d8da6'), wear: `${path('M18 12 L32 -12 L46 12Z', AMBER)}${oval(32, 13, 16, 3, RED)}${path('M12 50 Q32 60 52 50 L56 56 Q32 68 8 56Z', AMBER)}` })}${line('M800 440 Q790 540 820 600 Q850 640 890 610', '#7d8da6', 40)}`)}
			${at(900, 590, `${path('M0 0 Q20 -80 80 -110 Q90 -50 30 6Z', INK)}${line('M-6 16 L60 -76', '#8a949e', 4)}`)}${actor('fantasma', '#b98a5a', 'eager', 880, 268, 1.7, { wear: `${ears('#b98a5a', PINK)}${topHat(RED, AMBER)}` })}
			${actor('dino', GREEN, 'starstruck', 260, 880, 3)}${actor('robot', ORANGE, 'shocked', 1180, 885, 3)}${actor('pulpo', PURPLE, 'eager', 740, 890, 2.8)}`,
	},
	36: {
		// Bending backwards to dodge... olives
		views: [
			[1010, 330, 320],
			[480, 250, 840],
		],
		draw: () =>
			`${sky('#0c1f18', '#2c5a44')}${fade(0.7, skyline(700, '#12291f', '#7fe0a0', 15, 200, 480))}${ground(700, '#3a4a42', '#5f7568')}${line('M0 760H1600M0 830H1600M200 700L60 900M560 700L500 900M1000 700L1060 900M1400 700L1540 900', '#2c3a33', 5)}
			${shadow(720, 840, 260)}${path('M700 640 Q860 690 1010 760 Q900 790 760 760 Q700 740 660 690Z', '#0b0f12')}${limb('M690 670 L720 760 L690 836 M740 680 L810 760 L800 836', '#15191f', 36)}${box(650, 822, 80, 22, INK, 10)}${box(770, 822, 80, 22, INK, 10)}
			${actor('ninja', '#f0cfae', 'cool', 720, 690, 5.6, { turn: 68, wear: `${path('M12 46 H26 L30 61 H12Z M52 46 H38 L34 61 H52Z', '#0b0f12')}` })}${limb('M780 740 Q820 800 900 820', '#0b0f12', 26)}${limb('M800 580 Q820 480 900 440', '#0b0f12', 26)}
			${[
				[1090, 420, 0],
				[1230, 500, 1],
				[1020, 340, 2],
				[1340, 360, 3],
				[1190, 300, 4],
			]
				.map(
					([x, y, i]) =>
						`${[60, 110, 150].map((r, k) => `<ellipse cx="${x + r}" cy="${y}" rx="${16 + k * 7}" ry="${30 + k * 13}" fill="none" stroke="#9fe0b8" stroke-width="5" opacity="${0.6 - k * 0.17}"/>`).join('')}${oval(x, y, 38, 29, '#7fa83a')}${dot(x - 24, y, 10, RED)}${i % 2 ? '' : line(`M${x - 50} ${y} h-34`, '#d9b06a', 6)}`,
				)
				.join('')}
			${actor('vampiro', '#dfe3e6', 'plotting', 1430, 720, 4, { wear: `${darkGlasses()}${suit('#1b2420', INK)}` })}${limb('M1360 640 Q1310 620 1290 600', '#1b2420', 20)}${box(1230, 570, 60, 84, '#dff0e6', 10, 'opacity=".8"')}${box(1236, 600, 48, 50, '#7fa83a', 8)}`,
	},
	37: {
		// Life is like a box of chocolates: when you get there it's empty
		views: [
			[820, 560, 330],
			[420, 330, 820],
		],
		draw: () =>
			`${sky('#a9d8ee', '#eaf7ec')}${repeat(5, (i) => tree(100 + i * 370, 640, 1.7 + (i % 2) * 0.3, '#5f9a4a', '#4a8038'))}${ground(640, '#8fb860')}${box(0, 740, 1600, 160, '#c9c2b4')}${line('M0 740H1600', '#a8a090', 10)}${repeat(6, (i) => line(`M${130 + i * 270} 744V900`, '#b0a898', 5))}
			${shadow(800, 860, 380)}${bench(800, 850, 760)}
			${actor('heroe', '#f2c79b', 'calm', 640, 760, 6, { wear: `${path('M12 22 Q12 5 32 5 T52 22 L48 14 H16Z', '#6b4226')}${jacket('#efe6d2', '#9fc4e6')}${path('M30 51 h4 l2 8 -4 3 -4 -3z', '#3a5fb0')}` })}${limb('M590 760 L580 860 M690 760 L700 860', '#efe6d2', 34)}${box(540, 850, 70, 20, INK, 8)}${box(676, 850, 70, 20, INK, 8)}${limb('M740 690 Q780 720 830 700', '#efe6d2', 26)}
			${actor('pulpo', PURPLE, 'sad', 1060, 770, 5.2, { wear: `${curls('#e9e2d6')}${bow(RED, 48, 54)}` })}
			${at(880, 700, `${path('M-90 -70 Q-110 -140 -50 -144 Q0 -150 0 -110 Q0 -150 50 -144 Q110 -140 90 -70Z', '#b8243a')}${box(-96, -62, 192, 62, '#d8324a', 12)}${oval(0, -60, 92, 20, '#6b2030')}${repeat(5, (i) => `${oval(-64 + i * 32, -62 + (i % 2) * 8, 13, 6, '#4a1520')}`)}${bow('#ffd9e0', 60, -110)}`)}${repeat(7, (i) => path(`M${770 + i * 46} ${800 + (i % 3) * 18} l22 -12 l16 16 l-20 12z`, ['#ffd24a', '#c9d0d6', PINK][i % 3]))}
			${box(390, 690, 90, 150, '#6b4226', 12)}${line('M410 690 q25 -40 50 0', DARK_WOOD, 9)}${move('drift', 1180, 300, at(1180, 300, `${path('M-80 20 Q-20 -60 90 -50 Q40 30 -60 34Z', WHITE)}${line('M-100 44 L70 -40', '#b9c4cf', 5)}`))}`,
	},
	38: {
		// The dance contest, with the milkshake in the front row
		views: [
			[1180, 580, 350],
			[380, 190, 860],
		],
		draw: () =>
			`${sky('#3a1030', '#8f2444')}${curtains('#6b1030', '#3d0a1e')}${words(800, 130, 90, 'CONCURSO DE BAILE', '#ffd24a')}${repeat(15, (i) => dot(330 + i * 68, 160, 9, i % 2 ? '#fff2b8' : '#ff8c42'))}${path('M240 900 L420 660 H1180 L1360 900Z', '#1b1320')}${oval(800, 770, 440, 70, '#3a2442')}${spotlight(560, 0, 790, 240)}${spotlight(1040, 0, 790, 240)}
			${move('sway', 560, 790, `${actor('vampiro', '#e8c6a8', 'smug', 560, 770, 6.6, { turn: -5, behind: legs(INK, INK), wear: `${path('M8 46 Q6 4 32 4 T56 46 L50 46 Q50 18 32 16 T14 46Z', '#17131c')}${suit('#17131c', '#3a3a4a')}` })}${limb('M670 660 Q740 600 690 540', '#17131c', 28)}${line('M690 540 L654 520 M690 540 L660 500', '#e8c6a8', 15)}${limb('M450 660 Q360 640 330 560', '#17131c', 28)}`)}
			${move('sway', 1040, 790, `${actor('fantasma', '#f2d6c0', 'smug', 1040, 770, 6, { turn: 6, behind: legs(INK, '#d8b87a'), wear: `${path('M8 44 V26 Q8 4 32 4 T56 26 V44 H48 V24 H16 V44Z', '#0f0c12')}${path('M12 47 H52 V61 H12Z', WHITE)}${path('M28 44 Q32 47 36 44 Q32 41 28 44Z', RED)}` })}${limb('M940 660 Q870 560 930 480', WHITE, 26)}${limb('M1140 660 Q1220 620 1200 540', WHITE, 26)}`, 1.3, 0.6)}
			${at(1360, 860, `${path('M-50 -170 H50 L32 0 H-32Z', '#f6d6e0', 'opacity=".9"')}${oval(0, -172, 54, 16, WHITE)}${dot(0, -196, 28, WHITE)}${dot(0, -226, 14, RED)}${line('M20 -190 L50 -290', RED, 9)}`)}${at(240, 860, `${path('M-60 -170 Q-64 -200 0 -206 Q64 -200 60 -170Z', '#d9964a')}${box(-64, -172, 128, 18, '#5fae4a', 8)}${box(-60, -154, 120, 26, '#6b3a22', 8)}${path('M-60 -128 h120 v14 q-60 20 -120 0z', '#d9964a')}${oval(0, -106, 90, 12, WHITE)}`)}${note(790, 420)}${note(850, 330, 0.8)}`,
	},
	39: {
		// Business in the dark office. Everyone kisses the hand... of the cat
		views: [
			[790, 560, 320],
			[420, 300, 820],
		],
		draw: () =>
			`${sky('#1d130c', '#3a2415')}${repeat(6, (i) => box(0, 110 + i * 46, 1600, 6, '#4d3320'))}${box(560, 60, 480, 420, '#120b07')}${repeat(9, (i) => box(572, 76 + i * 44, 456, 24, '#a8743a', 2, 'opacity=".4"'))}${glow(800, 500, 480, '#d98f3a', 0.3)}
			${box(590, 330, 420, 420, '#4a1f16', 60)}${actor('zombi', '#d9ab82', 'bored', 800, 690, 8, { wear: `${path('M12 24 Q12 6 32 6 T52 24 Q44 13 32 13 T12 24Z', '#3a3230')}${path('M30 40 Q20 38 16 44 Q28 46 32 42 Q36 46 48 44 Q44 38 34 40Z', '#3a3230')}${suit('#120d10', '#120d10')}${bowTie('#120d10')}${flower(46, 58, 0.14)}` })}
			${box(160, 690, 1280, 50, '#6b4226', 8)}${box(200, 740, 1200, 160, '#4a2c1a')}${candle(1260, 690, 110)}${at(380, 690, `${line('M0 0V-90', AMBER, 10)}${path('M-70 -90 Q0 -160 70 -90Z', '#3f7a4a')}${oval(0, -2, 50, 10, AMBER)}`)}
			${at(860, 690, `${oval(0, -50, 96, 54, '#b9b2a6')}${dot(-74, -96, 50, '#b9b2a6')}${path('M-114 -122 L-110 -176 L-78 -142Z M-62 -142 L-36 -174 L-34 -118Z', '#b9b2a6')}${path('M-104 -96 q12 10 24 0 M-64 -96 q12 10 24 0', 'none', `stroke="${INK}" stroke-width="6" stroke-linecap="round"`)}${path('M-78 -84 l12 0 -6 8z', PINK)}${line('M90 -50 Q160 -60 150 -120', '#b9b2a6', 22)}${line('M-20 -96v34M10 -100v36M40 -94v30', '#8f887c', 9)}${crown0(-78, -140)}`)}${limb('M640 620 Q620 700 740 670', '#120d10', 44)}${dot(752, 666, 24, '#d9ab82')}
			${actor('robot', '#8a7a6b', 'nervous', 1160, 690, 4, { wear: suit('#2b2320', '#8a2f2a') })}${actor('alien', '#7a6a8a', 'kiss', 560, 690, 3.2, { turn: 16, wear: suit('#2b2320', '#8a2f2a') })}`,
	},
	40: {
		// Very polite behind the glass. The one who can't keep quiet is the lamb
		views: [
			[1060, 560, 340],
			[480, 290, 860],
		],
		draw: () =>
			`${stones('#5a5648', 'rgba(0,0,0,.4)', 180, 100)}${ground(740, '#3a382f', '#2b2a23')}${glow(760, 360, 520, '#d9d6b0', 0.35)}${box(360, 120, 800, 640, '#8a8672')}${box(390, 150, 740, 560, '#c9c4a8')}${box(430, 560, 200, 24, '#7a7662')}${repeat(5, (i) => box(440 + i * 40, 200 + (i % 2) * 20, 34, 46, '#efe9d2', 2))}
			${actor('vampiro', '#efd9c4', 'plotting', 760, 720, 8.4, { wear: `${path('M14 20 Q14 7 32 7 T50 20 Q32 11 14 20Z', '#8a8580')}${path('M14 37 Q32 32 50 37 L46 54 Q32 62 18 54Z', '#9c6a3c')}${line('M25 44v9M29.5 44v10M34.5 44v10M39 44v9', '#3a2415', 2.4)}${line('M14 38 L8 34 M50 38 L56 34', '#6b4226', 3)}${path('M10 54 H54 V64 H10Z', '#e9e4d2')}${line('M10 58H54', '#9c6a3c', 3)}` })}
			${box(360, 120, 800, 640, '#dff4ef', 0, 'opacity=".16"')}<g fill="none" stroke="#4a473a" stroke-width="18"><rect x="360" y="120" width="800" height="640"/></g>${repeat(8, (i) => dot(690 + (i % 4) * 46, 250 + Math.floor(i / 4) * 40, 10, '#4a473a', 'opacity=".5"'))}${line('M420 200 L520 160 M420 260 L600 170', WHITE, 10, 'opacity=".5"')}
			${actor('fantasma', '#f4f1e8', 'laugh', 1250, 860, 4.6, { wear: `${[14, 22, 32, 42, 50].map((x, i) => dot(x, [18, 11, 8, 11, 18][i], 8, WHITE)).join('')}${path('M12 24 Q-6 24 -2 36 Q10 38 16 30Z M52 24 Q70 24 66 36 Q54 38 48 30Z', '#e9c9b8')}${[14, 24, 34, 44].map((x) => dot(x + 3, 57, 7, WHITE)).join('')}` })}${actor('pulpo', BLUE, 'nervous', 250, 850, 5, { wear: `${bob('#7a4a2a')}${jacket('#4a5568')}` })}
			${line('M1330 640 q40 -20 30 -60 M1370 680 q60 -10 70 -60', WHITE, 8, 'opacity=".7"')}${words(1440, 560, 80, '¡BEEE!', '#fff6e0', 10)}`,
	},
}

/** A wooden notice: keep out, with a boot */
function sign2(x: number, y: number) {
	return at(x, y, `${box(-10, -150, 20, 150, DARK_WOOD)}${box(-120, -260, 240, 120, '#a8763f', 8)}${words(0, -182, 64, '¡FUERA!', '#3a2415')}`, 1, -5)
}
const crown0 = (x: number, y: number) => at(x, y, path('M-26 0 V-26 L-13 -12 L0 -32 L13 -12 L26 -26 V0Z', AMBER))
