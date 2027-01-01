// Scenes 41 to 60. Which film each one plays is in `catalog.ts`.
import {
	AMBER,
	actor,
	at,
	BLUE,
	beard,
	bed,
	bob,
	bow,
	bowler,
	box,
	bun,
	cake,
	cap,
	cape,
	car,
	clock,
	cloud,
	curls,
	DARK_WOOD,
	dot,
	dress,
	drop,
	fade,
	flame,
	GREEN,
	glow,
	ground,
	heart,
	INK,
	jacket,
	legs,
	limb,
	line,
	longHair,
	move,
	necklace,
	note,
	ORANGE,
	oval,
	PINK,
	PURPLE,
	path,
	pine,
	pointyEars,
	popcornBox,
	quiff,
	RED,
	rain,
	redNose,
	repeat,
	room,
	roundGlasses,
	type Scene,
	sailorHat,
	santaHat,
	scarf,
	sea,
	shadow,
	sky,
	skyline,
	snow,
	spark,
	splash,
	spotlight,
	stones,
	strawHat,
	stripes,
	suit,
	sun,
	TEAL,
	tiles,
	umbrella,
	WHITE,
	WOOD,
	waves,
	wheel,
	windowPane,
	words,
} from '../kit'

export const scenes: Record<number, Scene> = {
	41: {
		// Goodbye, thumbs up, into the pot of cheese fondue
		views: [
			[620, 250, 330],
			[420, 200, 820],
		],
		draw: () =>
			`${sky('#1a1210', '#4a1f12')}${repeat(5, (i) => `${box(40 + i * 380, 0, 60, 900, '#241a18')}${box(0, 90 + i * 70, 1600, 8, '#33231f')}`)}${line('M380 0 V180 M1220 0 V180', '#5a5250', 20)}${glow(800, 720, 700, '#ffb02e', 0.55)}
			${path('M300 560 H1300 L1240 860 Q800 930 360 860Z', '#3b3a40')}${path('M300 560 H1300 L1290 610 H310Z', '#55545c')}${oval(800, 566, 490, 84, '#8a5a12')}${oval(800, 562, 460, 70, '#ffc62e')}${repeat(6, (i) => move('bob', 500 + i * 120, 560, dot(480 + i * 128, 570 + (i % 3) * 14, 14 + (i % 3) * 8, '#ffe07a'), 2 + i * 0.3))}
			${path('M700 580 L716 330 Q760 300 850 330 L870 580Z', '#15171c')}${line('M730 380 L720 560 M850 380 L856 560', '#2b2f38', 8)}${path('M716 300 Q712 220 790 214 Q862 220 856 300 Q852 350 786 350 Q720 350 716 300Z', '#e0b08a')}${path('M724 262 Q700 150 740 120 Q780 120 778 190 L786 226Z', '#e0b08a')}${line('M800 246 h46 M800 276 h50 M800 306 h44', '#b98560', 9)}
			${actor('robot', '#f0cfae', 'crying', 1380, 700, 5, { wear: path('M12 24 Q12 4 32 4 T52 24 L46 14 L38 22 L28 13 L20 22Z', '#8a5a34') })}${actor('ninja', '#e0b08a', 'sad', 200, 700, 5.4, { wear: `${longHair('#6b4226')}${jacket('#15171c', '#15171c')}` })}
			${line('M980 560 L1130 340', '#c9d0d6', 9)}${box(950, 530, 56, 56, '#d9a05a', 8)}${line('M620 560 L480 330', '#c9d0d6', 9)}${box(590, 530, 56, 56, '#d9a05a', 8)}${path('M980 590 q10 60 0 90 M620 590 q-6 50 4 80', 'none', 'stroke="#ffc62e" stroke-width="12"')}`,
	},
	42: {
		// Dinner was going so well... Something wants more spaghetti
		views: [
			[680, 470, 330],
			[400, 320, 840],
		],
		draw: () =>
			`${sky('#2a3338', '#58656b')}${repeat(6, (i) => `${box(30 + i * 280, 60, 230, 520, '#46535a', 30)}${box(70 + i * 280, 120, 150, 80, '#2f3a40', 14)}${dot(145 + i * 280, 300, 40, '#2f3a40')}`)}${box(200, 30, 1200, 34, '#e9f3f0', 14)}${glow(800, 60, 600, '#e6fff5', 0.3)}
			${actor('dino', GREEN, 'shocked', 260, 690, 5)}${actor('pulpo', PINK, 'frozen', 520, 660, 5)}${actor('vaquero', ORANGE, 'chatter', 1110, 660, 5)}${actor('heroe', BLUE, 'shocked', 1370, 690, 5)}
			${box(100, 680, 1400, 50, '#dfe6ea', 20)}${box(160, 730, 1280, 170, '#9aa7b0')}
			${at(800, 690, `${path('M-160 -90 H160 L134 10 H-134Z', '#b8433a')}${box(-178, -108, 356, 28, '#d4564a', 10)}${path('M-150 -104 Q-130 -160 -60 -150 Q0 -190 60 -150 Q140 -160 150 -104Z', '#f6d98a')}${line('M-130 -116q40 -36 80 0t80 0t80 0M-90 -140q40 -26 80 0t70 0', '#d9a441', 8)}`)}
			${move('bob', 800, 560, `${path('M762 580 Q740 480 770 420 Q760 360 820 340 Q900 330 920 380 Q900 420 850 416 Q840 480 850 580Z', '#d9c9a0')}${line('M776 540h62M772 500h60M776 460h58', '#b3a277', 7)}${path('M838 392 L926 376 L922 404 L846 414Z', INK)}${path('M850 390 l8 12 8 -14 10 12 8 -14 10 10 8 -12', WHITE)}${dot(830, 364, 8, INK)}${line('M764 500 Q720 500 716 450', '#d9c9a0', 14)}`)}
			${line('M716 460 V370 M700 370 v-34 M716 370 v-38 M732 370 v-34', '#c9d0d6', 7)}${repeat(9, (i) => dot(560 + i * 62, 380 + ((i * 97) % 190), 12 + (i % 3) * 5, '#d8432f'))}${line('M640 480 q-40 -20 -60 20 M1000 470 q40 -30 70 10', '#f6d98a', 9)}`,
	},
	43: {
		// Lightning is due at 10:04. So is the traffic warden
		views: [
			[1090, 590, 330],
			[420, 380, 860],
		],
		draw: () =>
			`${sky('#161a38', '#3a3f70')}${cloud(300, 110, 1.9, '#2b3056')}${cloud(900, 80, 2.2, '#2b3056')}${cloud(1380, 130, 1.8, '#2b3056')}
			${box(480, 340, 640, 400, '#9a9486')}${path('M440 340 L800 150 L1160 340Z', '#837d70')}${box(440, 330, 720, 24, '#b3ad9e')}${repeat(6, (i) => box(520 + i * 108, 400, 36, 340, '#c9c3b4', 6))}${clock(800, 264, 62, 10, 4)}
			${move('flicker', 800, 0, path('M850 0 L760 90 H810 L770 190 L890 74 H836 L890 0Z', '#eaf4ff'))}${glow(800, 110, 260, '#bfe0ff', 0.6)}${line('M800 190 Q1060 420 1240 500', '#eaf4ff', 6)}${line('M1240 740 V490', '#6b7280', 14)}
			${ground(740, '#2b2f45', '#454b68')}${path('M0 820 H760 M0 850 H740', 'none', 'stroke="#ff9a2f" stroke-width="26" stroke-dasharray="70 14"')}${repeat(7, (i) => flame(70 + i * 100, 838, 0.5 + (i % 3) * 0.12))}
			${car(930, 860, 1.15, '#c9d0d8', '#8f9aa6')}${path('M850 604 L800 440 L900 470 L960 604Z', '#aab4bf')}${path('M866 590 L826 468 L890 486 L936 590Z', '#bfe3ef')}${box(620, 690, 90, 66, '#5f6b78', 8)}${dot(640, 690, 15, '#5fc9ff')}${dot(690, 690, 15, '#5fc9ff')}${line('M950 560 q20 -70 60 -70', '#3a4250', 8)}
			${actor('mago', '#f0e0c9', 'starstruck', 250, 740, 4.8, { wear: `${[8, 14, 24, 36, 48, 56].map((x, i) => dot(x, [26, 14, 6, 4, 12, 26][i], 9, WHITE)).join('')}${jacket(WHITE, '#d8c23a')}` })}
			${actor('robot', '#2f5fae', 'bored', 1290, 870, 4.4, { wear: cap('#1f3f7a') })}${limb('M1210 770 Q1170 750 1150 720', '#2f5fae', 20)}${at(1140, 700, `${box(-50, -40, 90, 56, '#ffe27a', 4)}${words(-5, 2, 42, 'MULTA', RED)}`, 1, -10)}`,
	},
	44: {
		// A giant made of sweets. Somebody down there lights a bonfire and looks for a stick
		views: [
			[1040, 590, 330],
			[420, 230, 860],
		],
		draw: () =>
			`${sky('#2f2a5a', '#8a5a8f', '#f09a6a')}${skyline(820, '#4a3f6b', '#ffd98f', 21, 260, 560)}
			${move('sway', 760, 820, `${dot(520, 560, 110, WHITE)}${dot(1000, 560, 110, WHITE)}${path('M560 830 Q520 560 600 480 H920 Q1000 560 960 830Z', '#fbf6ec')}${dot(470, 660, 76, '#fbf6ec')}${dot(1050, 660, 76, '#fbf6ec')}${actor('fantasma', '#fbf6ec', 'happy', 760, 520, 7.4, { wear: `${sailorHat()}${path('M10 47 Q32 58 54 47 L56 54 Q32 66 8 54Z', '#2f5fae')}${path('M32 54 L26 72 L32 67 L38 72Z', RED)}` })}${line('M620 620 Q760 660 900 620 M610 720 Q760 764 920 720', '#d9d0c0', 10)}`)}
			${ground(820, '#3a3350', '#5a4f74')}${car(330, 860, 0.62, WHITE, RED)}${dot(300, 706, 14, RED)}${dot(350, 706, 14, BLUE)}
			${at(1190, 850, `${line('M-60 0 L60 -24 M-60 -24 L60 0', DARK_WOOD, 18)}${move('flicker', 0, -10, flame(0, -14, 1.1))}`)}${glow(1190, 780, 190, '#ffb02e', 0.5)}
			${actor('zombi', '#c9a27a', 'eager', 1370, 870, 4.4, { wear: `${roundGlasses()}${jacket('#a89a78', '#a89a78')}${box(12, 53, 40, 4, '#5a4a30')}` })}${limb('M1290 770 Q1250 760 1230 740', '#a89a78', 20)}${line('M1250 760 L1140 660', WOOD, 9)}${box(1106, 620, 56, 46, '#fff6e8', 16)}${actor('ninja', '#8a5a3c', 'chatter', 1510, 880, 3.6, { wear: jacket('#a89a78', '#a89a78') })}`,
	},
	45: {
		// Five past midnight, and the fridge door is open
		views: [
			[900, 150, 320],
			[420, 260, 860],
		],
		draw: () =>
			`${room('#3a3f5f', '#4a3a34', 720)}${tiles(0, 420, 1600, 274, 70, '#4b5276')}${clock(1060, 230, 96, 12, 5)}${windowPane(140, 110, 260, 240, '#141a38', '#6b5a4c')}
			${box(560, 170, 330, 620, '#dfe6ea', 20)}${box(584, 196, 282, 380, '#fff6d0')}${glow(725, 420, 420, '#fff0b0', 0.6)}${line('M584 320H866M584 440H866', '#b9c4cf', 8)}${path('M890 176 L1000 220 V800 L890 786Z', '#c3ccd3')}${cake(700, 320, 0.7)}${dot(810, 296, 24, RED)}${box(610, 360, 60, 80, '#8fbf3a', 8)}${popcornBox(800, 440, 0.42)}${box(584, 600, 282, 170, '#eef2f5', 10)}
			${[
				['alien', 690, 810, 4.6, 'laugh'],
				['zombi', 480, 850, 4.4, 'evil'],
				['dino', 930, 850, 4.4, 'ecstatic'],
			]
				.map(([kind, x, y, s, mood]) =>
					actor(kind as 'alien', '#6f9a3a', mood as 'evil', x as number, y as number, s as number, {
						wear: `${path('M14 26 L-14 8 L-4 22 L-12 24 L14 38Z M50 26 L78 8 L68 22 L76 24 L50 38Z', '#6f9a3a')}${path('M14 29 L-4 17 L14 34Z M50 29 L68 17 L50 34Z', '#c98a6a')}`,
					}),
				)
				.join('')}
			${actor('fantasma', '#f6efe2', 'gulp', 1290, 850, 4.6, { wear: `${path('M13 24 Q-6 2 -22 8 Q-20 30 12 36Z M51 24 Q70 2 86 8 Q84 30 52 36Z', '#8a5a34')}${path('M11 26 Q-4 11 -15 13 Q-11 27 11 33Z M53 26 Q68 11 79 13 Q75 27 53 33Z', '#e8b9a0')}${path('M13 24 Q16 10 30 10 Q28 20 18 22 Q14 24 13 30Z M51 24 Q48 10 34 10 Q36 20 46 22 Q50 24 51 30Z', '#8a5a34')}` })}
			${at(1470, 860, `${box(-54, -70, 108, 70, WOOD, 6)}${line('M-20 -70 v-16 h40 v16', DARK_WOOD, 8)}`)}${repeat(7, (i) => path(`M${420 + i * 110} ${870 - (i % 2) * 14} l26 -8 10 14 -24 10z`, ['#ffd24a', '#c98a5a', PINK][i % 3]))}${drop(780, 120, 1)}${drop(700, 150, 0.7)}`,
	},
	46: {
		// The pirate galleon was down here all along. «¡Eh, chicos!»
		views: [
			[250, 560, 340],
			[500, 130, 860],
		],
		draw: () =>
			`${stones('#2b3a44', 'rgba(0,0,0,.2)', 300, 170)}${path('M0 0 H1600 V300 L1480 180 L1400 320 L1290 130 L1160 210 L1060 90 L900 180 L760 80 L600 200 L480 110 L360 260 L240 150 L120 340 L0 220Z', '#16222a')}${path('M900 180 L1060 90 L1300 900 H760Z', '#bfe8ff', 'opacity=".16"')}
			${sea(640, '#2f8a96', '#0e3f54')}
			${move('sway', 1000, 720, `${line('M880 560 V150 M1130 560 V190', DARK_WOOD, 18)}${path('M770 210 Q880 180 1000 210 Q970 300 1000 380 Q880 350 770 380 Q800 300 770 210Z M1050 240 Q1130 220 1220 240 Q1200 320 1220 390 Q1130 370 1050 390 Q1070 320 1050 240Z', '#d9cba8')}${path('M800 400 Q880 380 970 400 L980 500 Q880 480 790 500Z', '#c9b88f')}${path('M880 150 h100 l-20 30 20 30 h-100z', INK)}${dot(918, 176, 13, WHITE)}${line('M898 196 l40 14 M938 196 l-40 14', WHITE, 5)}${path('M690 540 Q960 600 1290 500 L1330 440 L1390 450 Q1370 680 1230 740 H800 Q700 680 690 540Z', '#7a4a2a')}${line('M700 590 Q980 640 1370 540 M730 650 Q980 690 1330 620', '#54301a', 10)}${repeat(5, (i) => box(820 + i * 90, 600 + (i > 2 ? -10 : 0), 40, 34, '#2b1810', 4))}${line('M690 540 L560 450', '#7a4a2a', 18)}`)}
			${waves(720, '#1f6a7c')}${path('M0 900 V740 Q260 680 560 800 L640 900Z', '#4a5a60')}
			${actor('heroe', '#f2c79b', 'starstruck', 130, 810, 4.4, { wear: `${curls('#8a5a34')}${jacket('#d9b06a', '#9fc4e6')}` })}${actor('dino', '#f2c79b', 'hmm', 320, 830, 4.6, { wear: `${strawHat()}${stripes(RED, WHITE)}` })}${actor('pulpo', '#f2c79b', 'laugh', 500, 870, 3.8, { wear: bob('#c98a3a') })}
			${at(330, 800, `${path('M-90 -50 Q-40 -64 0 -50 T90 -50 V50 Q40 62 0 50 T-90 50Z', '#e9d09a')}${line('M-60 20 q20 -40 50 -10 t50 -30', '#a8622a', 7, 'stroke-dasharray="14 10"')}${line('M50 -30 l20 20 m0 -20 l-20 20', RED, 8)}`, 1, -4)}${at(650, 860, `${box(-60, -60, 120, 60, WOOD, 6)}${path('M-60 -60 Q-60 -104 0 -104 T60 -60Z', DARK_WOOD)}${repeat(5, (i) => dot(-40 + i * 20, -62, 12, AMBER))}`)}`,
	},
	47: {
		// One leg, two arms, one post. The seagull takes notes
		views: [
			[1190, 360, 320],
			[480, 180, 820],
		],
		draw: () =>
			`${sky('#f2703f', '#ffb35a', '#ffe3a0')}${sun(1150, 560, 130, '#fff3c0')}${sea(560, '#d98a5a', '#3f5f8f')}${path('M0 760 Q500 700 1000 770 T1600 740 V900 H0Z', '#e0b878')}
			${repeat(6, (i) => `${box(170 + i * 230, 620 - (i % 2) * 30, 54, 260 + (i % 2) * 30, '#6b4a34', 8)}${oval(197 + i * 230, 620 - (i % 2) * 30, 27, 9, '#8f6a4c')}`)}
			${move('sway', 884, 590, `${limb('M870 420 L880 500 L884 588', WHITE, 40)}${limb('M820 430 L720 420 L690 520', WHITE, 38)}${box(852, 580, 70, 20, '#f0c9a0', 8)}${actor('ninja', '#f0c9a0', 'angry', 850, 420, 5.6, { wear: `${path('M12 46 H52 V61 H12Z', WHITE)}${line('M26 46 L34 56 L42 46', '#c9d0d6', 3)}${box(12, 57, 40, 4.5, INK)}${box(12, 17, 40, 6, WHITE)}${dot(32, 20, 2.4, RED)}` })}${limb('M750 360 Q640 300 620 160', WHITE, 34)}${limb('M950 360 Q1060 300 1080 160', WHITE, 34)}${line('M620 160 q-34 -6 -46 30 M1080 160 q34 -6 46 30', '#f0c9a0', 18)}`)}
			${at(1347, 590, `${oval(0, -50, 52, 32, WHITE)}${dot(-44, -88, 24, WHITE)}${path('M-64 -92 L-98 -84 L-64 -78Z', ORANGE)}${dot(-50, -94, 5, INK)}${path('M10 -62 L70 -40 L16 -30Z', '#aab4bf')}${line('M-8 -20V0M10 -20V0', ORANGE, 6)}${box(-116, -60, 50, 64, '#fff6e0', 4)}${line('M-108 -44h34M-108 -30h34M-108 -16h22', '#8a949e', 4)}${box(-54, -106, 36, 7, RED)}`)}
			${actor('mago', '#d9a87a', 'proud', 250, 870, 4, { wear: `${path('M14 22 Q14 2 32 2 T50 22 L44 14 H20Z', '#8a8580')}${beard('#b9b4ac')}` })}`,
	},
	48: {
		// Seventy-two steps by heart. The escalator was right there
		views: [
			[1190, 490, 340],
			[420, 110, 860],
		],
		draw: () =>
			`${sky('#3f5f9a', '#f2a07a', '#ffe0a8')}${skyline(560, '#8a7a9a', '#ffe9b8', 31, 80, 260)}${repeat(9, (i) => `${box(220 - i * 26, 480 + i * 50, 860 + i * 52, 52, i % 2 ? '#d9cdb8' : '#cfc2ab')}${box(220 - i * 26, 480 + i * 50, 860 + i * 52, 12, '#f2e8d6')}`)}
			${shadow(650, 486, 130)}${actor('zombi', '#e0b08a', 'ecstatic', 650, 450, 6, { behind: legs('#8a949e', INK), wear: `${path('M12 46 H52 V61 H12Z', '#8a949e')}${path('M12 24 Q12 4 32 4 T52 24 Q44 14 32 15 T12 24Z', INK)}${path('M26 46 Q32 54 38 46 V61 H26Z', '#7a848e')}` })}${limb('M560 380 Q480 290 500 170', '#8a949e', 36)}${limb('M740 380 Q820 290 800 170', '#8a949e', 36)}${dot(500, 150, 34, RED)}${dot(800, 150, 34, RED)}
			${path('M1120 900 L1460 440 H1600 V900Z', '#55606e')}${repeat(9, (i) => box(1150 + i * 38, 820 - i * 50, 90, 50, i % 2 ? '#8d99a8' : '#7a8694'))}${line('M1090 830 L1420 390 H1600', INK, 24)}${line('M1090 830 L1420 390 H1600', '#3a4250', 8)}
			${actor('pulpo', PURPLE, 'whistle', 1330, 650, 4.2, { wear: bun('#c9c3d6') })}${at(1430, 560, `${box(-40, -60, 74, 60, AMBER, 6)}${line('M-24 -60 q21 -40 42 0', '#a86a10', 7)}`)}${actor('robot', TEAL, 'bored', 1200, 810, 3.8, { wear: cap(BLUE) })}
			${at(200, 840, `${oval(0, -40, 66, 36, '#8a5a34')}${dot(64, -80, 30, '#8a5a34')}${path('M50 -104 Q34 -90 44 -60Z', DARK_WOOD)}${dot(92, -76, 7, INK)}${dot(70, -86, 5, INK)}${line('M-40 -10V0M-20 -10V0M30 -10V0M46 -10V0', '#8a5a34', 12)}${path('M86 -62 q6 26 14 0z', PINK)}`, 1.2)}`,
	},
	49: {
		// The lift everybody tries at weddings. Here it takes eight arms
		views: [
			[730, 130, 330],
			[420, 90, 860],
		],
		draw: () =>
			`${sky('#3a1f3f', '#7a3a5a')}${box(0, 120, 1600, 20, DARK_WOOD)}${repeat(9, (i) => `${line(`M${i * 200} 120 q100 70 200 0`, '#2b1810', 5)}${dot(50 + i * 200, 148, 13, ['#ffd24a', '#ff8ab0', '#9fe0ff'][i % 3])}${dot(130 + i * 200, 152, 13, ['#ff8ab0', '#9fe0ff', '#ffd24a'][i % 3])}`)}${ground(740, '#8a5a34', '#b07a4a')}${spotlight(800, 0, 800, 380)}
			${repeat(8, (i) => actor((['dino', 'alien', 'robot', 'zombi', 'fantasma', 'tiburon', 'heroe', 'vampiro'] as const)[i], [GREEN, TEAL, ORANGE, '#9ab07a', '#c9b0e6', BLUE, AMBER, '#e59ab0'][i], (['ecstatic', 'starstruck', 'party', 'eager'] as const)[i % 4], [90, 230, 370, 500, 1100, 1240, 1370, 1510][i], 740, 3))}
			${move('bob', 800, 420, `${actor('fantasma', '#ffe0cc', 'ecstatic', 740, 300, 5, { turn: 82, wear: `${path('M10 40 Q4 2 32 2 T54 40 L48 46 Q50 16 32 16 T14 30Z', '#a8672a')}` })}${path('M500 244 Q560 220 740 210 L744 390 Q620 400 470 360 Q520 300 500 244Z', '#ff9ac2')}${limb('M820 380 Q900 440 980 400', '#ffe0cc', 20)}${limb('M830 220 Q930 170 1010 200', '#ffe0cc', 20)}`)}
			${['M750 600 Q640 560 620 400', 'M850 600 Q960 560 900 410', 'M770 580 Q710 500 700 400', 'M830 580 Q860 500 820 410'].map((d) => limb(d, '#2b2433', 30)).join('')}${actor('pulpo', '#e0b08a', 'proud', 800, 790, 6.6, { wear: `${quiff('#2b1810')}${path('M12 47 H24 L32 56 L40 47 H52 V60 H12Z', '#2b2433')}` })}${limb('M700 740 Q580 760 560 850', '#2b2433', 30)}${limb('M900 740 Q1020 760 1040 850', '#2b2433', 30)}
			${at(1290, 870, `${oval(0, -70, 120, 74, '#3f8f4a')}${path('M-116 -70 q30 -60 60 -62 q-20 60 10 134z M0 -144 q-16 70 0 148 h10 q-16 -80 6 -146z M60 -132 q40 60 10 130 l20 -14 q34 -60 -6 -106z', '#2c6b36')}`)}`,
	},
	50: {
		// The white suit owns the floor, until the wax comes into play
		views: [
			[620, 590, 340],
			[400, 170, 860],
		],
		draw: () =>
			`${sky('#1a0f3a', '#5a1f6b')}${glow(800, 160, 500, '#ff9af0', 0.35)}${line('M800 0 V80', '#8a949e', 8)}${dot(800, 150, 78, '#c9d6e6')}${line('M724 150H876M732 120H868M732 180H868M800 72V228M760 82q-30 68 0 136M840 82q30 68 0 136', '#6f84a8', 5)}${repeat(12, (i) => spark(100 + i * 130, 100 + ((i * 139) % 420), 0.6, ['#ffd24a', '#9fe0ff', '#ff9af0'][i % 3]))}
			${path('M180 900 L480 640 H1120 L1420 900Z', '#2b1648')}${repeat(4, (r) =>
				repeat(8, (c) => {
					const y = (n: number) => 640 + n * n * 16 + n * 1
					const xAt = (n: number, k: number) => 800 + (k - 4) * (80 + n * n * 4.7)
					return path(
						`M${xAt(r, c)} ${y(r)} H${xAt(r, c + 1)} L${xAt(r + 1, c + 1)} ${y(r + 1)} H${xAt(r + 1, c)}Z`,
						[PINK, AMBER, '#5fc9ff', GREEN, PURPLE, ORANGE][(r * 5 + c * 2) % 6],
						'stroke="#2b1648" stroke-width="5"',
					)
				}),
			)}
			${move('sway', 760, 800, `${limb('M730 660 L640 800', WHITE, 38)}${limb('M800 660 L900 790', WHITE, 38)}${box(590, 790, 80, 20, '#3a2415', 8)}${box(870, 782, 84, 20, '#3a2415', 8)}${actor('vampiro', '#e0b08a', 'proud', 760, 680, 6.4, { turn: -7, wear: `${quiff(INK)}${path('M10 47 L24 47 L32 60 L40 47 L54 47 V62 H10Z', WHITE)}${path('M24 47 L32 60 L40 47 L46 42 L36 45 H28 L18 42Z', '#15171c')}` })}${limb('M860 560 Q960 430 1000 280', WHITE, 34)}${line('M1000 280 L1016 226', '#e0b08a', 18)}${limb('M660 590 Q590 620 620 680', WHITE, 34)}`)}
			${actor('zombi', BLUE, 'whistle', 1330, 870, 4.4, { wear: cap('#3a5fb0') })}${line('M1260 800 L1180 880', WOOD, 12)}${path('M1130 890 L1180 860 L1214 890Z', '#9fc4e6')}${actor('fantasma', '#ff9ac2', 'starstruck', 250, 860, 4.6, { wear: curls('#a8672a') })}`,
	},
	51: {
		// One pull on the chain, and the whole swimming pool comes down, duck included
		views: [
			[820, 190, 330],
			[440, 130, 840],
		],
		draw: () =>
			`${sky('#0c0f22', '#26305c')}${spotlight(800, 0, 830, 460, '#bfe0ff')}${ground(800, '#141830', '#3a4680')}
			${line('M1180 820 L1150 560 M1010 820 L1040 560 M1150 560 L1210 300 M1030 700H1168', '#c9a06a', 20)}${path('M1000 560 H1180 L1170 590 H1010Z', '#a87a44')}
			${path('M700 70 Q690 220 720 330 Q700 420 760 470 Q820 420 830 480 Q900 430 930 500 Q980 420 960 330 Q1010 200 1000 70Z', '#8fd0ff', 'opacity=".8"')}${line('M760 90V420M830 90V440M900 90V450M950 90V330', WHITE, 9, 'opacity=".8"')}${splash(820, 470, 1.3, '#bfe6ff')}
			${move('sway', 940, 620, `${actor('fantasma', '#f0cfae', 'ecstatic', 960, 560, 5.4, { turn: -62, wear: `${curls('#3a2016')}${path('M12 48 H52 V60 H12Z', '#8a2f4a')}` })}${limb('M1000 560 Q1100 540 1120 600', '#8a2f4a', 40)}${limb('M1010 590 L860 640 L800 760', '#f0cfae', 30)}${limb('M1030 600 L930 700 L900 800', '#f0cfae', 30)}${box(770, 752, 50, 22, INK, 6)}${box(874, 794, 54, 22, INK, 6)}${limb('M830 400 Q760 370 700 430', '#f0cfae', 22)}`)}
			${line('M640 0 V330 M630 340 h20', '#c9d0d6', 6)}${path('M700 0 H1000 L1040 70 H660Z', '#8d99a8')}
			${fade(0.35, path('M770 380 Q820 330 900 380 L960 470 Q880 420 740 470Z', '#dff2ff'))}${repeat(12, (i) => drop(560 + i * 60, 300 + ((i * 131) % 360), 0.8 + (i % 3) * 0.3, '#bfe6ff'))}
			${at(900, 260, `${oval(0, 0, 44, 30, AMBER)}${dot(34, -34, 22, AMBER)}${path('M52 -36 L78 -30 L52 -24Z', ORANGE)}${dot(40, -40, 4, INK)}`, 1, 24)}${actor('zombi', BLUE, 'shocked', 420, 810, 4.4, { wear: cap('#3a5fb0') })}${limb('M490 690 Q600 600 630 350', BLUE, 18)}`,
	},
	52: {
		// The limo, the roses, the fire escape... and the ladder is one floor short
		views: [
			[640, 300, 320],
			[420, 190, 860],
		],
		draw: () =>
			`${stones('#a8604a', 'rgba(60,20,15,.3)', 110, 50, 740)}${repeat(6, (i) => windowPane(80 + (i % 3) * 260, 90 + Math.floor(i / 3) * 290, 130, 180, '#bfe0f2', '#f2e6d0'))}${ground(740, '#5b5f6b', '#8a8f9c')}
			${repeat(2, (i) => `${box(930, 230 + i * 260, 560, 20, '#2b303b')}${line(`M930 ${150 + i * 260} H1490 ${repeat(12, (k) => `M${940 + k * 50} ${150 + i * 260}V${230 + i * 260}`)}`, '#2b303b', 7)}`)}${line('M1420 250 L1180 490 M1470 250 L1230 490', '#2b303b', 9)}${repeat(6, (i) => line(`M${1400 - i * 40} ${272 + i * 40}h50`, '#2b303b', 8))}${line('M1000 510 V600 M1070 510 V600 M1000 540h70M1000 580h70', '#2b303b', 9)}${windowPane(1130, 50, 170, 170, '#ffe3b0', '#f2e6d0')}
			${actor('pulpo', '#ffdcc8', 'starstruck', 1180, 236, 4.2, { wear: `${curls('#b8452a')}${path('M12 48 H52 V60 H12Z', RED)}` })}${line('M940 150 H1490', '#2b303b', 9)}
			${box(160, 620, 1060, 150, WHITE, 30)}${path('M330 622 L400 530 H960 L1040 622Z', '#dfe3e6')}${repeat(4, (i) => box(420 + i * 138, 548, 118, 66, '#3a4454', 6))}${box(160, 690, 1060, 14, '#c9d0d6')}${wheel(320, 770, 56)}${wheel(1060, 770, 56)}${oval(1206, 672, 14, 22, '#fff2b8')}
			${actor('heroe', '#e9b98f', 'nervous', 760, 530, 5.2, { wear: `${quiff('#8a8580')}${suit('#3a3f4b', BLUE)}` })}${limb('M850 450 Q900 400 890 330', '#3a3f4b', 26)}${at(886, 320, `${path('M-46 -40 L0 50 L46 -40Z', '#dff0e6')}${[-34, -12, 12, 34, 0].map((x, i) => dot(x, -50 - (i % 2) * 16, 18, RED)).join('')}`)}${limb('M670 460 Q620 420 640 370', '#3a3f4b', 26)}${umbrella(612, 420, 0.62, '#2b303b', '#15181f', -30)}
			${actor('robot', '#c9d0d6', 'bored', 1120, 620, 2.6, { wear: cap(INK) })}${heart(1010, 330, 0.7)}`,
	},
	53: {
		// He came with cards so as not to wake anybody. This one says pizza
		views: [
			[570, 650, 340],
			[380, 300, 860],
		],
		draw: () =>
			`${sky('#131a38', '#2f3a66')}${stones('#6b4a48', 'rgba(0,0,0,.28)', 120, 60, 740)}${ground(740, '#dfe9f5', WHITE)}${box(900, 180, 420, 580, '#f2e9dc')}${box(940, 220, 340, 540, '#ffd98f')}${glow(1110, 480, 430, '#ffd98f', 0.5)}${path('M940 220 L870 260 V800 L940 760Z', '#9c2a30')}${box(880, 740, 460, 40, '#c9c3b8')}
			${at(1390, 700, `${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => dot(Math.cos(i * 0.785) * 44, -360 + Math.sin(i * 0.785) * 44, 24, i % 2 ? '#3f8f4a' : '#2f7a3f')).join('')}${bow(RED, 0, -316)}`)}
			${actor('fantasma', '#ffe0cc', 'laugh', 1110, 750, 6, { wear: `${longHair('#d9a84a')}${path('M12 48 H52 V60 H12Z', '#f6e7d0')}` })}
			${actor('ninja', '#e9b98f', 'nervous', 560, 800, 6.4, { wear: `${path('M12 22 Q12 4 32 4 T52 22 L44 14 H20Z', '#6b4226')}${scarf('#3a5fb0')}${jacket('#2b303b', '#2b303b')}` })}${limb('M440 740 Q440 820 590 810', '#2b303b', 30)}${limb('M690 730 Q760 740 790 720', '#2b303b', 30)}
			${at(720, 790, `${box(-130, -90, 260, 180, '#fffdf4', 6, 'stroke="#d9d0bd" stroke-width="5"')}${path('M-70 -50 Q0 -80 70 -50 L0 70Z', '#ffd24a')}${path('M-78 -48 Q0 -84 78 -48 L66 -34 Q0 -62 -66 -34Z', '#d9904a')}${dot(-22, -22, 13, RED)}${dot(24, -16, 13, RED)}${dot(0, 20, 12, RED)}`, 0.95, -5)}${repeat(4, (i) => at(300 + i * 12, 840 - i * 12, box(-90, -14, 180, 22, '#fffdf4', 3, 'stroke="#d9d0bd" stroke-width="3"'), 1, i * 4 - 6))}
			${at(210, 830, `${box(-60, -110, 120, 110, '#3a3f4b', 10)}${dot(0, -56, 32, '#8d99a8')}${dot(0, -56, 12, INK)}`)}${note(250, 660, 0.8)}${snow(60)}`,
	},
	54: {
		// The cheeks, the scream, and two visitors who have met the paint tin
		views: [
			[640, 480, 320],
			[380, 240, 860],
		],
		draw: () =>
			`${tiles(0, 0, 1600, 700, 70, '#dbe8d8', 'rgba(60,110,80,.16)')}${box(430, 60, 760, 640, '#a8763f', 14)}${box(464, 94, 692, 600, '#cfe6ee')}${line('M500 180 L620 100 M500 260 L740 100', WHITE, 14, 'opacity=".6"')}
			${actor('heroe', '#f7d3b4', 'shocked', 800, 800, 11, { wear: `${path('M12 24 Q10 2 34 2 Q56 4 52 24 Q44 12 34 16 Q20 12 12 24Z', '#e9c46a')}${path('M12 52 H52 V61 H12Z', '#b8342a')}${line('M14 55h36', WHITE, 2, 'stroke-dasharray="3 3"')}` })}${limb('M560 760 Q560 640 616 590', '#b8342a', 54)}${limb('M1040 760 Q1040 640 984 590', '#b8342a', 54)}${path('M596 620 Q590 520 640 500 Q668 560 660 640Z M1004 620 Q1010 520 960 500 Q932 560 940 640Z', '#f7d3b4')}${line('M610 540l34 50M990 540l-34 50', '#d9a884', 6)}
			${box(0, 690, 1600, 50, '#f4f7fb')}${box(0, 740, 1600, 160, '#c9d6c9')}${at(540, 690, `${box(-30, -90, 60, 90, '#4f8fd0', 8)}${box(-14, -116, 28, 28, '#c9d0d6', 4)}`)}
			${windowPane(1260, 130, 280, 320, '#1f2a4f', WHITE)}${actor('zombi', '#c9a27a', 'dizzy', 1330, 440, 3.4, { wear: cap('#3a342e') })}${actor('vampiro', '#d9b08a', 'angry', 1470, 440, 3.2, { wear: bowler('#4a3a2a') })}<g fill="none" stroke="${WHITE}" stroke-width="14"><path d="M1400 130v320M1260 290h280"/></g>
			${move('swing', 1400, 0, `${line('M1400 0 V80', WOOD, 7)}${box(1350, 80, 100, 96, '#c9d0d6', 8)}${box(1350, 104, 100, 44, RED)}${path('M1352 90 h60 v40 q-14 20 -22 0 v-8 h-38z', '#ffd24a')}`)}`,
	},
	55: {
		// He trims the hedge in the shape of... a remote control
		views: [
			[430, 350, 320],
			[380, 190, 860],
		],
		draw: () =>
			`${sky('#9fd4f0', '#e6f6ea')}${repeat(4, (i) => `${box(60 + i * 410, 420, 280, 180, ['#f6c6d0', '#c6e6d0', '#f6e6a8', '#c6d6f2'][i])}${path(`M${30 + i * 410} 424 L${200 + i * 410} 310 L${370 + i * 410} 424Z`, ['#d98a9c', '#7fb896', '#d9b85a', '#8a9fd0'][i])}${box(170 + i * 410, 490, 60, 110, WHITE)}`)}${ground(600, '#8fc860', '#a8dc78')}
			${at(1000, 800, `${box(-130, -560, 260, 560, '#3f8f3a', 50)}${repeat(26, (i) => dot(-120 + ((i * 83) % 240), -540 + ((i * 131) % 520), 30, i % 2 ? '#4fa348' : '#388034'))}${dot(0, -470, 32, '#d8434a')}${repeat(6, (i) => dot(-60 + (i % 3) * 60, -370 + Math.floor(i / 3) * 64, 20, '#eaf6e0'))}${dot(0, -180, 60, '#eaf6e0')}${dot(0, -180, 24, '#388034')}`)}
			${at(1360, 830, `${box(-16, -60, 32, 60, DARK_WOOD)}${path('M-120 -70 Q-130 -190 -40 -210 L-30 -330 L10 -350 L90 -330 L80 -290 L30 -280 Q120 -200 110 -70Z', '#4fa348')}${dot(20, -320, 6, INK)}`)}
			${actor('zombi', '#f2e9e6', 'sad', 620, 830, 6.6, { wear: `${path('M6 30 L-2 14 L10 16 L6 0 L20 8 L24 -8 L34 6 L46 -6 L48 8 L62 2 L56 16 L66 18 L58 32 Q50 16 32 16 T6 30Z', INK)}${path('M10 46 H54 V62 H10Z', '#15171c')}${line('M14 50h36M14 54h36M14 58h36', '#6b7280', 1.6)}${line('M16 38l5 3M46 42l5 -2', '#b98a8a', 1.5)}` })}
			${limb('M510 720 Q440 620 520 520', '#15171c', 28)}${limb('M740 720 Q820 680 820 600', '#15171c', 28)}${[
				[520, 510, -20],
				[820, 590, 20],
			]
				.map(([x, y, turn]) =>
					at(
						x,
						y,
						`${[-36, -14, 12, 36].map((a) => `<g transform="rotate(${a})">${path('M-9 0 L-5 -150 L5 -164 L9 0Z', '#dfe6ee', 'stroke="#8a949e" stroke-width="2.5"')}</g>`).join('')}${dot(0, 0, 18, '#8a949e')}`,
						1,
						turn,
					),
				)
				.join('')}
			${repeat(14, (i) => path(`M${760 + ((i * 97) % 420)} ${380 + ((i * 61) % 440)} q16 -14 26 2 q-14 14 -26 -2z`, '#4fa348'))}${actor('pulpo', '#f2c6d6', 'hmm', 230, 840, 4.2, { wear: `${curls('#d9a05a')}${necklace()}` })}`,
	},
	56: {
		// On the spiral hill under the moon, and the present says «socks»
		views: [
			[930, 420, 320],
			[420, 110, 860],
		],
		draw: () =>
			`${sky('#14102a', '#3f2f6b')}${dot(800, 380, 330, '#fbeaa0')}${fade(0.1, dot(680, 300, 60, INK) + dot(930, 480, 80, INK) + dot(860, 200, 36, INK))}
			${path('M0 900 V820 Q300 800 520 690 Q700 590 960 590 Q1150 590 1170 470 Q1180 380 1100 370 Q1030 370 1030 430 Q1034 470 1076 466 Q1050 490 1016 462 Q980 420 1020 360 Q1080 300 1170 350 Q1260 420 1220 560 Q1170 700 1000 740 Q900 780 1000 900Z', '#07060f')}${path('M1000 900 Q900 780 1200 800 T1600 780 V900Z', '#0b0918')}
			${actor('fantasma', '#f6f4ea', 'laugh', 830, 420, 4.6, { wear: `${line('M18 42 Q32 52 46 42 M23 42v6M28 44v6M32 45v6M36 44v6M41 42v6', INK, 2)}${dot(24, 31, 8, INK)}${dot(40, 31, 8, INK)}${santaHat()}` })}${path('M800 420 L770 600 H810 L830 470 L850 600 H890 L860 420Z', '#15131f')}${line('M806 430V590M850 430V590', WHITE, 3)}${path('M830 424 L770 396 L786 440Z M830 424 L890 396 L874 440Z', '#15131f')}${limb('M800 440 Q720 430 700 500', '#15131f', 14)}${limb('M860 440 Q930 430 960 480', '#15131f', 14)}
			${at(1000, 500, `${box(-48, -40, 96, 80, '#3f8f4a')}${box(-10, -40, 20, 80, RED)}${bow(RED, 0, -46)}`)}${at(684, 560, `${path('M-16 -60 H16 V10 Q40 20 36 40 H-16Z', RED)}${box(-18, -64, 36, 14, WHITE, 4)}`)}
			${repeat(6, (i) => at(150 + i * 250, 880, `${path('M-50 0 V-100 Q-50 -140 0 -140 T50 -100 V0Z', '#3a3552')}${line('M0 -110V-60M-18 -92H18', '#5b5478', 8)}`, 0.8 + (i % 2) * 0.2, i % 2 ? 6 : -6))}${repeat(4, (i) => at(1260 + i * 80, 880 - (i % 2) * 14, `${oval(0, -32, 42, 34, ORANGE)}${path('M-20 -40 l8 -14 8 14z M6 -40 l8 -14 8 14z M-20 -24 q20 20 40 0z', INK)}`))}${repeat(3, (i) => at(260 + i * 90, 170 + i * 60, path('M0 0 Q-20 -24 -50 -10 Q-34 -4 -30 12 Q-14 2 0 14 Q14 2 30 12 Q34 -4 50 -10 Q20 -24 0 0Z', '#07060f'), 1 - i * 0.2))}`,
	},
	57: {
		// He said he shone in the sunlight. He meant like a disco ball
		views: [
			[980, 560, 320],
			[420, 260, 820],
		],
		draw: () =>
			`${sky('#3f5f6b', '#8fb0a8')}${repeat(12, (i) => pine(60 + i * 140, 640 + (i % 3) * 30, 1.7 + (i % 3) * 0.3, i % 2 ? '#2f5048' : '#3a5f54'))}${path('M700 0 L940 0 L1160 900 H520Z', '#fff6c8', 'opacity=".28"')}${ground(690, '#4a6b4f', '#5f8562')}${repeat(5, (i) => oval(110 + i * 350, 800, 90, 30, '#6b7a6f'))}
			${glow(800, 540, 400, '#e6f2ff', 0.8)}
			${actor('vampiro', '#eaf0fa', 'smug', 780, 830, 8.4, { wear: `${path('M10 26 Q4 4 22 4 Q28 -8 42 0 Q60 0 54 26 L48 16 L40 22 L32 14 L22 22 L16 16Z', '#6b4a34')}${path('M12 50 H26 L32 58 L38 50 H52 V61 H12Z', '#3a4a5f')}${repeat(12, (i) => path(`M${[15, 20, 32, 44, 48, 16, 31, 47, 18, 27, 38, 46][i]} ${[21, 17, 24, 17, 22, 40, 38, 41, 47, 50, 49, 46][i]} l2.6 -2.6 2.6 2.6 -2.6 2.6z`, ['#8fc9ff', WHITE, '#ffd0f0', '#fff0a0'][i % 4]))}` })}
			${repeat(14, (i) => move('glow', 800, 500, spark(i % 2 ? 1010 - ((i * 37) % 70) : 540 + ((i * 43) % 80), 250 + ((i * 109) % 460), 0.5 + (i % 4) * 0.25, ['#ffffff', '#9fe0ff', '#ffd0f0', '#fff0a0'][i % 4]), 1.2 + (i % 4) * 0.4, i * 0.3))}
			${line('M780 0 V330', '#c9d0d6', 4)}
			${actor('fantasma', '#f0d2be', 'cool', 1140, 820, 5.6, { wear: `${longHair('#5a3823')}${jacket('#4a7a6b', '#c9d6d0')}` })}${actor('zombi', '#a8744a', 'hate', 330, 830, 5, { wear: `${pointyEars('#6b4a34', '#a8744a')}${path('M12 24 Q12 4 32 4 T52 24 Q40 14 12 24Z', INK)}` })}${note(1010, 380)}${note(560, 330, 0.8)}`,
	},
	58: {
		// At the end of the corridor they only want somebody to play parchís with
		views: [
			[650, 430, 300],
			[480, 300, 680],
		],
		draw: () =>
			`${box(0, 0, 1600, 900, '#c9b48a')}${path('M0 0 H1600 L1060 220 H540Z', '#e9dfc4')}${path('M540 220 H1060 V620 H540Z', '#b59a68')}${path('M0 0 L540 220 V620 L0 900Z M1600 0 L1060 220 V620 L1600 900Z', '#d9c79a')}${path('M0 900 L540 620 H1060 L1600 900Z', '#b8432a')}
			${repeat(3, (r) =>
				repeat(5, (c) => {
					const y = [640, 700, 800][r]
					const s = [0.55, 0.85, 1.35][r]
					const x = 800 + (c - 2) * [130, 185, 290][r]
					return at(x, y, `${path('M-50 0 L-25 -28 H25 L50 0 L25 28 H-25Z', '#e0822f')}${path('M-28 0 L-14 -15 H14 L28 0 L14 15 H-14Z', '#5a1f14')}`, s)
				}),
			)}
			${[0, 1].map((i) => `<g${i ? ' transform="translate(1600 0) scale(-1 1)"' : ''}>${path('M90 130 L210 180 V740 L90 810Z', WHITE)}${path('M300 212 L380 246 V660 L300 702Z', WHITE)}${dot(192, 480, 9, AMBER)}${dot(368, 470, 6, AMBER)}</g>`).join('')}${box(740, 290, 120, 330, WHITE)}
			${[700, 900].map((x) => actor('fantasma', '#f6e2d6', x < 800 ? 'calm' : 'bored', x, 640, 5, { behind: dress('#9fc4ea'), wear: `${path('M8 30 Q6 4 32 4 T56 30 Q44 14 32 15 T8 30Z', '#7a5230')}${bow(PINK, 48, 8)}${bow(PINK, 32, 52)}` })).join('')}${limb('M790 590 Q800 606 812 590', '#f6e2d6', 14)}
			${at(800, 720, `${path('M-110 0 L-80 -50 H80 L110 0Z', WHITE)}${path('M-98 -6 L-84 -28 H-20 V-6Z', RED)}${path('M98 -6 L84 -28 H20 V-6Z', BLUE)}${path('M-76 -32 L-68 -44 H-20 V-32Z', AMBER)}${path('M76 -32 L68 -44 H20 V-32Z', GREEN)}`, 1.15)}
			${at(560, 870, `<g fill="none" stroke="${RED}" stroke-width="16"><path d="M-60 -40 L40 -120 L90 -40 M40 -120 L20 -170 M-20 -176 H60"/></g>${wheel(90, -34, 44)}${wheel(-76, -24, 28)}${wheel(-30, -24, 28)}`, 1.2)}${actor('ninja', BLUE, 'frozen', 550, 800, 3.6, { wear: bob('#6b4226') })}`,
	},
	59: {
		// The bed has been floating for an hour and the soup is going everywhere
		views: [
			[920, 560, 330],
			[420, 180, 860],
		],
		draw: () =>
			`${room('#3a4658', '#2b2a33', 730)}${repeat(9, (i) => line(`M${i * 200} 0V704`, '#44526a', 20))}${windowPane(1180, 100, 290, 380, '#aebfe0', '#20283a')}${path('M1140 70 Q1220 300 1130 520 H1190 Q1240 300 1220 70Z M1510 70 Q1440 300 1530 520 H1470 Q1420 300 1430 70Z', '#8a94a8')}${path('M1180 480 L1470 480 L1300 900 H700Z', '#aebfe0', 'opacity=".14"')}
			${oval(700, 850, 330, 30, '#000', 'opacity=".4"')}
			${move('bob', 700, 560, `${bed(700, 640, 1.15, '#6b7a9a', '#4a3a34')}${actor('zombi', '#a8c48a', 'hate', 560, 520, 5.4, { turn: -16, wear: `${path('M8 54 Q0 4 32 4 T56 54 L50 50 Q52 18 32 18 T14 50Z', '#6b5a3c')}${path('M12 50 H52 V61 H12Z', '#e6edf7')}` })}`)}
			${path('M640 480 Q800 380 930 560 Q960 600 1010 590 Q940 640 890 580 Q790 440 650 516Z', '#8fbf3a')}${repeat(6, (i) => dot(760 + i * 50, 420 + ((i * 53) % 130), 12 + (i % 3) * 4, '#8fbf3a'))}
			${actor('robot', '#e9d6c4', 'nervous', 1100, 840, 6, { wear: `${path('M12 24 Q12 6 32 6 T52 24 Q40 14 12 24Z', '#c9c9c9')}${path('M12 48 H52 V61 H12Z', '#15171c')}${box(27, 48, 10, 6, WHITE)}${path('M14 22 q8 -8 16 2 q10 -8 18 4 l2 10 q-8 2 -8 10 q-4 4 -6 -6 q-10 4 -12 -4 q-8 0 -10 -16z', '#8fbf3a', 'opacity=".92"')}${dot(24, 31, 3, INK)}${dot(40, 31, 3, INK)}` })}
			${at(960, 820, `${path('M-70 -40 H70 Q66 20 0 20 T-70 -40Z', WHITE)}${oval(0, -40, 70, 14, '#8fbf3a')}`)}${line('M1010 760 L1080 690', '#c9d0d6', 10)}${umbrella(1340, 880, 0.8, '#2b2f3b', '#1a1d26', 18)}${actor('dino', PURPLE, 'whistle', 1330, 860, 4)}`,
	},
	60: {
		// He offers a balloon from the drain. The boat is a parking ticket
		views: [
			[850, 660, 330],
			[420, 290, 860],
		],
		draw: () =>
			`${sky('#46525f', '#7f8c96')}${repeat(5, (i) => `${box(40 + i * 330, 260, 240, 260, ['#8a7a6b', '#6f7f8a', '#8a6b6b', '#7a8a6f', '#8a856b'][i])}${path(`M${10 + i * 330} 264 L${160 + i * 330} 160 L${310 + i * 330} 264Z`, '#4a4f5a')}${windowPane(90 + i * 330, 320, 60, 80, '#ffe3a0', '#dfe3e6')}`)}${box(0, 520, 1600, 110, '#9aa39a')}${box(0, 630, 1600, 190, '#b3b0a8')}${box(0, 810, 1600, 90, '#4a5260')}${box(0, 630, 1600, 16, '#cfccc4')}
			${box(440, 670, 720, 150, '#14171c', 34)}${box(410, 646, 780, 34, '#8f8c84', 10)}
			${actor('vampiro', '#f6f4ee', 'evil', 640, 862, 4.6, { wear: `${[4, 2, 12].map((x, i) => dot(x + 2, [30, 18, 8][i], 9, '#e0622a')).join('')}${[60, 62, 52].map((x, i) => dot(x - 2, [30, 18, 8][i], 9, '#e0622a')).join('')}${redNose(4.5)}${line('M20 22 L24 44 M44 22 L40 44', RED, 2)}` })}${box(440, 806, 720, 20, '#9a978f')}
			${limb('M760 770 Q860 780 900 720', '#e6e2d6', 26)}${move('sway', 900, 720, `${line('M900 720 Q880 560 920 400', 'rgba(20,20,30,.6)', 4)}${oval(920, 330, 66, 80, RED)}${path('M920 408 l-12 18 h24z', RED)}${oval(898, 300, 13, 20, WHITE, 'opacity=".55"')}`)}
			${at(1010, 850, `${path('M-90 -30 H90 L56 20 H-56Z', '#ffe27a')}${path('M0 -30 L-46 -30 L0 -104 L46 -30Z', '#fff0b0')}${words(0, 10, 34, 'MULTA', RED)}`)}${path('M0 850 q50 -20 100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 V900 H0Z', '#7f93ab', 'opacity=".6"')}
			${actor('heroe', '#f2cfae', 'hmm', 1330, 810, 5.6, { behind: cape('#ffd24a'), wear: `${path('M8 62 V26 Q8 4 32 4 T56 26 V62 H48 V26 Q46 16 32 16 T16 26 V62Z', '#ffd24a')}${path('M12 50 H52 V61 H12Z', '#ffd24a')}` })}${rain('#dfe9f2')}`,
	},
}
