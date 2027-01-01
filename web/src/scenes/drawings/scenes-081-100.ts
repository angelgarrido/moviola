// Scenes 81 to 100. Which film each one plays is in `catalog.ts`.
import {
	AMBER,
	actor,
	at,
	BLUE,
	beard,
	bed,
	bench,
	bob,
	book,
	bow,
	bowler,
	bowTie,
	box,
	bun,
	cap,
	cape,
	car,
	clock,
	cloud,
	curls,
	DARK_WOOD,
	darkGlasses,
	dot,
	drop,
	dust,
	ears,
	fade,
	flame,
	flower,
	GREEN,
	ghostly,
	glow,
	gown,
	ground,
	headband,
	hills,
	INK,
	jacket,
	legs,
	limb,
	line,
	longHair,
	mountains,
	move,
	necklace,
	note,
	ORANGE,
	oval,
	PINK,
	PURPLE,
	palm,
	path,
	pine,
	popcorn,
	quiff,
	RED,
	rain,
	redNose,
	repeat,
	room,
	roundGlasses,
	type Scene,
	santaHat,
	scarf,
	sea,
	shade,
	shadow,
	sky,
	skyline,
	smallMoustache,
	smoke,
	spark,
	speed,
	spotlight,
	stars,
	stones,
	strawHat,
	streetLamp,
	stripes,
	suit,
	sun,
	TEAL,
	table,
	topHat,
	umbrella,
	WHITE,
	WOOD,
	wheel,
	windowPane,
	words,
} from '../kit'

/** A tear-off calendar that always shows the same day */
const sameDay = (x: number, y: number, turn: number) => at(x, y, `${box(-44, -50, 88, 100, '#fffaf0', 4)}${box(-44, -50, 88, 26, RED, 4)}${words(0, 38, 66, '2')}`, 1, turn)

/** A seagull or a crow standing, looking left */
const bird = (x: number, y: number, s: number, color: string, beak = ORANGE) =>
	at(
		x,
		y,
		`${oval(0, -34, 40, 24, color)}${dot(-34, -58, 18, color)}${path('M-50 -62 L-78 -54 L-50 -48Z', beak)}${dot(-38, -62, 4, color === WHITE ? INK : WHITE)}${path('M20 -48 L66 -40 L24 -22Z', color === WHITE ? '#aab4bf' : '#2b303b')}${line('M-6 -12V0M8 -12V0', beak, 5)}`,
		s,
	)

/** A bird in the air, wings up */
const flying = (x: number, y: number, s: number, color: string, turn = 0) =>
	at(
		x,
		y,
		`${oval(0, 0, 40, 17, color)}${dot(-38, -8, 14, color)}${path('M-50 -12 L-74 -4 L-50 0Z', ORANGE)}${path('M-14 -6 Q-10 -70 50 -86 Q40 -40 22 -4Z', color)}${path('M34 -6 L72 -14 L64 10Z', color)}${dot(-41, -11, 3, color === WHITE ? INK : WHITE)}`,
		s,
		turn,
	)

const skull = () =>
	`${dot(24, 31, 7.4, INK)}${dot(40, 31, 7.4, INK)}${dot(24, 31, 2.6, AMBER)}${dot(40, 31, 2.6, AMBER)}${path('M32 36 L29.5 40 H34.5Z', INK)}${line('M21 46 Q32 53 43 46 M25 46v4M30 48v4M34 48v4M39 46v4', INK, 1.8)}`

