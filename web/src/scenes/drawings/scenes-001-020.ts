// Scenes 1 to 20. Which film each one plays is in `catalog.ts`.
import {
	AMBER,
	actor,
	at,
	BLUE,
	bareTree,
	beard,
	bike,
	biplane,
	blade,
	bob,
	bow,
	bowTie,
	box,
	bun,
	candle,
	cap,
	cape,
	clock,
	cloth,
	cloud,
	curls,
	DARK_WOOD,
	dot,
	dress,
	drop,
	fade,
	fedora,
	flower,
	GREEN,
	glow,
	gown,
	ground,
	heart,
	hills,
	horns,
	INK,
	jacket,
	legs,
	limb,
	line,
	mane,
	moon,
	move,
	note,
	ORANGE,
	oval,
	PINK,
	PURPLE,
	palm,
	path,
	pine,
	plaits,
	plane,
	popcorn,
	popcornBox,
	quiff,
	RED,
	rain,
	remote,
	repeat,
	room,
	type Scene,
	sea,
	shade,
	shadow,
	sky,
	skyline,
	smoke,
	sofa,
	spark,
	speed,
	splash,
	stars,
	stones,
	streetLamp,
	sun,
	TEAL,
	tiles,
	tree,
	umbrella,
	WHITE,
	WOOD,
	waves,
	windowPane,
	words,
} from '../kit'

const savannaTree = (x: number, y: number, s: number) =>
	at(
		x,
		y,
		`<g fill="#8a2f1c">${path('M-6 0 Q-2 -50 -34 -92 L-26 -96 Q0 -60 4 -52 Q8 -70 34 -98 L41 -93 Q14 -50 10 0Z', '#8a2f1c')}<ellipse cx="-34" cy="-100" rx="62" ry="15"/><ellipse cx="38" cy="-106" rx="66" ry="17"/><ellipse cx="0" cy="-120" rx="52" ry="14"/></g>`,
		s,
	)

/** A tentacle with its suckers */
const tentacle = (d: string, width = 30) => limb(d, PINK, width) + line(d, '#ffd0ea', width * 0.3, 'stroke-dasharray="1 25" transform="translate(0 7)"')

export const scenes: Record<number, Scene> = {
	1: {
		views: [
			[720, 650, 400],
			[560, 190, 900],
		],
		draw: () =>
			`${sky('#d83a22', '#f9822e', '#ffd061')}${dot(1010, 560, 330, '#ffe27a')}${dot(1010, 560, 285, '#fff0ac')}${cloud(230, 170, 0.7, '#f7a46a')}${cloud(1400, 240, 0.8, '#ffc27d')}
			${hills(690, '#c2512a')}${savannaTree(1330, 690, 1.15)}${savannaTree(1520, 680, 0.75)}${savannaTree(700, 690, 0.6)}${hills(770, '#8f3520', 40)}
			${shade(['#a8502a', '#4a1a14'], (paint) => path('M0 420 Q150 430 260 470 L560 440 L860 402 L985 396 Q1000 412 960 430 L800 500 L690 590 L610 730 L580 900 H0Z', paint))}
			${path('M0 420 Q150 430 260 470 L560 440 L860 402 L985 396 L975 412 L860 424 L560 470 L260 505 L0 460Z', '#dd8143')}${line('M330 540 L300 900 M520 510 L470 720 M700 470 L640 560', '#35110e', 9, 'opacity=".45"')}
			${move('glow', 850, 100, glow(850, 100, 190, '#ffe89a', 1))}${limb('M790 300 Q742 230 800 142', TEAL, 26)}${limb('M910 300 Q958 230 900 142', TEAL, 26)}${actor('mago', TEAL, 'proud', 850, 404, 3.7)}${remote(850, 92, 1, -7)}
			${actor('robot', PINK, 'starstruck', 820, 905, 3.1)}${actor('dino', GREEN, 'starstruck', 1010, 912, 3.7)}${actor('heroe', BLUE, 'starstruck', 1210, 905, 3.3)}${actor('tiburon', PURPLE, 'crying', 1410, 915, 3.7)}`,
	},
	2: {
		views: [
			[160, 440, 400],
			[440, 80, 720],
		],
		draw: () =>
			`${sky('#5b3f8f', '#e4647c', '#ffb25e', '#ffe09a')}${dot(1240, 560, 120, '#fff2bd')}${cloud(1200, 210, 1.1, '#f3a79b')}${cloud(280, 150, 0.9, '#c98aa6')}${sea(600, '#8a6a80', '#122a4d')}
			${shade(['#f2fbff', '#8cc4e0'], (paint) => path('M95 690 L140 500 L200 455 L240 370 L300 420 L345 400 L400 540 L440 690Z', paint))}${path('M240 370 L262 520 L225 690 H95 L140 500 L200 455Z', WHITE, 'opacity=".55"')}${oval(270, 692, 220, 20, '#cfeeff', 'opacity=".6"')}
			${at(195, 490, `<g fill="${WHITE}" stroke="${INK}"><ellipse cx="24" cy="24" rx="5.5" ry="6.5"/><ellipse cx="42" cy="24" rx="5.5" ry="6.5"/></g>${dot(21, 20, 2.7, INK)}${dot(39, 20, 2.7, INK)}<circle cx="31" cy="42" r="3.2" fill="none" stroke="${INK}" stroke-width="2.4"/>${note(51, 40, 0.18, INK)}`, 2.4)}
			${box(610, 410, 380, 110, '#f4ead9')}${box(640, 372, 320, 40, '#fffaf0')}${repeat(9, (i) => box(650 + i * 34, 384, 20, 16, '#5b3f5f', 3))}
			${path('M330 470 Q560 500 800 585 Q1040 500 1270 470 Q1180 690 1050 860 H550 Q420 690 330 470Z', '#1d2233')}${path('M800 585 Q1040 500 1270 470 Q1180 690 1050 860 H800Z', '#10131f')}${path('M330 470 Q560 500 800 585 Q1040 500 1270 470 L1262 494 Q1040 526 800 612 Q560 526 338 494Z', '#fffaf0')}${path('M495 790 Q800 850 1105 790 L1050 870 H550Z', '#a8322f')}
			${move('sway', 800, 440, ['M735 330 Q600 330 560 240 Q535 180 480 205', 'M865 330 Q1000 330 1040 240 Q1065 180 1120 205', 'M730 365 Q560 400 470 330 Q420 290 390 335', 'M870 365 Q1040 400 1130 330 Q1180 290 1210 335', 'M745 300 Q650 250 655 150 Q655 95 605 90', 'M855 300 Q950 250 945 150 Q945 95 995 90'].map((d) => tentacle(d)).join('') + actor('pulpo', PINK, 'kiss', 800, 440, 5.3))}
			${limb('M745 470 Q620 455 510 425', GREEN)}${limb('M855 470 Q980 455 1090 425', GREEN)}${actor('alien', GREEN, 'ecstatic', 800, 590, 4)}
			${line('M345 398 Q570 440 800 522 Q1030 440 1255 398 M345 398V472M455 420V490M570 448V512M690 484V548M800 522V590M910 484V548M1030 448V512M1145 420V490M1255 398V472', '#fffaf0', 9)}${line('M340 434 Q565 470 800 553 Q1035 470 1260 434', '#fffaf0', 5)}
			${waves(825, '#173760')}${line('M455 838 Q560 785 650 845 Q725 882 800 832 Q875 882 950 845 Q1040 785 1145 838', WHITE, 16)}`,
	},
	3: {
		views: [
			[190, 260, 400],
			[800, 240, 800],
		],
		draw: () =>
			`${stones('#6e4a2f', '#1d110d', 250, 170)}${path('M1600 120 Q1360 150 1360 480 V800 H1600Z', '#fff0b8')}${glow(1560, 470, 430, '#ffd777', 1)}
			${dot(1030, 250, 66, '#8d6540', 'stroke="#3a2418" stroke-width="9"')}${line('M1000 236h14M1046 236h14M1004 274q26 -22 52 0M1030 242v18', '#3a2418', 9)}
			${path('M0 0 H1600 V90 Q1480 130 1400 92 L1330 150 L1275 92 Q1100 130 1010 84 L950 160 L890 92 Q700 60 640 90 L0 60Z', '#1b0f0c')}${line('M1130 92 L1210 200 M1130 92 L1290 150 M1130 92 L1150 220 M1160 132 Q1180 142 1190 118 M1176 158 Q1204 166 1214 126', '#d9c9b0', 3, 'opacity=".55"')}
			${path('M0 690 Q700 730 1600 800 V900 H0Z', '#3a2316')}${path('M0 690 Q700 730 1600 800 V822 Q700 752 0 714Z', '#b98047')}${shadow(400, 722, 290)}
			${move('spin', 390, 415, dot(390, 415, 296, '#e6ae4a') + repeat(70, (i) => popcorn(390 + Math.cos(i * 2.39996) * 256 * Math.sqrt((69 - i) / 70), 415 + Math.sin(i * 2.39996) * 256 * Math.sqrt((69 - i) / 70), 54, i * 47)), 9)}
			${speed(760, 300, 130, '#ffe6b0')}${speed(750, 560, 110, '#ffe6b0')}${popcorn(780, 690, 26)}${popcorn(850, 735, 20, 40)}${popcorn(735, 215, 24, 90)}
			${shadow(1090, 776, 150)}${limb('M1055 655 Q1000 690 965 740 L930 715', '#e07226', 30)}${limb('M1125 655 Q1185 680 1170 765 L1215 770', ORANGE, 30)}${path('M918 690 l-12 46 46 12z M1160 750 h58 q22 8 20 30 h-78z', '#5a3418')}${limb('M1010 560 Q930 560 935 480', '#e07226', 28)}
			${actor('vaquero', ORANGE, 'chatter', 1090, 690, 5, { turn: 11 })}<g fill="none" stroke="#6b3a17" stroke-width="9"><circle cx="1018" cy="640" r="30"/><circle cx="1024" cy="646" r="20"/></g>
			${at(1262, 372, `${path('M0 -84 Q40 -60 36 10 Q32 60 0 66 Q-32 60 -36 10 Q-40 -60 0 -84Z', '#ffc93c', 'stroke="#a86a10" stroke-width="5"')}${repeat(21, (i) => dot(((i % 3) - 1) * 20, -48 + Math.floor(i / 3) * 16, 6.5, '#fff0a8'))}${path('M-38 10 Q-46 70 0 86 Q46 70 38 10 Q22 40 0 84 Q-22 40 -38 10Z', '#c9891c')}`, 1.05, 18)}
			${limb('M1212 585 Q1268 550 1262 440', ORANGE, 28)}`,
	},
	4: {
		views: [
			[850, 490, 420],
			[520, 370, 760],
		],
		draw: () => {
			const wall = '#aebfd4'
			return `${box(0, 0, 1600, 900, '#dfe8f2')}${path('M0 0H1600L1240 170H360Z', '#b9c8da')}${path('M0 0L360 170V640L0 900Z M1600 0L1240 170V640L1600 900Z', wall)}${shade(['#f8fbff', '#c9d6e6'], (paint) => box(360, 170, 880, 470, paint))}${path('M0 900L360 640H1240L1600 900Z', '#f4f8fc')}
			${line(`${repeat(9, (i) => `M${360 + i * 110} 640L${i * 200} 900`)}M285 695H1315M175 775H1425M360 640H1240M580 170V640M800 170V640M1020 170V640M360 330H1240M360 485H1240M240 113V727M120 57V813M1360 113V727M1480 57V813M0 300L360 330M0 600L360 485M1600 300L1240 330M1600 600L1240 485`, '#8fa4bd', 4, 'opacity=".75"')}
			${path('M650 40H950L915 110H685Z', '#1b2536')}${path('M665 48H935L912 98H688Z', '#0b111c')}${box(1040, 215, 150, 88, '#1b2536', 10)}${[14, 22, 12, 18].map((h, i) => box(1060 + i * 29, 283 - h, 20, h, '#3ecf8e', 3)).join('')}${box(1060, 229, 107, 5, RED, 2)}
			${oval(860, 846, 470, 30, '#8fa4bd', 'opacity=".55"')}${sofa(870, 840, 1, '#a63c49', '#8c2f3c')}${actor('zombi', GREEN, 'sleepy', 1030, 785, 4.3, { turn: 5 })}${path('M850 790 Q845 690 925 680 H1130 Q1200 690 1195 790Z', '#3c6fb0')}${line('M870 745h310M940 682l-16 106M1040 682v106M1125 682l14 106', '#8fc0f0', 7, 'opacity=".7"')}
			${popcornBox(722, 790, 1.05)}
			${move('swing', 770, 75, `${line('M740 75L582 290M800 75L582 290', '#1b2536', 6)}${limb('M560 375 L430 350 L330 372', '#3d8fe6', 30)}${limb('M560 425 L440 428 L340 452', BLUE, 30)}${actor('ninja', BLUE, 'gulp', 540, 400, 6.2, { turn: 90 })}${line('M582 287v226', '#1b2536', 20)}${dot(582, 288, 15, AMBER)}${limb('M668 510 Q668 570 716 600', BLUE, 27)}${line('M716 600l-16 20M716 600l2 27M716 600l19 17', BLUE, 12)}`)}
			${move('drop', 905, 520, drop(905, 540, 1, '#38aef0'))}`
		},
	},
	5: {
		views: [
			[700, 540, 330],
			[530, 330, 800],
		],
		draw: () =>
			`${sky('#241a3d', '#57304a')}${windowPane(110, 90, 330, 430, '#b9d2ff', '#1a1230')}${dot(350, 190, 52, WHITE)}${path('M110 520L440 520L700 900H120Z', '#a7c8ff', 'opacity=".13"')}${glow(1330, 430, 380, '#ffc16b')}
			${at(1210, 300, `${path('M0 480V130Q0 0 130 0T260 130V480Z', '#8a2f2a')}${path('M26 460V136Q26 28 130 28T234 136V460Z', '#ffb84d')}${path('M52 190V140Q52 54 130 54T208 140V190Z', '#2a1630')}${dot(130, 140, 44, INK)}${dot(130, 140, 15, PINK)}${box(52, 212, 156, 20, '#8a2f2a', 8)}${box(52, 246, 156, 20, '#8a2f2a', 8)}${line('M70 300v130M110 300v130M150 300v130M190 300v130', '#8a2f2a', 13)}`)}
			${move('bob', 1130, 230, note(1126, 250) + note(1480, 200))}${box(0, 780, 1600, 120, '#1e1326')}${box(480, 120, 610, 16, '#7a4a3a', 6)}${path('M520 120q-20 -50 10 -70h34q30 20 10 70zM960 120q-34 -34 -12 -60q-6 -14 4 -18h40q10 4 4 18q22 26 -12 60z', '#b87045')}
			${glow(760, 400, 400, '#dff3ff', 0.6)}${fade(0.8, actor('fantasma', '#a9dcff', 'kiss', 705, 640, 8.2, { turn: -7 }))}${box(720, 760, 250, 110, '#3a2433')}${limb('M960 430 Q1240 480 1150 660 Q1110 740 980 742', '#9dc3df', 38)}${actor('vampiro', ORANGE, 'nervous', 880, 760, 7)}
			${oval(860, 880, 330, 36, '#120a18')}${path('M640 800H1080L1040 900H680Z', '#6d4a35')}${oval(860, 792, 290, 46, '#4d3325')}${oval(860, 780, 290, 46, '#9a7154')}${oval(860, 778, 215, 31, '#b58a69')}
			${at(860, 790, at(-860, -790, `${shade(['#d08a5d', '#99552f'], (paint) => path('M742 780 Q720 690 768 652 Q800 622 776 578 Q862 596 962 560 Q930 622 962 655 Q1006 700 978 780 Q860 812 742 780Z', paint))}${path('M776 578 Q862 548 962 560 Q880 602 776 578Z', '#6f3a20')}${line('M752 700 Q860 730 984 700M760 745 Q860 772 982 745', '#7d4324', 6, 'opacity=".6"')}${oval(843, 652, 13, 15, WHITE)}${oval(883, 652, 13, 15, WHITE)}${dot(843, 652, 5, INK)}${dot(883, 652, 5, INK)}${oval(863, 687, 11, 13, INK)}`), 0.68)}
			${limb('M745 650 Q668 690 690 738 Q720 768 786 742', '#e07226', 36)}${limb('M1015 650 Q1092 690 1066 738 Q1034 768 944 742', '#e07226', 36)}${fade(0.82, limb('M545 540 Q500 690 620 716 Q710 730 782 700', '#c9ebff', 38) + limb('M1120 700 Q1060 735 944 706', '#c9ebff', 38))}
			${dot(1010, 540, 13, '#b8713f')}${dot(755, 565, 10, '#b8713f')}${dot(1180, 720, 11, '#b8713f')}${dot(560, 800, 12, '#b8713f')}`,
	},
	6: {
		// The bike crosses the moon, but it is the visitor who pedals and the boy who rides in the basket
		views: [
			[880, 250, 330],
			[560, 90, 800],
		],
		draw: () =>
			`${sky('#0a1130', '#1d2c5e')}${stars(90, 700)}${moon(840, 380, 330)}${move('bob', 840, 420, at(820, 560, `${bike(0, 0, 1.25, '#141b33')}`, 1, -10) + actor('alien', '#b98a5c', 'party', 760, 350, 3.6, { turn: -10, behind: cape('#e9edf5') }) + limb('M810 300 Q870 320 920 290', '#b98a5c', 20) + limb('M740 345 Q800 400 790 450', '#9a7048', 24) + actor('heroe', ORANGE, 'shocked', 1000, 330, 2.5, { turn: -6 }) + at(1000, 372, `${path('M-72 -76 H72 L56 0 H-56Z', '#c99352')}${line('M-66 -50 H66 M-60 -24 H60', DARK_WOOD, 6)}`, 1, -8))}
			${path('M0 900 V720 Q200 690 330 760 T760 800 T1200 770 T1600 720 V900Z', '#070b1c')}${repeat(12, (i) => pine(60 + i * 138, 800 + (i % 3) * 30, 0.7 + (i % 4) * 0.12, '#070b1c', '#070b1c'))}`,
	},
	7: {
		// Everybody flees from the fin; the one underneath only wants a swim with his rubber ring
		views: [
			[1010, 560, 420],
			[700, 400, 860],
		],
		draw: () =>
			`${sky('#59b7e8', '#d9f3ff')}${sun(1380, 130, 60)}${cloud(300, 130)}${cloud(1000, 100, 0.8)}${path('M0 420 Q300 380 620 430 L720 470 Q500 620 0 660Z', '#f2d7a0')}${umbrella(180, 520, 0.9, RED, WHITE)}${umbrella(420, 500, 0.75, BLUE, WHITE)}${box(520, 260, 14, 190, WOOD)}${box(480, 180, 94, 90, WHITE, 6)}${path('M470 180 L527 130 L584 180Z', RED)}
			${sea(470, '#3ba0c9', '#0f4a77')}
			${actor('zombi', GREEN, 'chatter', 210, 720, 3.4, { turn: -12 })}${limb('M150 640 L90 560 M270 620 L330 550', GREEN, 18)}${actor('fantasma', PURPLE, 'shocked', 480, 690, 3, { turn: 10 })}${actor('vampiro', ORANGE, 'shocked', 660, 790, 3.6, { turn: -8 })}${limb('M600 690 L540 610 M730 690 L790 610', ORANGE, 18)}
			${fade(0.95, actor('tiburon', '#7f97ad', 'happy', 1200, 830, 5.4))}${`<ellipse cx="1200" cy="835" rx="170" ry="48" fill="none" stroke="${AMBER}" stroke-width="52"/><ellipse cx="1200" cy="835" rx="170" ry="48" fill="none" stroke="${RED}" stroke-width="52" stroke-dasharray="60 90"/>`}${at(1370, 795, `${dot(0, -20, 42, AMBER)}${path('M30 -26 L70 -14 L30 -2Z', ORANGE)}${dot(10, -32, 7, INK)}`)}
			${path('M0 840 q50 -26 100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 V900 H0Z', '#0f4a77', 'opacity=".55"')}`,
	},
	8: {
		// Caught sitting down, in the rain, by someone very hungry
		views: [
			[470, 560, 360],
			[380, 330, 780],
		],
		draw: () =>
			`${sky('#0d1a22', '#244038')}${repeat(7, (i) => palm(90 + i * 250, 720 + (i % 2) * 40, 1.25 + (i % 3) * 0.2))}${ground(720, '#3a4a2e', '#4d6040')}
			${shadow(1080, 830, 320)}${actor('dino', '#7fae3f', 'evil', 1120, 860, 13.5, { turn: -7 })}${path('M905 420 l16 44 18 -44z M1000 440 l18 46 20 -46z M1100 430 l18 46 18 -46z', WHITE)}${limb('M890 640 Q810 620 800 560', '#6a9633', 34)}${line('M800 560l-22 -24M800 560l6 -32', '#6a9633', 14)}
			${repeat(4, (i) => at(330 + i * 190, 850, box(-60, -20, 200, 24, i % 2 ? '#8a6a44' : '#a07c50', 4), 1, -14 + i * 9))}${at(240, 700, box(-16, -240, 36, 260, '#a07c50', 4), 1, -28)}
			${shadow(620, 850, 130)}${box(566, 700, 110, 46, WHITE, 16)}${path('M560 740 H690 Q684 820 650 850 H600 Q566 820 560 740Z', WHITE)}${box(540, 560, 60, 160, '#e6edf3', 14)}
			${actor('vaquero', ORANGE, 'frozen', 640, 740, 4.4)}${limb('M590 720 L560 840 M690 720 L720 840', '#3b5f9a', 32)}${box(780, 770, 16, 70, '#9aa7b5')}${dot(788, 740, 34, WHITE)}${dot(788, 740, 12, '#c9a27a')}${path('M810 740 q22 40 4 78 l-16 -8 q12 -36 -6 -64z', WHITE)}
			${rain()}`,
	},
	9: {
		// «Yo soy tu padre», with the family album as proof
		views: [
			[600, 370, 300],
			[330, 250, 760],
		],
		draw: () =>
			`${sky('#101b33', '#33265a', '#5f2f4f')}${repeat(6, (i) => box(60 + i * 290, 0, 70, 900, '#18233f'))}${repeat(18, (i) => box(74 + (i % 6) * 290, 60 + Math.floor(i / 6) * 260, 42, 120, '#7fb6ff', 4, 'opacity=".35"'))}${glow(800, 820, 500, '#ff8f5a', 0.4)}
			${box(0, 700, 1600, 42, '#0b1122')}${box(0, 742, 1600, 158, '#131c35')}${line('M0 640H1600', '#3a4a72', 10)}${repeat(9, (i) => box(90 + i * 180, 640, 12, 62, '#3a4a72'))}
			${limb('M420 560 L350 480', WHITE, 26)}${blade(350, 470, 330, '#59b8ff', -28)}${actor('heroe', '#e9c78f', 'betrayed', 470, 700, 5, { wear: quiffed('#d9a23e') })}
			${actor('vampiro', '#232836', 'proud', 1060, 700, 7.4, { behind: cape('#0b0d14'), wear: `${path('M6 40 Q4 2 32 0 Q60 2 58 40 L64 56 H48 V44 H16 V56 H0Z', '#0b0d14')}${darkGlasses2()}${path('M24 42 H40 L46 54 H18Z', '#3a4254')}${line('M26 46v7M30 46v7M34 46v7M38 46v7', '#0b0d14', 1.6)}` })}
			${limb('M1200 560 Q1290 520 1330 440', '#0b0d14', 40)}${blade(1330, 430, 330, '#ff4d4d', 20)}${limb('M930 560 Q850 560 800 520', '#0b0d14', 40)}
			${at(740, 470, `${box(-100, -76, 200, 140, '#8c2f3c', 8)}${box(-90, -66, 84, 120, '#fff6e0')}${box(6, -66, 84, 120, '#fff6e0')}${actor('heroe', '#e9c78f', 'happy', -48, 20, 1.1)}${actor('vampiro', '#3a4254', 'happy', 48, 30, 1.5)}${actor('heroe', '#e9c78f', 'laugh', 62, 34, 0.7)}${heart(48, -48, 0.26)}`, 1.15, -8)}`,
	},
	10: {
		// Somebody draws the shower curtain... to lend a hand with the scrubbing
		views: [
			[330, 560, 360],
			[820, 130, 720],
		],
		draw: () =>
			`${tiles(0, 0, 1600, 900, 90, '#dfe5ea')}${box(0, 800, 1600, 100, '#9aa4ad')}${line('M60 120H1540', '#7c8791', 14)}${at(330, 130, `${line('M0 -40 V20', '#7c8791', 16)}${path('M-60 30 Q0 -20 60 30Z', '#aab4bd')}`)}${repeat(7, (i) => line(`M${286 + i * 15} 176 L${240 + i * 32} 640`, '#a9c6dc', 4, 'stroke-dasharray="26 18"'))}
			${actor('robot', '#e9eef2', 'laugh', 400, 760, 6.6, { wear: curls('#8b949c') })}${limb('M280 560 Q200 520 240 440', '#c9d0d6', 30)}${repeat(9, (i) => dot(330 + (i % 5) * 46, 470 + Math.floor(i / 5) * 40 + (i % 2) * 18, 24, WHITE, 'opacity=".9"'))}${at(245, 420, box(-16, -50, 32, 64, '#cbd3da', 10))}
			${path('M120 760 H820 V830 Q800 880 740 880 H200 Q130 880 120 830Z', WHITE)}${box(100, 742, 740, 30, '#eef2f5', 14)}
			${repeat(5, (i) => path(`M${1040 + i * 110} 120 Q${1010 + i * 110} 480 ${1046 + i * 110} 812 H${1160 + i * 110} Q${1130 + i * 110} 480 ${1156 + i * 110} 120Z`, i % 2 ? '#c3ccd4' : '#d4dce2'))}
			${fade(0.96, actor('fantasma', '#3a424c', 'eager', 1000, 800, 9, { wear: bun('#1d232b') }))}${limb('M1150 520 Q1250 440 1200 300', '#3a424c', 44)}${at(1196, 300, `${box(-13, -190, 26, 230, '#8a949e', 10)}${box(-44, -262, 88, 86, WHITE, 18)}${line('M-30 -250v62M-14 -250v62M2 -250v62M18 -250v62M32 -250v62', '#a9b3bc', 6)}`, 1, -18)}
			${path('M1300 120 Q1250 500 1310 812 H1600 V120Z', '#d4dce2')}${line('M1390 130 Q1360 480 1400 800 M1490 130 Q1460 480 1500 800', '#aeb8c0', 8)}`,
	},
	11: {
		// On top of the tower, holding the one she lent her phone to
		views: [
			[960, 330, 360],
			[430, 70, 860],
		],
		draw: () =>
			`${sky('#40474f', '#a7b0b5', '#e3e0d2')}${skyline(900, '#5b646c', '#e9e2c4', 6, 200, 480)}${box(690, 550, 220, 100, '#2c333a')}${path('M640 900 V640 H700 V540 H760 L790 430 H810 L840 540 H900 V640 H960 V900Z', '#2c333a')}${repeat(20, (i) => box(672 + (i % 5) * 54, 670 + Math.floor(i / 5) * 56, 24, 34, '#e9e2c4', 2, 'opacity=".8"'))}
			${limb('M720 380 Q640 470 740 580', '#39322e', 70)}${actor('zombi', '#4a413b', 'angry', 800, 560, 9.5, { behind: `${dot(8, 30, 7, '#39322e')}${dot(56, 30, 7, '#39322e')}`, wear: `${path('M12 24 Q14 6 32 6 T52 24 Q44 15 32 20 Q20 15 12 24Z', '#2b2522')}` })}
			${limb('M960 400 Q1100 430 1110 520', '#39322e', 72)}${dot(1116, 540, 56, '#4a413b')}${actor('pulpo', '#efe9dd', 'cool', 1120, 520, 3, { wear: bob('#d9cfa8') })}${limb('M1050 470 L1010 420', '#efe9dd', 14)}${box(990, 380, 30, 50, INK, 6)}
			${move('bob', 300, 250, biplane(300, 260, '-.95 .95', '#8d969d', '#5f6870'))}${move('bob', 1360, 190, biplane(1370, 190, 0.85, '#8d969d', '#5f6870'), 2.6, 1)}${biplane(1300, 720, 0.6, '#9aa3aa', '#6b747c')}`,
	},
	12: {
		// It only rains on him, and he brought the soap
		views: [
			[820, 190, 340],
			[540, 120, 820],
		],
		draw: () =>
			`${sky('#1c2b49', '#3b4f78')}${box(0, 120, 1600, 600, '#4a4560')}${repeat(4, (i) => `${windowPane(90 + i * 400, 220, 200, 260, '#ffcf7a', '#2b2a40')}${box(70 + i * 400, 190, 240, 30, i % 2 ? '#8c2f3c' : '#2f6b6b')}`)}${box(0, 720, 1600, 180, '#27314a')}${box(0, 716, 1600, 20, '#6b7896')}${oval(760, 850, 420, 34, '#5f7bb0', 'opacity=".6"')}
			${streetLamp(760, 820, 610)}${limb('M850 420 Q800 400 764 420', '#3f8fe6', 30)}${limb('M890 590 Q830 640 780 620 M960 600 Q1030 680 1010 740', '#4b5f8f', 34)}${actor('heroe', BLUE, 'laugh', 930, 610, 6.2, { turn: 24, wear: fedora('#6b7896', '#2b3350') })}${limb('M1050 480 Q1150 470 1190 410', BLUE, 30)}${umbrella(1230, 560, 0.85, '#2b2f3b', '#1a1d26', 34)}
			${dot(1120, 300, 22, WHITE, 'opacity=".85"')}${dot(1160, 260, 14, WHITE, 'opacity=".85"')}${dot(700, 360, 16, WHITE, 'opacity=".85"')}${at(930, 120, `${cloud(0, 0, 2, '#8c97ac')}`)}${rain('#bfe0ff')}${splash(1010, 850, 0.8, '#a9c9ee')}${note(1290, 250)}${note(540, 300, 0.8)}`,
	},
	13: {
		// Four friends on the yellow road, lost again
		views: [
			[1120, 470, 360],
			[560, 360, 900],
		],
		draw: () =>
			`${sky('#59b7e8', '#d6f4ff')}${at(820, 430, `${[-120, -60, 0, 60, 120].map((x, i) => box(x - 24, -[150, 220, 300, 210, 140][i], 48, 300, '#3fbf7a', 22)).join('')}${glow(0, -120, 260, '#9dffc4', 0.5)}`)}${hills(520, '#7cc653', 50)}${hills(600, '#5faa3f', 40)}
			${path('M780 470 Q700 560 900 620 Q1180 700 300 900 H1180 Q1500 740 1060 610 Q860 550 850 470Z', '#f6cf3b')}${line('M800 520h60M800 560l90 -6M900 610l100 -20M930 680l230 -30M760 740l420 -20M640 800l610 -10M480 860l760 -10', '#c99a1b', 6)}${repeat(9, (i) => flower(40 + i * 62, 760 + (i % 3) * 50, 0.9, RED))}${repeat(5, (i) => flower(1330 + i * 60, 800 + (i % 2) * 50, 0.9, RED))}
			${actor('vaquero', '#e3b869', 'dizzy', 560, 790, 4.2, { behind: legs('#8a6a44'), wear: `${line('M14 52l-8 8M22 54l-6 10M42 54l6 10M50 52l8 8', '#f2d27a', 3)}` })}${actor('robot', '#b9c4cf', 'sad', 760, 790, 4.4, { behind: legs('#8d99a8'), wear: path('M20 11 L32 -10 L44 11Z', '#8d99a8') })}${heart(768, 752, 0.5)}
			${actor('pulpo', PINK, 'hmm', 970, 800, 4.1, { behind: dress('#5b9be0'), wear: plaits('#7a4a2a') })}${actor('dino', '#e0a040', 'nervous', 1180, 790, 4.6, { behind: mane('#a8622a') + legs('#c98a30') })}
			${sign(1340, 760)}`,
	},
	14: {
		// Above the roofs with a good wind, and the umbrella already inside out
		views: [
			[690, 540, 360],
			[480, 180, 820],
		],
		draw: () =>
			`${sky('#8fa6c9', '#f3cfae')}${cloud(260, 200, 1.1, '#dfe6f2')}${cloud(1320, 160, 1.3, '#dfe6f2')}${fade(0.5, skyline(900, '#6d7892', '#ffd98f', 8, 180, 420))}${at(1330, 900, `${box(-44, -470, 88, 470, '#6b5a4c')}${path('M-54 -470 L0 -590 L54 -470Z', '#4d4038')}${clock(0, -410, 36, 9, 0)}`)}
			${repeat(4, (i) => `${path(`M${-60 + i * 430} 900 L${150 + i * 430} 720 L${360 + i * 430} 900Z`, '#5a4650')}${box(80 + i * 430, 690, 54, 110, '#8a5a4c')}${box(72 + i * 430, 680, 70, 18, '#6b4238')}${smoke(108 + i * 430, 680, 0.5, '#cfd3dc')}`)}
			${move('bob', 800, 400, `${line('M880 180 V470', DARK_WOOD, 12)}${path('M880 190 Q740 180 690 70 Q780 110 800 60 Q850 110 880 50 Q910 110 960 60 Q980 110 1070 70 Q1020 180 880 190Z', '#22262f')}${line('M880 190 L800 62 M880 190 V52 M880 190 L960 62', '#4b5162', 5)}${limb('M830 560 Q880 520 880 440', '#2b3350', 30)}${actor('vampiro', '#ffb7c9', 'happy', 770, 660, 5.4, { turn: -6, behind: dress('#2b3350'), wear: `${jacket('#2b3350')}${path('M16 14 H48 L46 4 H18Z', INK)}${flower(32, 8, 0.2)}${flower(39, 8, 0.2, WHITE)}${bowTie(RED)}` })}${limb('M690 540 Q620 560 620 620', '#2b3350', 30)}${path('M540 620 H710 L724 720 H526Z', '#9c5b3f')}${line('M580 620 q45 -56 90 0', DARK_WOOD, 10)}${box(646, 500, 14, 130, '#b9a26a')}${path('M626 510 Q653 430 680 510Z', '#e7c77e')}${actor('zombi', GREEN, 'shocked', 580, 628, 1.5)}`)}`,
	},
	15: {
		// Goodbye at the airport: the hand luggage doesn't fit
		views: [
			[1040, 560, 400],
			[500, 330, 860],
		],
		draw: () =>
			`${sky('#20262f', '#5a646f')}${plane(820, 420, 1.9, '#9aa5b0', '#6b7680')}${fade(0.35, oval(400, 660, 700, 90, WHITE) + oval(1300, 620, 600, 80, WHITE) + oval(800, 740, 900, 70, WHITE))}${ground(730, '#3a424b')}${fade(0.4, oval(700, 800, 480, 26, '#9aa5b0'))}
			${actor('ninja', '#8b949c', 'sad', 620, 790, 6, { wear: `${fedora('#4a525b', INK)}${jacket('#b3a98f', WHITE)}${bowTie()}` })}${actor('alien', '#c9d0d6', 'crying', 880, 790, 5.5, { wear: `${path('M12 20 Q16 4 32 4 T52 20 Q32 10 12 20Z', '#e9eef2')}${jacket('#dfe3e6', '#8b949c')}` })}${limb('M740 690 Q780 700 800 690', '#b3a98f', 26)}
			${at(1230, 800, `${box(-60, -150, 200, 150, 'none', 8, 'stroke="#c9d0d6" stroke-width="14"')}${box(20, 0, 18, 30, '#c9d0d6')}${words(40, -166, 44, '10 kg', WHITE)}${box(-100, -210, 250, 190, '#6b5a4c', 16)}${line('M-100 -150H150 M-100 -80H150', '#4d4038', 8)}${line('M0 -210 q25 -36 50 0', '#4d4038', 12)}${box(-60, -330, 190, 116, '#8c7a63', 14)}${box(-20, -410, 120, 76, '#5a646f', 12)}`, 1, 0)}
			${actor('robot', '#6b7680', 'angry', 1450, 800, 4.6, { wear: cap('#2b323b') })}${limb('M1370 680 Q1340 640 1320 640', '#6b7680', 22)}`,
	},
	16: {
		// At dusk, a radish and a promise. The wind is a hair dryer
		views: [
			[700, 190, 320],
			[480, 130, 820],
		],
		draw: () =>
			`${sky('#7c1414', '#e2571e', '#ffc14a')}${sun(1240, 560, 90, '#ffe79a')}${cloud(300, 180, 1.3, '#a82a1c')}${cloud(1300, 210, 1.4, '#c6401e')}${hills(640, '#571414', 30)}${at(1380, 640, `${box(-90, -110, 180, 110, '#2b0c0f')}${path('M-110 -110 L0 -170 L110 -110Z', '#2b0c0f')}${repeat(4, (i) => box(-80 + i * 46, -110, 12, 110, '#571414'))}`)}
			${path('M0 900 V760 Q420 640 860 690 T1600 800 V900Z', '#1d0a10')}${bareTree(300, 740, 1.9, '#1d0a10')}
			${actor('pulpo', '#f0c9a0', 'angry', 800, 690, 6, { behind: gown('#2f6b4a', '#a9d39c'), wear: `${curls('#2b1712')}${path('M12 24 Q20 6 46 8 Q84 -2 96 12 Q70 12 58 24 Q34 12 12 24Z', '#2b1712')}` })}${limb('M720 560 Q680 420 760 310', '#f0c9a0', 28)}
			${at(770, 250, `${path('M0 64 Q-46 30 -36 -4 Q0 -24 36 -4 Q46 30 0 64 Q-2 84 4 100', '#e5487a')}${path('M0 -10 Q-50 -60 -40 -96 Q-4 -70 0 -10 Q6 -80 46 -96 Q46 -50 0 -10Z', '#4f9a3f')}`, 1, 12)}
			${actor('zombi', GREEN, 'bored', 1180, 760, 4.2)}${limb('M1100 660 Q1050 620 1040 580', GREEN, 20)}${at(1020, 560, `${box(-90, -36, 130, 60, '#3a6fd0', 26)}${box(-10, 10, 34, 90, '#2c57a8', 10)}${box(-104, -28, 22, 44, '#22262f', 4)}`)}${speed(800, 500, 110)}`,
	},
	17: {
		// The last string of spaghetti, and neither of them lets go
		views: [
			[690, 420, 330],
			[420, 260, 800],
		],
		draw: () =>
			`${sky('#1f2c52', '#46507c')}${stars(40, 200)}${stones('#8a5a4c', 'rgba(0,0,0,.25)', 150, 70, 720)}${ground(720, '#5b5266')}${windowPane(1180, 190, 260, 260, '#ffd98f', '#3b7030')}${path('M1140 150 H1480 L1510 210 H1110Z', RED)}${repeat(4, (i) => path(`M${1128 + i * 96} 210 l12 -60 h44 l-8 60z`, WHITE))}${line('M0 130 Q400 220 800 130 T1600 130', '#2b2f45', 6)}${repeat(8, (i) => `${dot(110 + i * 200, 168 - (i % 2) * 24, 18, [RED, AMBER, GREEN, WHITE][i % 4])}${glow(110 + i * 200, 168 - (i % 2) * 24, 60, '#ffe08a', 0.5)}`)}
			${shadow(800, 870, 330)}
			${actor('vampiro', '#d9a566', 'kiss', 520, 790, 7, { turn: 6, wear: `${path('M12 20 Q-6 24 2 48 Q16 46 18 26Z M52 20 Q70 24 62 48 Q48 46 46 26Z', '#a8703a')}${oval(33, 39, 4.5, 3, INK)}${box(12, 50, 40, 5, '#4da3ff', 2)}` })}${actor('zombi', '#aab2bd', 'kiss', 1080, 790, 7, { turn: -6, flip: true, wear: `${path('M14 22 L6 0 L28 12Z M50 22 L58 0 L36 12Z', '#7f8894')}${oval(33, 39, 4.5, 3, INK)}${path('M36 50 L52 62 H30Z', RED)}` })}
			${cloth(800, 890, 420, 220)}${path('M590 672 h40 l-14 218 h-50z M700 676 h40 l-4 226 h-44z M810 676 h40 l8 226 h-44z M920 674 h40 l20 216 h-46z', RED, 'opacity=".75"')}${oval(800, 660, 130, 26, WHITE)}${path('M700 654 Q720 590 800 588 Q880 590 900 654Z', '#f6d98a')}${line('M716 646q40 -40 84 -8q40 -40 84 6M736 622q34 -26 70 0q30 -20 60 2', '#d9a441', 6)}${dot(770, 596, 24, '#8a4a2a')}${dot(826, 592, 26, '#9c5630')}
			${line('M614 560 Q700 500 800 530 Q900 560 986 560', '#f6d98a', 11)}${candle(1000, 672, 90)}${move('bob', 800, 420, heart(800, 430, 1.1))}`,
	},
	18: {
		// Seven little ones around the glass case. Each has his own way of taking it
		views: [
			[330, 620, 400],
			[180, 390, 900],
		],
		draw: () =>
			`${sky('#2f5a4a', '#8fc08a')}${repeat(8, (i) => tree(80 + i * 215, 640 + (i % 2) * 30, 1.5 + (i % 3) * 0.2, '#3f7a4a', '#2c5c3a'))}${ground(660, '#5f9a4a', '#7ab860')}${path('M700 0 H900 L1240 900 H360Z', '#fff6c8', 'opacity=".2"')}
			${'<g transform="translate(0 -90)">'}${box(460, 640, 680, 110, '#9a6a3c', 12)}${box(440, 620, 720, 34, AMBER, 8)}${box(520, 560, 560, 62, '#f3e6c4', 20)}
			${actor('alien', '#fbe3d0', 'sleepy', 712, 540, 3.7, { turn: -90, wear: `${bob('#1a1620')}${bow(RED, 32, 8)}` })}${path('M700 498 H1020 Q1060 540 1040 610 H700Z', '#f6cf3b')}${path('M700 498 H800 V610 H700Z', '#3a5fb0')}
			${path('M480 620 V470 Q490 400 580 400 H1020 Q1110 400 1120 470 V620Z', '#dff6ff', 'opacity=".38"')}${line('M480 620 V470 Q490 400 580 400 H1020 Q1110 400 1120 470 V620 M800 400V450', WHITE, 9)}${line('M540 440 L510 540 M580 430 L540 570', WHITE, 9, 'opacity=".7"')}</g>
			${[
				['zombi', 'crying', BLUE],
				['dino', 'sleepy', GREEN],
				['robot', 'angry', RED],
				['pulpo', 'sad', PINK],
				['heroe', 'hmm', ORANGE],
				['fantasma', 'kiss', TEAL],
				['vampiro', 'laugh', PURPLE],
			]
				.map(([kind, mood, color], i) =>
					actor(kind as 'zombi', color, mood as 'sad', 150 + i * 216, 880 - (i % 2) * 20, 3.3, {
						wear: `${path('M14 18 Q16 -4 34 -12 Q40 -20 52 -14 Q44 -6 50 18Z', ['#8c2f3c', '#3b7030', '#3a5fb0', '#8a5a34', '#5b3f8f', '#2f6b6b', '#c98a30'][i])}${i === 5 ? '' : beard('#f1f1ec')}`,
					}),
				)
				.join('')}`,
	},
	19: {
		// The shoe fits. Now, on which of the eight?
		views: [
			[620, 640, 330],
			[420, 370, 860],
		],
		draw: () =>
			`${room('#8fb0d9', '#c9b28a', 680)}${repeat(5, (i) => `${box(70 + i * 380, 60, 60, 594, '#e6eefa')}${box(54 + i * 380, 44, 92, 26, AMBER, 6)}`)}${path('M600 60 H1000 V420 Q800 480 600 420Z', '#5f86c4')}${clock(800, 230, 110, 12, 0)}
			${box(960, 560, 320, 190, '#a8324a', 20)}${box(1230, 380, 60, 400, '#8c2639', 20)}${box(960, 740, 20, 110, AMBER)}${box(1260, 740, 20, 110, AMBER)}
			${actor('pulpo', PINK, 'nervous', 1110, 640, 6, { wear: `${bun('#f2d27a')}${box(14, 15, 36, 5, '#9fd0ff', 2)}` })}
			${['M1030 600 Q960 620 960 720 Q960 800 880 800', 'M1050 620 Q1000 700 1010 780 Q1010 840 950 860', 'M1100 640 Q1080 760 1090 850', 'M1150 640 Q1170 760 1160 850', 'M1180 620 Q1250 700 1230 830', 'M1190 590 Q1330 640 1330 800', 'M1030 580 Q900 560 880 640', 'M1190 560 Q1330 540 1370 620'].map((d) => tentacle(d, 32)).join('')}
			${actor('heroe', BLUE, 'hmm', 560, 800, 5.6, { turn: 6, wear: `${jacket('#f4f7fb', '#c9a24a')}${quiff('#6b4226')}${path('M8 46 h10 v5 h-10z M46 46 h10 v5 h-10z', AMBER)}` })}${limb('M660 690 Q720 720 760 770', WHITE, 28)}${oval(790, 800, 90, 22, '#8c2639')}
			${at(800, 772, `${path('M-66 8 Q-60 -14 -24 -12 Q20 -6 40 -50 L66 -46 Q70 -20 62 10 L50 10 L46 -12 Q24 12 -66 8Z', '#dff6ff', 'stroke="#8fc7e8" stroke-width="4"')}`)}${spark(740, 720, 0.7, WHITE)}${spark(870, 740, 0.5, WHITE)}
			${repeat(7, (i) => at(1440 + (i % 3) * 50, 850 - Math.floor(i / 3) * 50, path('M-40 8 Q-36 -10 -14 -8 Q12 -4 24 -30 L40 -28 V6 L30 6 L28 -8 Q14 8 -40 8Z', [RED, GREEN, AMBER, PURPLE][i % 4])))}`,
	},
	20: {
		// A dance for two: one in yellow, the other minding her feet
		views: [
			[700, 690, 320],
			[440, 300, 820],
		],
		draw: () =>
			`${sky('#2b2352', '#6a4a86')}${repeat(6, (i) => `${path(`M${40 + i * 270} 640 V220 Q${40 + i * 270} 120 ${130 + i * 270} 120 T${220 + i * 270} 220 V640Z`, '#3f5fa8')}${repeat(5, (s) => dot(70 + i * 270 + ((s * 53) % 130), 200 + s * 60, 4, WHITE))}${line(`M${40 + i * 270} 640 V220 Q${40 + i * 270} 120 ${130 + i * 270} 120 T${220 + i * 270} 220 V640`, AMBER, 12)}`)}
			${at(800, 0, `${line('M0 0 V90', AMBER, 8)}${path('M-150 120 Q0 200 150 120 L110 150 Q0 220 -110 150Z', AMBER)}${[-140, -80, 0, 80, 140].map((x) => candle(x, 124, 46)).join('')}`)}${glow(800, 130, 420, '#ffd98f', 0.45)}
			${path('M0 640 H1600 V900 H0Z', '#b98a4a')}${oval(800, 790, 640, 90, '#d9ab63')}${oval(800, 790, 480, 62, '#c4954f')}
			${move('sway', 800, 800, `${actor('dino', '#8a5a34', 'nervous', 680, 800, 7.6, { behind: `${legs('#22304f')}${mane('#6b4226')}`, wear: `${jacket('#2f5fae', WHITE)}${bowTie(AMBER)}${horns()}` })}${actor('fantasma', '#ffe3c9', 'happy', 940, 770, 5.6, { behind: gown('#f6c52e', '#fff0a8'), wear: `${bun('#6b4226')}${path('M4 50 Q32 62 60 50 L58 56 Q32 68 6 56Z', '#f6c52e')}` })}${limb('M540 740 Q440 720 440 620', '#2f5fae', 34)}${limb('M815 740 Q850 690 880 690', '#2f5fae', 34)}`)}
			${at(1390, 790, `${line('M0 0 V-90', DARK_WOOD, 10)}${box(-70, -110, 140, 20, WOOD, 6)}${path('M-60 -110 V-260 Q0 -330 60 -260 V-110Z', '#dff6ff', 'opacity=".5"')}${flower(0, -120, 1.6)}`)}${note(300, 520)}${note(1200, 430, 0.9)}`,
	},
}

/** Blond fringe for a young hero */
function quiffed(color: string) {
	return path('M12 26 Q12 6 32 6 T52 26 Q46 18 38 22 Q28 14 22 23 Q16 19 12 26Z', color)
}
const darkGlasses2 = () => `${path('M14 24 L30 28 V37 Q20 38 15 33Z M50 24 L34 28 V37 Q44 38 49 33Z', '#4b5468')}`

/** A road sign with an arrow each way */
function sign(x: number, y: number) {
	return `${box(x - 9, y - 260, 18, 260, DARK_WOOD)}${path(`M${x - 110} ${y - 250} H${x + 60} L${x + 110} ${y - 220} L${x + 60} ${y - 190} H${x - 110}Z`, '#e7c77e')}${path(`M${x + 110} ${y - 176} H${x - 60} L${x - 110} ${y - 146} L${x - 60} ${y - 116} H${x + 110}Z`, '#d9b060')}${line(`M${x - 60} ${y - 220} h90 l-20 -16 m20 16 l-20 16 M${x + 60} ${y - 146} h-90 l20 -16 m-20 16 l20 16`, DARK_WOOD, 8)}`
}