export const scenes: Record<number, Scene> = {
	81: {
		// Six in the morning. Again. And again the one from the hat on top of the bed
		views: [
			[930, 500, 320],
			[420, 300, 860],
		],
		draw: () =>
			`${room('#8fa3a0', '#6b4f3a', 740)}${repeat(9, (i) => line(`M${i * 200} 0V714`, '#9fb3b0', 30))}${windowPane(1180, 110, 300, 300, '#cfe0ee')}${repeat(16, (i) => dot(1200 + ((i * 89) % 260), 130 + ((i * 61) % 260), 7, WHITE))}
			${repeat(18, (i) => sameDay(90 + (i % 9) * 122, 110 + Math.floor(i / 9) * 140, ((i * 37) % 17) - 8))}
			${bed(560, 820, 1.3, '#a8583c')}${actor('fantasma', '#e0b898', 'bored', 340, 690, 6, { turn: -14, wear: `${path('M12 24 Q6 6 20 8 Q26 -2 34 6 Q46 0 52 24 Q42 14 32 16 Q20 14 12 24Z', '#5f4a3a')}${stripes('#dfe9f2', '#7a94b0')}` })}
			${move('bob', 760, 620, actor('ninja', '#8a5f3c', 'ecstatic', 760, 640, 5, { wear: `${ears('#8a5f3c', '#c99a70')}${topHat()}${box(28.5, 41, 3.4, 7, WHITE)}${box(32.5, 41, 3.4, 7, WHITE)}${path('M12 48 Q32 42 52 48 V61 H12Z', '#c99a70')}` }), 0.45)}
			${table(1180, 890, 300, 190, '#7a5236')}${move('shake', 1120, 680, `${box(990, 560, 290, 130, '#3a2a24', 16)}${box(1010, 580, 250, 90, '#140a0a', 8)}${words(1135, 654, 88, '6:00', '#ff5a3c')}${dot(1030, 552, 16, '#8d99a8')}${dot(1240, 552, 16, '#8d99a8')}`)}${note(1330, 560)}${note(940, 540, 0.8)}${sameDay(1420, 820, 12)}`,
	},
	82: {
		// He sees them everywhere. They have taken a number
		views: [
			[620, 520, 330],
			[380, 270, 860],
		],
		draw: () =>
			`${room('#2b2f4f', '#2a2030', 740)}${repeat(7, (i) => path(`M${90 + i * 240} 120 l14 -34 l14 34 l36 2 l-28 24 l10 36 l-32 -20 l-32 20 l10 -36 l-28 -24z`, '#3a3f66'))}${bed(800, 830, 1.35, '#a83240')}
			${glow(780, 560, 420, '#9fc4ff', 0.35)}
			${path('M600 760 Q590 430 780 420 Q970 430 960 760Z', '#a83240')}${actor('heroe', '#f2d0b4', 'frozen', 780, 750, 6.6, { wear: `${path('M12 26 Q12 6 32 6 T52 26 Q42 14 32 15 T12 26Z', '#c9a06a')}` })}${path('M600 760 Q590 430 780 420 Q970 430 960 760 L910 770 Q930 490 780 486 Q630 490 650 770Z', '#8c2634')}
			${fade(0.5, `${dot(890, 660, 20, WHITE)}${dot(926, 640, 26, WHITE)}${dot(970, 620, 18, WHITE)}`)}
			${[
				[170, 800, 5.6, 'hmm', '12'],
				[400, 760, 4.8, 'bored', '13'],
				[1200, 790, 5.8, 'whistle', '14'],
				[1430, 820, 6, 'sleepy', '15'],
			]
				.map(([x, y, s, mood, n], i) =>
					move(
						'bob',
						x as number,
						y as number,
						`${ghostly(x as number, y as number, s as number, mood as 'hmm')}${fade(0.9, at((x as number) + 70, (y as number) - 40, `${box(-34, -40, 68, 64, '#fff6e0', 4)}${words(0, 12, 48, n as string, RED)}`, 1, 8))}`,
						1.6 + i * 0.3,
					),
				)
				.join('')}
			${at(800, 130, `${box(-210, -60, 420, 110, '#14182b', 12)}${words(0, 24, 74, 'TURNO 11', '#ff6a5a')}`)}`,
	},
	83: {
		// The steps were so much easier going down. Up, he takes the lift
		views: [
			[640, 590, 330],
			[400, 260, 860],
		],
		draw: () =>
			`${sky('#8f9aa0', '#d9cba8')}${box(0, 0, 430, 900, '#6b4a3f')}${box(1170, 0, 430, 900, '#5f4a4a')}${repeat(6, (i) => windowPane(60 + (i % 2) * 180, 70 + Math.floor(i / 2) * 240, 110, 150, '#3a4250', '#a8937a'))}${repeat(6, (i) => windowPane(1240 + (i % 2) * 180, 50 + Math.floor(i / 2) * 240, 110, 150, '#3a4250', '#a8937a'))}
			${repeat(13, (i) => `${box(430 - i * 13, 130 + i * 60, 740 + i * 26, 62, i % 2 ? '#b5b0a4' : '#a8a396')}${box(430 - i * 13, 130 + i * 60, 740 + i * 26, 14, '#d6d1c4')}`)}${line('M440 60 L270 800 M1160 60 L1330 800', '#3a3f4a', 14)}
			${move(
				'sway',
				790,
				800,
				`${limb('M750 680 L690 790', '#8c2530', 46)}${limb('M840 670 L960 640 L950 740', '#8c2530', 46)}${box(640, 780, 84, 24, '#4a2a1a', 8)}${box(920, 730, 84, 24, '#4a2a1a', 8)}
			${actor('fantasma', '#f6f4ee', 'party', 790, 700, 7.4, { turn: 9, wear: `${path('M10 30 Q2 6 20 8 Q28 -4 38 4 Q58 2 54 30 L46 16 L36 20 L26 14 L18 18Z', '#3f9a5f')}${redNose(3.6)}${path('M17 26 L24 16 L31 26Z M33 26 L40 16 L47 26Z', '#3a6fd0', 'opacity=".75"')}${path('M12 48 H26 L32 60 L38 48 H52 V62 H12Z', '#a3262e')}${path('M26 48 H38 L32 60Z', '#3f9a5f')}${path('M30 50h4l-2 9z', '#d9902f')}` })}${limb('M650 570 Q540 520 520 380', '#a3262e', 38)}${dot(518, 362, 22, '#f6f4ee')}${limb('M930 580 Q1040 560 1080 450', '#a3262e', 38)}${dot(1084, 434, 22, '#f6f4ee')}`,
			)}
			${note(440, 330)}${note(1130, 330, 0.8)}${actor('pulpo', PURPLE, 'angry', 1230, 860, 5, { wear: bun('#c9c3d6') })}${at(1100, 860, `${path('M-50 -80 H50 L40 0 H-40Z', '#3f8f6b')}${oval(-10, -92, 16, 40, '#d9a05a', 'transform="rotate(20 -10 -92)"')}${dot(24, -86, 20, RED)}`)}${actor('dino', TEAL, 'whistle', 330, 860, 4.4, { wear: headband() })}`,
	},
	84: {
		// A lovely view, a lovely dance, and neither remembers where they parked
		views: [
			[470, 690, 340],
			[400, 290, 860],
		],
		draw: () =>
			`${sky('#2f2a6b', '#7a4a9a', '#f08a9a')}${stars(30, 300)}${hills(640, '#3f2f66', 90)}${repeat(60, (i) => dot((i * 211) % 1600, 600 + ((i * 47) % 90), 3 + (i % 3), ['#ffe08a', '#ffb0c0', '#9fe0ff'][i % 3]))}${ground(690, '#4a3f66', '#6b5a8a')}
			${streetLamp(1180, 800, 560)}${spotlight(1180, 250, 800, 260)}${bench(330, 820, 380)}
			${move('sway', 660, 800, `${limb('M560 740 L520 840', '#22304f', 34)}${limb('M620 740 L700 800', '#22304f', 34)}${box(480, 832, 66, 20, WHITE, 8)}${box(686, 790, 66, 20, WHITE, 8)}${actor('robot', '#e6b894', 'happy', 590, 760, 6.2, { turn: -10, wear: `${quiff('#8a5a34')}${jacket('#fffaf0', '#fffaf0')}${path('M30.5 50 h3 l1.5 8 -3 3 -3 -3z', INK)}` })}${limb('M700 630 Q780 560 800 440', '#fffaf0', 30)}`)}
			${move('sway', 940, 800, `${limb('M910 760 L880 840', '#f2cfb4', 26)}${limb('M980 760 L1060 800', '#f2cfb4', 26)}${box(840, 834, 62, 18, '#3a5fb0', 8)}${box(1044, 792, 62, 18, '#3a5fb0', 8)}${actor('fantasma', '#f2cfb4', 'ecstatic', 940, 740, 5.8, { turn: 10, behind: gown(AMBER, AMBER), wear: `${longHair('#a8482a')}${path('M12 49 H52 V61 H12Z', AMBER)}` })}${limb('M850 620 Q800 560 800 440', '#f2cfb4', 24)}${limb('M1040 630 Q1130 610 1160 530', '#f2cfb4', 24)}`, 2.2)}
			${note(480, 320)}${note(900, 240, 1.2)}${note(1010, 330, 0.8)}${actor('dino', GREEN, 'starstruck', 1440, 830, 4.4)}`,
	},
	85: {
		// A kiss the wrong way up. Everything falls out of his pockets
		views: [
			[640, 620, 330],
			[420, 200, 860],
		],
		draw: () =>
			`${stones('#4a3f52', 'rgba(0,0,0,.3)', 130, 64, 740)}${repeat(3, (i) => windowPane(90 + i * 560, 90, 150, 200, '#ffd98f', '#2b2436'))}${ground(740, '#232838', '#3f475f')}${oval(800, 850, 460, 34, '#3f4a6b')}
			${line('M800 0 V200', WHITE, 9)}${line('M760 0 Q800 60 800 120 M850 0 Q800 50 800 90', WHITE, 4, 'opacity=".7"')}
			${move('sway', 800, 0, `${limb('M780 190 L760 120 L800 90', '#2f5fae', 36)}${limb('M830 190 L850 120 L806 90', '#2f5fae', 36)}${actor('fantasma', '#f2cfb4', 'kiss', 805, 180, 7, { turn: 180, wear: `${path('M12 37 V30 Q12 10 32 10 T52 30 V37 Q32 42 12 37Z', '#d8323a')}${path('M16 24 Q28 26 30 36 Q18 38 16 24Z M48 24 Q36 26 34 36 Q46 38 48 24Z', WHITE, `stroke="${INK}" stroke-width="2"`)}${path('M12 49 H52 V61 H12Z', '#d8323a')}${path('M12 52 H19 V61 H12Z M52 52 H45 V61 H52Z', '#2f5fae')}` })}${limb('M680 260 Q600 330 640 400', '#d8323a', 30)}${limb('M930 260 Q1010 330 970 400', '#d8323a', 30)}`)}
			${actor('fantasma', '#ffe0cc', 'kiss', 800, 870, 6, { wear: `${longHair('#b8402a')}${jacket('#3a5a5f', '#c98a9c')}` })}
			${[
				[560, 560, 0],
				[1060, 600, 20],
				[520, 720, -30],
			]
				.map(([x, y, turn], i) =>
					move(
						'drop',
						x,
						y,
						at(
							x,
							y,
							[
								`${dot(0, 0, 20, AMBER)}${dot(0, 0, 12, '#d9952a')}`,
								`${box(-26, -40, 52, 80, INK, 8)}${box(-20, -32, 40, 60, '#8fd0ff', 3)}`,
								`${line('M0 0 H50 M34 0v14M48 0v14', '#c9d0d6', 8)}${dot(-10, 0, 16, '#c9d0d6')}`,
							][i],
							1,
							turn,
						),
						1.6 + i * 0.5,
						i * 0.6,
					),
				)
				.join('')}
			${actor('robot', ORANGE, 'bored', 1330, 870, 5, { wear: cap(BLUE) })}${umbrella(1440, 830, 0.9)}${rain()}`,
	},
	86: {
		// A hero in a hurry, a tiny changing room and three people waiting to call
		views: [
			[560, 480, 330],
			[380, 270, 860],
		],
		draw: () =>
			`${sky('#4f8fd0', '#dfeefa')}${skyline(740, '#8fa6c4', '#fff0c0', 17, 220, 520)}${ground(740, '#6b7280', '#c3c9d2')}
			${box(480, 190, 340, 640, '#a3262e', 10)}${box(460, 170, 380, 40, '#7a1a22', 8)}${box(500, 206, 300, 46, '#fff6e0', 4)}${words(650, 242, 42, 'TELÉFONO', INK)}${box(510, 270, 280, 500, '#bfe3f2')}
			${actor('heroe', '#f0c9a8', 'gulp', 640, 770, 6.8, { behind: cape('#d8323a'), wear: `${path('M12 24 Q12 6 32 6 T52 24 Q46 12 36 16 Q34 22 30 17 Q20 12 12 24Z', '#1c1f2b')}${path('M12 46 H52 V61 H12Z', '#2f5fd0')}${path('M12 46 H22 L26 61 H12Z M52 46 H42 L38 61 H52Z', '#4a5260')}${path('M44 48 l9 -3 2 9z', RED)}` })}
			<g fill="none" stroke="#a3262e" stroke-width="12"><path d="M510 270h280v500h-280zM650 270v500M510 436h280M510 602h280"/></g>${path('M520 290 L600 290 L530 420Z', WHITE, 'opacity=".4"')}
			${path('M790 700 Q900 660 960 720 Q920 740 930 790 Q860 760 790 790Z', '#d8323a')}${limb('M500 560 Q420 530 400 440', '#2f5fd0', 30)}${at(396, 400, `${path('M-50 -20 L0 -40 L50 -20 L40 70 H-40Z', '#4a5260')}${path('M-10 -36 L0 0 L10 -36Z', WHITE)}`, 1, -14)}${move('drift', 300, 560, at(300, 560, `<g fill="none" stroke="${INK}" stroke-width="9"><circle cx="-34" cy="0" r="26"/><circle cx="34" cy="0" r="26"/><path d="M-8 -4h16"/></g>`, 1, -20))}${at(330, 850, `${box(-60, -24, 56, 24, INK, 8)}${box(10, -24, 56, 24, INK, 8)}`)}
			${actor('pulpo', PINK, 'angry', 1040, 860, 5.2, { wear: bun('#c9c3d6') })}${actor('robot', TEAL, 'bored', 1250, 860, 5.2, { wear: bowler() })}${actor('dino', AMBER, 'hmm', 1450, 860, 4.8)}${at(1160, 690, clock(0, 0, 30, 5, 10))}`,
	},
	87: {
		// Two hours of traffic jam in the desert, but what a band
		views: [
			[700, 220, 330],
			[380, 190, 860],
		],
		draw: () =>
			`${sky('#c9562a', '#f2a04a', '#ffe0a0')}${path('M0 620 L140 420 L260 430 L330 600 L520 620 L600 500 L700 510 L780 620 H1100 L1200 380 L1380 390 L1500 620 H1600 V900 H0Z', '#a8482a')}${ground(640, '#d98a45', '#e8a862')}${dust(120, 800, 2.4, '#e8b878')}${dust(330, 840, 1.8, '#e8b878')}
			${box(400, 560, 860, 190, '#4a3a34', 10)}${box(400, 560, 860, 30, '#6b5a50', 8)}${path('M1260 750 V470 H1400 L1490 610 V750Z', '#5f4a40')}${path('M1284 600 V496 H1386 L1446 600Z', '#bfe3ef')}${repeat(6, (i) => path(`M${1480} ${630 + i * 20} l46 10 l-46 10z`, '#c9d0d6'))}${repeat(8, (i) => `${dot(460 + i * 104, 650, 40, i % 2 ? '#8c2f2a' : '#a88a5a')}${dot(460 + i * 104, 650, 27, '#e6d9b8')}`)}${[500, 660, 1120, 1370].map((x) => wheel(x, 780, 78, '#8a7a6b')).join('')}
			${repeat(2, (i) => `${box(440 + i * 560, 300, 200, 260, '#2b211d', 10)}${dot(540 + i * 560, 370, 50, '#6b5a50')}${dot(540 + i * 560, 370, 24, INK)}${dot(540 + i * 560, 480, 62, '#6b5a50')}${dot(540 + i * 560, 480, 30, INK)}`)}
			${line('M660 0 L770 380 M1000 0 L870 380', '#2b211d', 6)}
			${move('bob', 820, 400, `${actor('vampiro', '#e6e0d6', 'ecstatic', 820, 530, 5.6, { wear: `${path('M12 28 Q12 8 32 8 T52 28 L50 34 L46 24 H18 L14 34Z', '#b8323a')}${path('M12 48 H52 V61 H12Z', '#b8323a')}` })}${at(830, 490, `${path('M-130 30 Q-150 -40 -70 -30 L-20 -12 V12 L-60 60 Q-110 80 -130 30Z', '#d8323a')}${box(-30, -14, 230, 20, DARK_WOOD, 4)}${path('M190 -26 h60 v16 h-30 v10 h30 v16 h-60z', INK)}${line('M-90 10 H190', '#dfe6ee', 3)}`, 1, -18)}${at(1052, 400, flame(0, 0, 1.5), 1, 50)}`, 0.5)}
			${note(700, 180, 1.1)}${note(1010, 210)}${actor('ninja', '#d9a878', 'angry', 210, 870, 5, { wear: path('M14 40 H50 V52 H14Z', '#4a3a34') })}${actor('pulpo', TEAL, 'party', 1040, 880, 3.6)}`,
	},
	88: {
		// It can't go below eighty. Nor stop: somebody has pressed the button
		views: [
			[690, 330, 330],
			[400, 170, 860],
		],
		draw: () =>
			`${sky('#5fb0e0', '#e6f2e6')}${skyline(700, '#9fb4c4', '#fff6d0', 8, 80, 230)}${cloud(260, 150, 1.1)}${cloud(1340, 130, 1)}
			${box(0, 660, 520, 60, '#8a929c')}${box(0, 640, 520, 26, '#c3c9d2')}${path('M520 640 L550 668 L530 690 L556 720 H520Z', '#8a929c')}${box(1180, 660, 420, 60, '#8a929c')}${box(1180, 640, 420, 26, '#c3c9d2')}${path('M1180 640 L1150 672 L1172 690 L1146 720 H1180Z', '#8a929c')}${[100, 360, 1290, 1510].map((x) => box(x, 720, 60, 180, '#767e89')).join('')}${line('M500 660 l50 -6 M1196 656 l-54 10', '#b8743a', 7)}
			${move(
				'bob',
				860,
				430,
				`<g transform="rotate(-9 860 440)">${box(540, 290, 640, 260, '#f2f4f7', 24)}${box(540, 440, 640, 34, '#3a6fd0')}${repeat(5, (i) => box(570 + i * 104, 326, 88, 96, '#2b3a4f', 8))}${path('M1096 326 H1164 V430 H1096Z', '#9fd0e6')}${box(1060, 274, 110, 26, INK, 4)}
			${[
				['pulpo', PINK, 'shocked'],
				['dino', GREEN, 'ecstatic'],
				['alien', AMBER, 'frozen'],
				['zombi', TEAL, 'sleepy'],
				['fantasma', PURPLE, 'chatter'],
			]
				.map(([kind, color, mood], i) => actor(kind as 'dino', color, mood as 'shocked', 614 + i * 104, 422, 1.7))
				.join('')}${actor('vaquero', '#f0cfae', 'shocked', 1130, 428, 1.9, { wear: bob('#5a3823') })}
			${wheel(660, 556, 50)}${wheel(1070, 556, 50)}${oval(1182, 500, 12, 20, '#fff2b8')}${box(520, 500, 30, 30, RED, 4)}</g>`,
				1.1,
			)}
			${speed(330, 380, 150)}${speed(300, 500, 120)}${at(860, 130, `${box(-230, -50, 460, 92, '#1b2130', 14)}${words(0, 16, 42, 'PARADA SOLICITADA', '#ff6a4a')}`)}
			${at(1420, 640, `${line('M0 0 V-190', '#8d99a8', 11)}${box(-60, -290, 120, 110, BLUE, 12)}${words(0, -218, 46, 'BUS', WHITE)}`)}${actor('robot', ORANGE, 'hmm', 1300, 636, 3)}${bird(1520, 640, 0.9, WHITE)}`,
	},
	89: {
		// Best friends, no regrets, and the satnav recalculating
		views: [
			[820, 250, 330],
			[400, 130, 860],
		],
		draw: () =>
			`${sky('#4f9fd6', '#f6dcb0')}${sun(260, 170, 70)}${path('M0 480 H220 L250 560 H360 L400 660 L440 900 H0Z', '#b8582f')}${path('M0 480 H220 L232 514 H0Z', '#d97a45')}${path('M0 620 H370 L384 660 H0Z', '#a34a26')}${path('M1180 900 L1230 620 L1290 600 L1320 500 H1600 V900Z', '#b8582f')}${path('M1320 500 H1600 V540 H1308Z', '#d97a45')}${path('M1222 690 H1600 V730 H1214Z', '#a34a26')}${path('M440 900 L470 760 L620 740 L700 820 L880 800 L1000 740 L1150 780 L1180 900Z', '#8c3f24')}${path('M560 900 Q760 840 1060 900Z', '#3f8fb0')}
			${move('bob', 840, 400, `<g transform="rotate(-8 840 420)">${actor('pulpo', '#f2cfb4', 'ecstatic', 760, 380, 4.4, { wear: `${curls('#b8482a')}${darkGlasses()}${jacket('#4f7fb0', WHITE)}` })}${actor('fantasma', '#f2cfb4', 'laugh', 930, 380, 4.4, { wear: `${path('M9 40 Q8 4 32 4 T56 40 L48 48 Q50 18 32 18 T14 48Z', '#f2f4f7')}${repeat(5, (i) => dot(16 + i * 8, 12 - Math.sin(i * 0.8) * 4, 1.8, RED))}${darkGlasses()}${jacket(WHITE, '#e59ab0')}` })}${car(840, 480, 1.25, '#3fb8b0', '#2a8a86', true)}</g>${limb('M810 280 L845 200 L880 280', '#f2cfb4', 20)}${dot(845, 198, 17, '#f2cfb4')}`, 1.4)}
			${speed(420, 330, 130)}${speed(390, 440, 110)}${dust(250, 480, 1.5, '#e8c490')}
			${at(1180, 190, `${path('M-170 -60 H170 V50 H-40 L-120 110 L-90 50 H-170Z', '#1b2130')}${words(0, 10, 38, 'RECALCULANDO', '#7ff0c0')}`)}
			${actor('heroe', '#d9a878', 'sad', 90, 480, 4, { wear: cap('#3a4a6b') })}${actor('robot', '#d9a878', 'shocked', 1460, 500, 3.6, { wear: cap('#3a4a6b') })}${bird(1560, 500, 0.9, '#3a3038')}`,
	},
	90: {
		// The grating blows, the skirt flies, and below somebody is popping corn
		views: [
			[620, 700, 340],
			[400, 250, 860],
		],
		draw: () =>
			`${sky('#161a38', '#3f3a66')}${skyline(700, '#232a4f', '#ffe08a', 19, 200, 480)}${box(960, 260, 560, 440, '#3a2a3f')}${box(940, 230, 600, 90, '#c9303a', 8)}${repeat(15, (i) => dot(962 + i * 40, 244, 8, i % 2 ? '#ffe08a' : WHITE))}${words(1240, 298, 66, 'CINE', '#fff2c2')}${repeat(3, (i) => box(1000 + i * 170, 370, 130, 190, ['#8c6fb0', '#4f8a9a', '#b87a4a'][i], 4))}${ground(700, '#565c6e', '#8a90a3')}
			${box(480, 820, 620, 80, '#1a1d28', 4)}${glow(790, 840, 320, '#ffcf7a', 0.55)}${actor('dino', GREEN, 'laugh', 640, 912, 2)}${repeat(13, (i) => box(484 + i * 48, 820, 12, 80, '#8d94a6'))}${box(480, 814, 620, 14, '#aab0c0')}
			${repeat(12, (i) => move('rise', 560 + i * 42, 790, popcorn(540 + i * 44, 790 - ((i * 83) % 260), 20 + (i % 3) * 6, i * 50), 2.4 + (i % 4) * 0.4, i * 0.5))}
			${limb('M760 690 L750 800', '#ffe0cc', 30)}${limb('M820 690 L830 800', '#ffe0cc', 30)}${path('M726 796 h44 v20 h-56z M810 796 h44 l12 20 h-56z', WHITE)}
			${move('stretch', 790, 620, `${path('M700 600 H880 Q1010 560 1090 440 Q1120 560 1040 650 Q1000 740 900 690 Q850 740 790 700 Q720 740 670 690 Q580 740 540 650 Q470 560 500 440 Q580 560 700 600Z', WHITE)}${line('M720 620 Q620 620 540 540 M760 630 Q720 690 670 690 M860 620 Q960 620 1040 540 M820 630 Q860 690 900 690', '#d3dae6', 7)}`)}
			${actor('fantasma', '#ffe0cc', 'laugh', 790, 640, 6.4, { wear: `${curls('#f6dc8a')}${dot(44, 40, 1.4, INK)}${path('M12 52 L22 48 L32 58 L42 48 L52 52 V62 H12Z', WHITE)}` })}${limb('M670 560 Q610 620 690 680', '#ffe0cc', 24)}${limb('M910 560 Q970 620 890 680', '#ffe0cc', 24)}
			${actor('robot', '#e6b894', 'starstruck', 1300, 850, 6, { wear: `${quiff('#5a3823')}${suit('#6b7a8f', RED)}` })}${move('spin', 1180, 420, at(1180, 420, `${path('M-46 0 Q-44 -56 0 -56 T46 0Z', '#4a4f5f')}${oval(0, 0, 72, 12, '#4a4f5f')}`), 5)}`,
	},
	91: {
		// Breakfast before the shop window. Inside, the real jewel: a croissant
		views: [
			[980, 380, 330],
			[420, 220, 860],
		],
		draw: () =>
			`${sky('#a8b4b8', '#dfe2d6')}${box(0, 0, 1600, 740, '#b9b2a0')}${repeat(5, (i) => line(`M0 ${120 + i * 130}H1600`, '#a39c8a', 6))}${ground(740, '#8f9498', '#c9ccc8')}${box(760, 150, 680, 560, '#5f6a68', 6)}${box(790, 180, 620, 500, '#dff3f0')}${path('M760 150 H1440 L1480 90 H720Z', '#7fcdc4')}${repeat(6, (i) => path(`M${724 + i * 126} 90 h63 l-4 60 h-58z`, WHITE, 'opacity=".7"'))}
			${box(820, 590, 560, 90, '#3a4a66')}${at(1120, 560, `${path('M-120 40 H120 V-10 H-120Z', '#8c2f4a')}${path('M-120 -10 L-100 -120 H100 L120 -10Z', '#b8456a')}${glow(0, -40, 150, '#fff2b0', 0.8)}${path('M-84 4 Q-90 -60 -20 -76 Q40 -84 84 -20 Q94 10 70 14 Q40 -26 0 -24 Q-40 -20 -56 14 Q-76 22 -84 4Z', '#d98a35')}${line('M-50 -50 L-30 -14 M-10 -74 L-4 -26 M36 -64 L26 -24', '#a8621f', 8)}`)}${spark(1010, 420, 1)}${spark(1250, 440, 0.8)}${spark(1180, 380, 0.6)}${[900, 1330].map((x) => at(x, 590, `${path('M-30 0 V-60 Q0 -90 30 -60 V0Z', INK)}${repeat(5, (i) => dot(-20 + i * 10, -38 + Math.sin(i * 0.78) * 14, 5, WHITE))}`)).join('')}${path('M800 190 L960 190 L810 420Z', WHITE, 'opacity=".45"')}
			${actor('fantasma', '#f2d6c0', 'cool', 560, 850, 8.4, { wear: `${dot(32, 0, 11, '#3a2318')}${path('M11 30 Q11 8 32 8 T53 30 Q50 16 32 16 T11 30Z', '#3a2318')}${path('M22 6 L26 -3 L30 3 L32 -7 L34 3 L38 -3 L42 6Z', '#dff0fa', `stroke="#8fb0c8" stroke-width=".7"`)}${darkGlasses()}${path('M12 52 Q32 60 52 52 V62 H12Z', INK)}${necklace()}${repeat(6, (i) => dot(20 + i * 4.8, 55 + Math.sin((i / 5) * 3.14) * 3, 2, WHITE))}` })}
			${limb('M720 750 Q800 720 780 640', INK, 36)}${at(786, 600, `${path('M-34 -50 H34 L26 40 H-26Z', '#fffaf0')}${box(-38, -62, 76, 14, '#c9c3b4', 5)}${path('M-31 -20 H31 L28 12 H-28Z', '#7fcdc4')}`, 1, 8)}${smoke(790, 530, 0.5, WHITE)}${limb('M400 750 Q330 740 340 660', INK, 36)}${at(340, 630, `${path('M-46 -40 H46 L36 40 H-36Z', '#d9b98a')}${path('M-30 -40 q10 -34 34 -26 q24 8 22 26z', '#d98a35')}`, 1, -10)}
			${at(1260, 850, `${oval(0, -40, 62, 34, ORANGE)}${dot(-58, -74, 30, ORANGE)}${path('M-82 -92 L-84 -124 L-60 -100Z M-50 -102 L-34 -124 L-32 -92Z', ORANGE)}${dot(-68, -78, 4, INK)}${dot(-50, -78, 4, INK)}${line('M60 -40 Q110 -60 96 -110', ORANGE, 14)}${line('M-30 -10V0M30 -10V0', ORANGE, 14)}`)}`,
	},
	92: {
		// It all began with one chip. Now they want the ketchup too
		views: [
			[1030, 400, 340],
			[380, 290, 860],
		],
		draw: () =>
			`${sky('#7f94a3', '#cfd6d0')}${hills(560, '#7a8a78', 90)}${shade(['#8fa6b0', '#6b8a98'], (paint) => box(0, 560, 1600, 120, paint))}${ground(660, '#8a9a6b', '#a3b07f')}${box(90, 380, 250, 290, '#f2efe6')}${path('M70 384 L215 280 L360 384Z', '#a3584a')}${windowPane(150, 440, 130, 110, '#5f7480')}
			<g fill="none" stroke="#5f6872" stroke-width="13"><path d="M420 760 V430 H760 V760 M420 540H760 M420 650H760 M530 430V760 M650 430V760"/></g>${repeat(6, (i) => bird(450 + i * 62, 430, 0.8, i % 3 ? '#1c1f28' : '#2b303b', '#8a8f99'))}${repeat(3, (i) => bird(480 + i * 110, 540, 0.8, '#1c1f28', '#8a8f99'))}
			${[
				[250, 180, 1.1, 10],
				[620, 130, 1.3, -14],
				[900, 230, 1, 16],
				[1380, 140, 1.4, -8],
				[1080, 90, 0.9, 12],
				[420, 290, 0.9, -6],
			]
				.map(([x, y, s, turn], i) => move('bob', x, y, flying(x, y, s, i % 2 ? '#1c1f28' : WHITE, turn), 0.9 + i * 0.15))
				.join('')}
			${shadow(1110, 860, 170)}${actor('pulpo', '#f6dcc4', 'chatter', 1000, 850, 6.4, { wear: `${bun('#e6c46a')}${jacket('#7fae7a', '#a8cfa0')}` })}${limb('M1110 730 Q1180 700 1190 620', '#7fae7a', 32)}${at(1196, 560, `${repeat(7, (i) => `<g transform="rotate(${-24 + i * 8})">${box(-48 + i * 14, -110 + (i % 2) * 14, 13, 90, '#ffd24a', 2)}</g>`)}${path('M-60 -50 L0 80 L60 -50Z', WHITE)}${path('M-50 -28 L-38 -2 H38 L50 -28Z', RED)}`, 1, 10)}
			${move('bob', 1310, 480, flying(1320, 480, 1.7, WHITE, 8), 0.5)}${line('M1196 470 L1180 440', '#ffd24a', 12)}${bird(1400, 860, 1.3, '#1c1f28')}${bird(1520, 830, 1.1, WHITE)}${bird(820, 860, 1.1, WHITE)}${[
				[1330, 866],
				[1250, 870],
				[900, 872],
			]
				.map(([x, y]) => line(`M${x} ${y}l34 -8`, '#ffd24a', 10))
				.join('')}${actor('heroe', BLUE, 'shocked', 215, 850, 4.4)}`,
	},
	93: {
		// He plays ball with the whole world. Somebody brings a pin
		views: [
			[1210, 620, 330],
			[420, 150, 860],
		],
		draw: () =>
			`${sky('#b9b2a6', '#d9d3c4')}${repeat(4, (i) => `${box(60 + i * 480, 0, 110, 740, '#9a9286')}${box(40 + i * 480, 0, 150, 36, '#857d72')}`)}${windowPane(620, 60, 440, 480, '#dfe6e6', '#857d72')}${path('M540 30 Q640 300 560 620 H620 Q690 300 640 30Z M1140 30 Q1040 300 1120 620 H1060 Q990 300 1040 30Z', '#6b645a')}${ground(740, '#6b665e', '#8f897e')}${repeat(6, (i) => line(`M${800 + (i - 2.5) * 260} 740 L${800 + (i - 2.5) * 560} 900`, '#5a554e', 5))}
			${move('bob', 800, 240, `${dot(810, 230, 150, '#a9c4cc')}${path('M700 170 Q740 110 810 120 L830 170 L780 200 L790 250 L740 260 L690 220Z M840 220 L910 190 L940 250 L900 330 L850 310Z M740 300 L790 290 L800 350 L770 362Z', '#7a8a6b')}${path('M690 160 Q720 110 770 100', 'none', `stroke="${WHITE}" stroke-width="13" stroke-linecap="round" opacity=".7"`)}${path('M798 378 l12 20 12 -20z', '#a9c4cc')}`, 1.3)}
			${limb('M690 780 L640 840', '#5f5a50', 46)}${limb('M790 760 L900 700 L960 730', '#5f5a50', 46)}${path('M600 828 h80 v28 h-90z', INK)}${path('M950 700 l40 30 -20 40 -36 -24z', INK)}
			${move('sway', 740, 800, `${actor('pulpo', '#e3cdb8', 'starstruck', 740, 790, 7, { turn: 8, wear: `${path('M12 24 Q12 8 32 8 T52 24 L44 16 L20 18Z', INK)}${smallMoustache()}${path('M12 48 H52 V62 H12Z', '#8a8474')}${line('M14 50 L50 61', '#5f5a50', 3)}${repeat(3, (i) => dot(32, 51 + i * 4, 1.2, '#e6d9b8'))}` })}${limb('M610 660 Q580 540 660 440', '#8a8474', 36)}${limb('M880 680 Q960 560 930 430', '#8a8474', 36)}`)}
			${actor('dino', '#8f8a80', 'evil', 1340, 860, 5.6)}${limb('M1240 770 Q1180 740 1170 690', '#8f8a80', 26)}${line('M1164 690 L1090 560', '#dfe6ee', 7)}${dot(1168, 696, 15, RED)}${box(170, 640, 300, 24, '#4a453e', 6)}${box(200, 664, 240, 130, '#5a544b')}${at(320, 640, `${box(-60, -14, 120, 14, '#c9c3b4')}${box(-50, -30, 100, 16, '#a39c8a')}`)}`,
	},
	94: {
		// Four years together, and the ball still hasn't agreed with him once
		views: [
			[890, 600, 330],
			[400, 320, 860],
		],
		draw: () =>
			`${sky('#3fa8dc', '#dff6f2')}${sun(1380, 160, 80)}${cloud(420, 150, 1)}${sea(520, '#3fc0c9', '#1f86a8')}${path('M0 690 Q300 590 800 620 T1600 680 V900 H0Z', '#f2dca3')}${palm(1420, 740, 1.7)}${palm(200, 720, 1.5)}
			${at(1130, 560, `${path('M-130 0 H130 L110 30 H-110Z', WOOD)}${line('M-110 -4h220M-120 12h240', DARK_WOOD, 6)}${line('M0 0V-150', DARK_WOOD, 10)}${path('M8 -146 L90 -60 L8 -20Z', '#dfe6ee')}`)}
			${shadow(600, 860, 170)}${actor('fantasma', '#c98a5a', 'chatter', 600, 850, 7.4, { wear: `${path('M6 50 Q-2 4 32 2 T58 50 L50 46 Q52 18 32 17 T14 46Z', '#7a5a34')}${beard('#7a5a34')}${path('M12 52 L18 62 H46 L52 52 V62 H12Z', '#a8937a')}` })}${limb('M740 720 Q800 700 840 640', '#c98a5a', 32)}${limb('M460 720 Q400 740 390 810', '#c98a5a', 32)}
			${at(1020, 850, `${box(-90, -60, 180, 60, '#a8784a', 10)}${line('M-80 -40h160M-80 -20h160', '#7a5230', 5)}`)}${move('sway', 1020, 790, `${dot(1020, 700, 92, '#fbf8f0')}${line('M940 660 Q1020 690 1100 650 M932 720 Q1020 750 1108 720 M1020 608 Q990 650 1000 676', '#c9c3b4', 6)}${path('M960 690 Q950 630 980 640 L984 604 L1000 636 L1016 596 L1026 636 L1046 604 L1052 644 Q1086 640 1084 690 Q1080 764 1020 766 Q964 764 960 690Z', '#b8342a')}${dot(1000, 690, 13, '#fbf8f0')}${dot(1044, 690, 13, '#fbf8f0')}${line('M1002 738 Q1022 722 1044 738', '#fbf8f0', 9)}${line('M984 668l24 8M1060 668l-24 8', '#fbf8f0', 7)}${path('M960 620 l-10 -46 l26 24 l6 -44 l24 36 l16 -44 l14 42 l26 -32 l0 42 l26 -18 l-10 44z', '#9fbf6b')}`)}
			${at(820, 880, `${dot(0, -44, 44, '#d9793a')}${line('M-44 -44h88M0 -88v88M-32 -74q26 30 0 60M32 -74q-26 30 0 60', INK, 4)}`)}${at(1260, 870, `${dot(0, -28, 28, '#c9e04a')}${path('M-24 -40 q24 12 0 26 M24 -40 q-24 12 0 26', 'none', `stroke="${WHITE}" stroke-width="4"`)}${dot(-8, -32, 4, INK)}${dot(8, -32, 4, INK)}${line('M-7 -18q7 -6 14 0', INK, 3)}`)}`,
	},
	95: {
		// A bridge of petals, a borrowed guitar and a great-grandmother who mustn't forget
		views: [
			[690, 600, 330],
			[400, 290, 860],
		],
		draw: () =>
			`${sky('#1f1a4f', '#5f2f7a', '#c9508a')}${stars(50, 400)}${repeat(7, (i) => `${repeat(5, (r) => box(880 + i * 105 + (r % 2) * 12, 560 - r * 80 - (i % 3) * 50, 92, 74, [TEAL, PINK, AMBER, PURPLE, ORANGE][(i + r) % 5], 6, 'opacity=".75"'))}${repeat(5, (r) => box(905 + i * 105 + (r % 2) * 12, 584 - r * 80 - (i % 3) * 50, 20, 26, '#fff0b0', 3))}`)}
			${path('M-20 900 Q300 560 900 590 Q1300 600 1620 520 V640 Q1300 740 980 740 Q600 760 420 900Z', '#f2902f')}${repeat(90, (i) => dot(40 + i * 17.4, 800 - Math.sin(Math.min(1, i / 50) * 1.57) * 170 + ((i * 61) % 110) - (i > 50 ? (i - 50) * 1.4 : 0), 11, ['#ffb02e', '#ff8a1f', '#ffd24a'][i % 3]))}
			${repeat(10, (i) => move('rise', 200 + i * 130, 700, dot(200 + i * 130, 660 - ((i * 71) % 90), 8, AMBER), 3 + (i % 3), i * 0.7))}
			${actor('fantasma', '#f2efe2', 'happy', 1000, 750, 6.4, { wear: `${box(16, 24, 32, 30, '#f2efe2', 8)}${skull()}${strawHat()}${path('M12 52 H52 V62 H12Z', '#5f2f4a')}${scarf(RED)}` })}
			${actor('fantasma', '#c98a5a', 'eager', 700, 840, 7, { wear: `${path('M12 24 Q10 4 30 6 Q50 2 52 24 Q44 14 32 16 T12 24Z', '#1c1410')}${jacket('#c9303a', WHITE)}` })}${at(700, 800, `${path('M-150 30 Q-170 -50 -90 -46 Q-60 -44 -40 -20 Q-10 -40 20 -26 Q50 0 20 34 Q-10 50 -40 32 Q-60 66 -100 64 Q-140 60 -150 30Z', '#f2efe2')}${dot(-60, 6, 21, INK)}${box(20, -8, 200, 22, DARK_WOOD, 4)}${path('M216 -18 h46 v42 h-46z', '#f2efe2')}${line('M-110 6H230', '#c9a24a', 3)}${dot(-112, 8, 8, AMBER)}`, 1, -16)}${limb('M590 740 Q550 790 620 820', '#c9303a', 26)}
			${at(420, 850, `${oval(0, -60, 84, 34, '#5a5f73')}${path('M60 -80 L96 -140 L150 -130 L176 -100 L130 -90 L90 -50Z', '#5a5f73')}${path('M100 -136 L88 -184 L120 -146Z M128 -140 L134 -186 L148 -136Z', '#5a5f73')}${dot(132, -116, 9, WHITE)}${dot(134, -116, 4, INK)}${path('M150 -96 q16 34 -2 54 q-18 -20 -10 -50z', PINK)}${line('M-60 -40V0M-30 -36V0M40 -36V0M64 -40V0', '#5a5f73', 13)}${line('M-80 -66 Q-120 -90 -110 -120', '#5a5f73', 9)}`)}${note(860, 430)}${note(560, 440, 0.8)}`,
	},
	96: {
		// The bus is late, the rain isn't. And that neighbour takes up the whole shelter
		views: [
			[480, 620, 330],
			[380, 260, 860],
		],
		draw: () =>
			`${sky('#1f2f3f', '#3f5a5a')}${repeat(9, (i) => pine(60 + i * 190, 740, 2 + (i % 3) * 0.3, i % 2 ? '#1f3f38' : '#274a40'))}${ground(740, '#3a4a42', '#55695c')}${oval(760, 850, 520, 34, '#4f6a70', 'opacity=".7"')}
			${at(330, 840, `${line('M0 0 V-330', '#8d99a8', 13)}${dot(0, -360, 66, '#d9a03a')}${dot(0, -360, 50, WHITE)}${words(0, -342, 44, 'BUS', INK)}${box(-50, -270, 100, 110, '#fff6e0', 4)}${line('M-34 -244h68M-34 -222h68M-34 -200h44', '#8a949e', 5)}`)}
			${shadow(900, 860, 240)}${actor('fantasma', '#77818c', 'eager', 900, 850, 11, { wear: `${path('M18 12 Q12 -10 20 -14 Q28 -8 26 9Z M46 12 Q52 -10 44 -14 Q36 -8 38 9Z', '#77818c')}${path('M14 60 Q12 46 32 46 T50 60Z', '#e6dfc8')}${path('M20 52l4 -4 4 4M36 52l4 -4 4 4M28 57l4 -4 4 4', 'none', 'stroke="#77818c" stroke-width="2"')}${oval(32, 37.5, 3.6, 2, INK)}${line('M12 36l-10 -3M12 39h-11M52 36l10 -3M52 39h11', '#4f5862', 1.2)}${path('M14 10 Q32 -6 52 8 Q34 14 14 10Z', '#5fa348')}${line('M16 9 Q32 3 50 8', '#3f7a34', 1.2)}` })}
			${actor('fantasma', '#f2cfae', 'hmm', 560, 850, 4.8, { wear: `${bob('#5a3423')}${path('M12 48 H52 V60 H12Z', '#e8c03a')}` })}${limb('M640 790 Q668 760 664 720', '#e8c03a', 20)}${umbrella(660, 790, 0.95, '#c9485a', '#9c2f42')}${drop(860, 210, 1.3)}${drop(970, 190, 1)}
			${move('glow', 1400, 600, `${glow(1330, 620, 120, '#fff0a0', 0.9)}${glow(1470, 620, 120, '#fff0a0', 0.9)}`)}${path('M1260 740 V560 Q1270 480 1400 480 T1540 560 V740Z', '#d98a3a')}${path('M1280 510 L1290 440 L1330 486Z M1470 486 L1510 440 L1520 510Z', '#d98a3a')}${dot(1330, 620, 36, '#fff6c0')}${dot(1470, 620, 36, '#fff6c0')}${dot(1330, 620, 11, INK)}${dot(1470, 620, 11, INK)}${path('M1310 680 Q1400 740 1490 680 Q1400 700 1310 680Z', INK)}${box(1340, 500, 120, 44, INK, 6)}${words(1400, 536, 38, 'TARDE', '#ffb02e')}${wheel(1310, 744, 32)}${wheel(1490, 744, 32)}${rain('#b9d6e0')}`,
	},
	97: {
		// Everyone up on the desks: for the poetry, or for the mouse
		views: [
			[1070, 680, 330],
			[380, 230, 860],
		],
		draw: () =>
			`${room('#8a6a48', '#5a3f2a', 740)}${repeat(9, (i) => line(`M${i * 200} 420V714`, '#6b4f34', 14))}${box(0, 400, 1600, 20, '#6b4f34')}${box(420, 70, 640, 280, '#2f4a3f', 6)}${box(400, 50, 680, 20, '#a8824a')}${box(400, 350, 680, 20, '#a8824a')}${words(740, 180, 74, 'HOY: VERSOS', '#e6efe6')}${line('M500 240 h480 M500 290 h380', '#9fb8a8', 7)}${windowPane(1180, 80, 300, 280, '#cfe3ea', '#6b4f34')}
			${[
				[250, 800, 'robot', 'proud'],
				[520, 760, 'fantasma', 'eager'],
				[1030, 760, 'pulpo', 'proud'],
				[1330, 800, 'alien', 'eager'],
			]
				.map(
					([x, y, kind, mood], i) =>
						`${box((x as number) - 120, (y as number) - 150, 240, 22, WOOD, 6)}${box((x as number) - 104, (y as number) - 130, 208, 60, '#6b4528')}${box((x as number) - 100, (y as number) - 74, 18, 90, DARK_WOOD)}${box((x as number) + 82, (y as number) - 74, 18, 90, DARK_WOOD)}${actor(kind as 'robot', ['#f0cfae', '#e6b894', '#f2d6c0', '#d9a878'][i], mood as 'proud', x as number, (y as number) - 170, 4.6, { behind: legs('#5f6470'), wear: `${[quiff('#8a5a34'), bob('#2b1a12'), quiff('#c98a3a'), curls('#5a3423')][i]}${suit('#3a4460', RED)}` })}`,
				)
				.join('')}
			${box(660, 720, 250, 26, WOOD, 6)}${box(680, 746, 210, 130, '#6b4528')}${actor('fantasma', '#e6b894', 'shocked', 785, 708, 6.4, { behind: legs('#8a7a5f'), wear: `${path('M12 24 Q12 6 32 6 T52 24 Q46 14 32 15 T12 24Z', '#8a5f3a')}${suit('#8a6a4a', '#3f6b4a')}` })}${limb('M660 620 Q600 560 620 470', '#8a6a4a', 32)}${book(614, 450, 0.6)}${limb('M910 620 Q960 660 1000 700', '#8a6a4a', 32)}
			${move('bob', 1200, 850, at(1200, 870, `${oval(0, -34, 60, 32, '#b9b4bf')}${path('M-44 -50 Q-90 -40 -96 -18 Q-60 -8 -40 -20Z', '#b9b4bf')}${dot(-40, -70, 21, '#b9b4bf')}${dot(-40, -70, 12, PINK)}${dot(-66, -38, 5, INK)}${dot(-97, -20, 7, PINK)}${line('M56 -24 Q120 -20 130 -70', PINK, 7)}${path('M-20 -74 l10 -30 l34 8 l-8 28z', '#ffd24a')}`), 0.6)}${at(420, 870, book(0, 0, 0.5, '#3a5fb0'), 1, 6)}`,
	},
	98: {
		// He came for the Christmas party, and he is going to miss the canapés
		views: [
			[930, 260, 330],
			[380, 150, 860],
		],
		draw: () =>
			`${box(0, 0, 1600, 900, '#14171f')}${box(0, 90, 1600, 420, '#5f6b78')}${box(0, 90, 1600, 26, '#8a97a5')}${box(0, 480, 1600, 34, '#46505c')}${repeat(6, (i) => `${line(`M${130 + i * 280} 116 V480`, '#46505c', 10)}${repeat(5, (r) => dot(150 + i * 280, 150 + r * 76, 6, '#8a97a5'))}`)}${glow(1060, 330, 420, '#ffb84a', 0.75)}
			${limb('M420 440 L250 450 L90 410', '#4a5563', 58)}${path('M60 380 h40 v56 h-40z', '#e6b894')}${actor('zombi', '#e6b894', 'nervous', 440, 360, 7, { turn: 78, wear: `${path('M14 20 Q20 6 32 7 T50 20 Q40 14 32 15 T14 20Z', '#6b5238')}${path('M12 48 H20 L24 54 H40 L44 48 H52 V62 H12Z', '#e9e4d6')}${line('M17 38l5 4M45 36l-4 5', '#b8342a', 1.8)}${path('M15 49l7 5 -4 5 -6 -4z', '#a8937a', 'opacity=".6"')}` })}
			${limb('M700 440 Q820 490 960 440', '#e6b894', 34)}${box(960, 400, 40, 64, '#c9d0d6', 6)}${move('flicker', 980, 396, flame(980, 396, 0.7))}${limb('M560 455 L690 470', '#e6b894', 30)}
			${actor('dino', '#b9b4bf', 'angry', 1360, 476, 4.6, { wear: `${path('M14 24 L10 2 L28 12Z M50 24 L54 2 L36 12Z', '#b9b4bf')}${line('M12 40h-9M12 44l-8 3M52 40h9M52 44l8 3', WHITE, 1.2)}${bow(RED, 32, 53)}` })}
			${box(0, 514, 1600, 386, '#8a5a4a')}${box(600, 480, 420, 40, '#1a1d26')}${repeat(9, (i) => box(620 + i * 46, 480, 14, 40, '#8a97a5'))}${path('M600 520 H1020 L1160 900 H460Z', '#ffe6a8', 'opacity=".2"')}${line('M0 560 Q200 620 400 560 T800 560 T1200 560 T1600 560', '#3f8f4a', 16)}${repeat(13, (i) => dot(60 + i * 124, 582 + (i % 2) * 16, 13, [RED, AMBER, BLUE][i % 3]))}
			${at(1390, 880, `${path('M0 -290 L66 -190 H36 L96 -100 H50 L120 -20 H-120 L-50 -100 H-96 L-36 -190 H-66Z', '#2f7a4a')}${spark(0, -296, 1)}${repeat(7, (i) => dot(-60 + ((i * 47) % 130), -40 - ((i * 61) % 150), 11, [RED, AMBER, PINK][i % 3]))}`)}${actor('pulpo', PINK, 'party', 220, 880, 5, { wear: santaHat() })}${actor('robot', TEAL, 'laugh', 440, 880, 4.8, { wear: bowTie(RED) })}${actor('alien', AMBER, 'happy', 1130, 880, 4.8, { wear: santaHat() })}${box(600, 800, 400, 100, WHITE, 6)}${repeat(7, (i) => at(640 + i * 54, 800, `${oval(0, -8, 20, 10, '#d9a05a')}${dot(0, -20, 9, i % 2 ? RED : GREEN)}`))}`,
	},
	99: {
		// The hills are alive. So are the goats, and they know the chorus
		views: [
			[1010, 600, 330],
			[400, 290, 860],
		],
		draw: () =>
			`${sky('#4fa8e0', '#dff2fa')}${cloud(300, 130, 1.1)}${cloud(1250, 110, 1.3)}${mountains(640, '#7f94b0')}${hills(640, '#6fae5a', 80)}${path('M0 760 Q400 640 860 700 T1600 720 V900 H0Z', '#8fc860')}${repeat(18, (i) => flower(40 + i * 92, 850 + (i % 3) * 20, 0.6, [WHITE, AMBER, PINK, PURPLE][i % 4]))}
			${move('sway', 690, 830, `${limb('M640 800 L620 850', '#ffe0cc', 26)}${limb('M740 800 L770 846', '#ffe0cc', 26)}${box(580, 842, 62, 20, '#5a3823', 8)}${box(752, 838, 62, 20, '#5a3823', 8)}${path('M590 660 H790 Q830 720 960 790 Q830 840 690 826 Q540 840 420 780 Q550 720 590 660Z', '#7a8a94')}${path('M630 680 H750 L800 800 Q690 824 580 800Z', '#dfe6e0')}${actor('fantasma', '#ffe0cc', 'ecstatic', 690, 710, 6.4, { wear: `${path('M11 32 Q8 6 32 6 T53 32 L47 22 Q40 14 30 17 Q20 18 17 26Z', '#d9a84a')}${path('M12 49 H52 V61 H12Z', '#3a3f4f')}${path('M24 49 H40 L36 61 H28Z', '#dfe6e0')}` })}${limb('M570 640 Q460 600 380 500', '#3a3f4f', 30)}${dot(372, 490, 19, '#ffe0cc')}${limb('M810 640 Q920 600 1000 500', '#3a3f4f', 30)}${dot(1008, 490, 19, '#ffe0cc')}`, 1.6)}
			${[
				[1160, 830, 1.25, 1],
				[1400, 800, 1, 1],
				[200, 820, 1.1, -1],
			]
				.map(([x, y, s, side], i) =>
					move(
						'bob',
						x,
						y,
						`<g transform="translate(${x} ${y}) scale(${s * side} ${s})">${oval(0, -70, 84, 44, WHITE)}${line('M-50 -36V0M-20 -32V0M30 -32V0M58 -36V0', '#e6e0d2', 14)}${path('M-60 -90 L-90 -170 L-130 -160 L-150 -120 L-116 -104 L-80 -64Z', WHITE)}${path('M-96 -166 Q-90 -220 -50 -216 Q-76 -200 -80 -160Z M-116 -166 Q-116 -214 -80 -226 Q-100 -200 -102 -164Z', '#b9a27a')}${line('M-132 -170 q-10 -8 -18 0', INK, 5)}${dot(-118, -142, 6, INK)}${oval(-142, -116, 11, 15, '#8c2f3c')}${line('M-128 -104 q-6 26 -16 32', '#d9d0bd', 10)}</g>`,
						0.9 + i * 0.2,
					),
				)
				.join('')}
			${note(1030, 380)}${note(1270, 480, 0.8)}${note(330, 350)}${note(470, 270, 0.7)}`,
	},
	100: {
		// «¡Está vivo!»... and asks for five more minutes
		views: [
			[460, 470, 340],
			[380, 300, 860],
		],
		draw: () =>
			`${stones('#4f5560', 'rgba(0,0,0,.35)', 170, 90)}${path('M600 0 H1000 V230 Q800 130 600 230Z', '#161a38')}${move('flicker', 800, 0, path('M830 0 L750 90 H800 L760 200 L880 76 H828 L880 0Z', '#eaf4ff'))}${glow(800, 110, 320, '#bfe0ff', 0.5)}${ground(760, '#2b2e38', '#4a4f5c')}
			${repeat(2, (i) => `${box(90 + i * 1310, 260, 110, 500, '#6b7280', 10)}${repeat(5, (r) => oval(145 + i * 1310, 320 + r * 80, 84, 20, '#c98a3a'))}${dot(145 + i * 1310, 210, 54, '#c9d0d6')}${glow(145 + i * 1310, 210, 130, '#9fe0ff', 0.8)}`)}${move('shake', 300, 210, line('M200 210 L270 180 L320 240 L390 170 L440 210', '#dff6ff', 9))}${move('shake', 1280, 210, line('M1400 210 L1330 180 L1280 240 L1210 170 L1160 210', '#dff6ff', 9))}
			${line('M640 0V560 M1060 0V560', '#8d99a8', 11)}${box(430, 690, 720, 44, '#6b7280', 8)}${box(500, 734, 40, 130, '#4a4f5c')}${box(1040, 734, 40, 130, '#4a4f5c')}${box(440, 640, 180, 60, '#e6edf7', 22)}
			${actor('zombi', '#9fbf8a', 'sleepy', 740, 610, 6.6, { turn: -90, wear: `${path('M11 24 V8 H53 V24 L47 18 L42 23 L36 17 L30 23 L24 17 L18 23Z', '#1c1f28')}${box(4, 36, 9, 7, '#8d99a8', 2)}${box(51, 36, 9, 7, '#8d99a8', 2)}${line('M36 22h12M39 19v6M44 19v6', INK, 1.5)}` })}${path('M690 500 Q900 470 1120 560 V700 H690Z', '#8c9ab0')}${path('M690 500 Q900 470 1120 560 V590 Q900 504 690 536Z', '#b9c4d6')}${limb('M760 520 Q740 420 660 400', '#3a3f4a', 34)}${limb('M660 400 L640 390', '#9fbf8a', 34)}${words(540, 420, 60, 'Z', WHITE)}${words(480, 360, 80, 'Z', WHITE)}
			${actor('mago', '#f0d6c0', 'ecstatic', 1290, 870, 6.4, { wear: `${path('M10 28 L0 10 L14 14 L12 -4 L26 6 L34 -8 L40 6 L54 -4 L50 14 L64 10 L54 28 Q44 14 32 15 T10 28Z', '#b9b4bf')}${roundGlasses()}${jacket(WHITE, '#c9d6e0')}` })}${limb('M1170 750 Q1110 660 1130 560', WHITE, 32)}${limb('M1410 750 Q1470 660 1450 560', WHITE, 32)}${dot(1130, 548, 20, '#f0d6c0')}${dot(1450, 548, 20, '#f0d6c0')}
			${actor('ninja', '#c9b08a', 'nervous', 280, 870, 5, { turn: -8, wear: path('M6 62 Q4 24 32 4 T58 62 H48 V30 Q40 20 32 20 T16 30 V62Z', '#5a4a3f') })}${at(400, 850, `${box(-50, -40, 100, 22, '#8d99a8', 4)}${clock(0, -76, 38, 7, 5)}`)}`,
	},
}
