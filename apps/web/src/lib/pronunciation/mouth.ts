/**
 * A side view of the mouth for every sound of the sound chart, as numbers: where the tongue, jaw, lips
 * and soft palate are, and in which order. `MouthAnimation` draws it. A teaching sketch made from the
 * Vietnamese descriptions in `sounds.json`, not a measured medical drawing. The face looks left.
 * No imports, so `node --test` can load it.
 */

type Point = readonly [number, number];
type Lips = 'neutral' | 'spread' | 'round' | 'closed' | 'teeth';

interface Pose {
  /** The tongue's upper side, front to back: tip, blade, middle, back. */
  tongue: readonly [Point, Point, Point, Point];
  /** How far the jaw hangs, in drawing units. */
  jaw: number;
  lips: Lips;
}

const REST: Pose = {
  tongue: [
    [82, 136],
    [106, 124],
    [144, 116],
    [182, 128],
  ],
  jaw: 4,
  lips: 'neutral',
};

const POSES = {
  rest: REST,
  lipsClosed: { ...REST, jaw: 0, lips: 'closed' },
  lipOnTeeth: { ...REST, jaw: 0, lips: 'teeth' },
  ridge: {
    tongue: [
      [84, 100],
      [106, 107],
      [144, 113],
      [182, 128],
    ],
    jaw: 3,
    lips: 'neutral',
  },
  hiss: {
    tongue: [
      [82, 113],
      [104, 99],
      [144, 106],
      [182, 126],
    ],
    jaw: 1,
    lips: 'spread',
  },
  hush: {
    tongue: [
      [96, 110],
      [116, 91],
      [146, 93],
      [182, 120],
    ],
    jaw: 1,
    lips: 'round',
  },
  betweenTeeth: {
    tongue: [
      [52, 125],
      [90, 118],
      [142, 116],
      [182, 128],
    ],
    jaw: 5,
    lips: 'neutral',
  },
  softPalate: {
    tongue: [
      [86, 142],
      [114, 128],
      [154, 97],
      [181, 91],
    ],
    jaw: 5,
    lips: 'neutral',
  },
  curled: {
    tongue: [
      [99, 102],
      [118, 107],
      [148, 113],
      [183, 120],
    ],
    jaw: 4,
    lips: 'round',
  },
  glideFront: {
    tongue: [
      [80, 130],
      [108, 93],
      [138, 84],
      [180, 116],
    ],
    jaw: 2,
    lips: 'spread',
  },
  ee: {
    tongue: [
      [80, 130],
      [108, 97],
      [140, 88],
      [181, 118],
    ],
    jaw: 2,
    lips: 'spread',
  },
  ih: {
    tongue: [
      [81, 133],
      [108, 106],
      [142, 98],
      [182, 122],
    ],
    jaw: 5,
    lips: 'neutral',
  },
  ay: {
    tongue: [
      [81, 135],
      [107, 110],
      [142, 102],
      [182, 123],
    ],
    jaw: 7,
    lips: 'spread',
  },
  eh: {
    tongue: [
      [81, 140],
      [107, 119],
      [142, 110],
      [182, 126],
    ],
    jaw: 11,
    lips: 'neutral',
  },
  ae: {
    tongue: [
      [81, 152],
      [108, 137],
      [144, 127],
      [182, 133],
    ],
    jaw: 20,
    lips: 'spread',
  },
  ah: {
    tongue: [
      [90, 157],
      [118, 149],
      [156, 134],
      [190, 128],
    ],
    jaw: 20,
    lips: 'neutral',
  },
  uh: {
    tongue: [
      [85, 146],
      [110, 132],
      [148, 118],
      [184, 126],
    ],
    jaw: 11,
    lips: 'neutral',
  },
  schwa: {
    tongue: [
      [84, 140],
      [108, 126],
      [146, 114],
      [183, 126],
    ],
    jaw: 7,
    lips: 'neutral',
  },
  er: {
    tongue: [
      [100, 106],
      [118, 109],
      [148, 112],
      [184, 120],
    ],
    jaw: 6,
    lips: 'neutral',
  },
  oo: {
    tongue: [
      [94, 142],
      [122, 122],
      [160, 94],
      [187, 97],
    ],
    jaw: 3,
    lips: 'round',
  },
  uhRound: {
    tongue: [
      [90, 142],
      [118, 124],
      [156, 103],
      [186, 108],
    ],
    jaw: 6,
    lips: 'round',
  },
  oh: {
    tongue: [
      [92, 148],
      [120, 134],
      [158, 113],
      [188, 112],
    ],
    jaw: 11,
    lips: 'round',
  },
} satisfies Record<string, Pose>;

type PoseName = keyof typeof POSES;

interface MouthSound {
  /** One position, or two for a sound that moves from one to the other. */
  poses: readonly [PoseName, PoseName?];
  /** Air is stopped at the first position, then let go. */
  stop?: true;
  voiced: boolean;
  nasal?: true;
}

const vowel = (...poses: MouthSound['poses']): MouthSound => ({ poses, voiced: true });

/** By the symbol of `sounds.json`. */
const SOUNDS: Record<string, MouthSound> = {
  p: { poses: ['lipsClosed'], stop: true, voiced: false },
  b: { poses: ['lipsClosed'], stop: true, voiced: true },
  t: { poses: ['ridge'], stop: true, voiced: false },
  d: { poses: ['ridge'], stop: true, voiced: true },
  k: { poses: ['softPalate'], stop: true, voiced: false },
  ɡ: { poses: ['softPalate'], stop: true, voiced: true },
  f: { poses: ['lipOnTeeth'], voiced: false },
  v: { poses: ['lipOnTeeth'], voiced: true },
  θ: { poses: ['betweenTeeth'], voiced: false },
  ð: { poses: ['betweenTeeth'], voiced: true },
  s: { poses: ['hiss'], voiced: false },
  z: { poses: ['hiss'], voiced: true },
  ʃ: { poses: ['hush'], voiced: false },
  ʒ: { poses: ['hush'], voiced: true },
  tʃ: { poses: ['ridge', 'hush'], stop: true, voiced: false },
  dʒ: { poses: ['ridge', 'hush'], stop: true, voiced: true },
  h: { poses: ['schwa'], voiced: false },
  m: { poses: ['lipsClosed'], voiced: true, nasal: true },
  n: { poses: ['ridge'], voiced: true, nasal: true },
  ŋ: { poses: ['softPalate'], voiced: true, nasal: true },
  l: { poses: ['ridge'], voiced: true },
  ɹ: { poses: ['curled'], voiced: true },
  w: { poses: ['oo', 'schwa'], voiced: true },
  j: { poses: ['glideFront', 'schwa'], voiced: true },
  i: vowel('ee'),
  ɪ: vowel('ih'),
  ɛ: vowel('eh'),
  æ: vowel('ae'),
  ɑ: vowel('ah'),
  ʌ: vowel('uh'),
  ə: vowel('schwa'),
  ɚ: vowel('er'),
  ʊ: vowel('uhRound'),
  u: vowel('oo'),
  eɪ: vowel('ay', 'ih'),
  aɪ: vowel('ae', 'ih'),
  ɔɪ: vowel('oh', 'ih'),
  aʊ: vowel('ae', 'uhRound'),
  oʊ: vowel('oh', 'uhRound'),
  ɑɹ: vowel('ah', 'curled'),
  ɛɹ: vowel('eh', 'curled'),
  ɪɹ: vowel('ih', 'curled'),
  oɹ: vowel('oh', 'curled'),
  ʊɹ: vowel('uhRound', 'curled'),
  əl: vowel('schwa', 'ridge'),
};

/** The sounds to show for a practice group; a group about rhythm has none and keeps its drawing. */
export const GROUP_SOUNDS: Record<string, readonly string[]> = {
  'final-consonants': ['t', 'd', 'k', 'p', 's'],
  'th-sounds': ['θ', 'ð'],
  'sh-vs-s': ['ʃ', 's'],
  'ae-vs-e': ['æ', 'ɛ'],
  'ed-endings': ['t', 'd'],
  's-endings': ['s', 'z'],
  'vowel-length': ['i', 'ɪ', 'u', 'ʊ'],
  'consonant-clusters': ['s', 't', 'ɹ'],
};

/** A smooth line through the points (Catmull-Rom as cubic curves), always with the same commands. */
function smooth(points: readonly Point[]): string {
  const at = (i: number) => points[Math.min(Math.max(i, 0), points.length - 1)] as Point;
  const n = (value: number) => Math.round(value * 10) / 10;
  let path = `M${n(at(0)[0])} ${n(at(0)[1])}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const control = [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6];
    const control2 = [c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6];
    path += `C${[...control, ...control2, ...c].map(n).join(' ')}`;
  }
  return path;
}

/** The roof of the mouth from the teeth to the soft palate. */
const ROOF: readonly Point[] = [
  [72, 101],
  [86, 98],
  [102, 86],
  [124, 78],
  [150, 77],
  [172, 83],
];
export const ROOF_PATH = smooth(ROOF);

/** Height of the roof above `x`. */
function roofAt(x: number): number {
  const [first, last] = [ROOF[0] as Point, ROOF[ROOF.length - 1] as Point];
  if (x <= first[0]) return first[1];
  if (x >= last[0]) return last[1];
  const next = ROOF.findIndex(([px]) => px >= x);
  const [a, b] = [ROOF[next - 1] as Point, ROOF[next] as Point];
  return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
}

const LIP_AT: Record<Lips, { upper: Point; lower: Point }> = {
  neutral: { upper: [47, 112], lower: [49, 134] },
  spread: { upper: [52, 111], lower: [54, 133] },
  round: { upper: [38, 114], lower: [40, 131] },
  closed: { upper: [47, 116], lower: [48, 130] },
  teeth: { upper: [46, 109], lower: [60, 128] },
};

/** Every moving part of the drawing at one moment, as path data. */
export interface MouthShape {
  tongue: string;
  jaw: string;
  lowerTeeth: string;
  upperLip: string;
  lowerLip: string;
  velum: string;
  air: string;
  skin: string;
  cavity: string;
}

const lip = ([x, y]: Point) =>
  `${smooth([
    [x + 14, y - 6],
    [x - 2, y - 9],
    [x - 9, y],
    [x - 2, y + 9],
    [x + 14, y + 6],
  ])}Z`;

function shapeOf(pose: Pose, nasal: boolean): MouthShape {
  const { jaw, tongue } = pose;
  const lips = LIP_AT[pose.lips];
  // A rounded or closed mouth stays small however low the jaw is.
  const drop = pose.lips === 'round' ? jaw * 0.4 : jaw;
  const lower: Point = [lips.lower[0], lips.lower[1] + drop];
  const chin = smooth([
    [lower[0] + 7, lower[1] + 5],
    [52, 152 + jaw],
    [50, 172 + jaw],
    [70, 192 + jaw],
    [112, 200 + jaw / 2],
    [152, 212],
    [160, 238],
  ]);
  const above = tongue.map(([x, y]): Point => [x, (roofAt(x) + y) / 2]).reverse();
  return {
    tongue: `${smooth([
      [Math.max(96, tongue[0][0] + 10), 158 + jaw],
      [tongue[0][0] + 5, tongue[0][1] + 9],
      ...tongue,
      [204, 158],
      [208, 196],
    ])}L112 ${196 + jaw / 2}Z`,
    jaw: chin,
    skin: `${chin}L250 238L250 0L74 0L66 18C58 40 40 58 26 78C22 86 30 92 42 92C44 97 44 101 46 105Z`,
    cavity: `${ROOF_PATH}L200 84L230 84L230 238L176 238L172 208L112 ${190 + jaw / 2}L76 ${180 + jaw}L66 ${150 + jaw}L${lower[0]} ${lower[1]}L${lips.upper[0]} ${lips.upper[1]}Z`,
    lowerTeeth: `M64 ${129 + jaw}L73 ${129 + jaw}L75 ${150 + jaw}L66 ${150 + jaw}Z`,
    upperLip: lip(lips.upper),
    lowerLip: lip(lower),
    velum: smooth(
      nasal
        ? [
            [172, 83],
            [184, 92],
            [189, 106],
            [187, 118],
          ]
        : [
            [172, 83],
            [190, 84],
            [203, 92],
            [207, 106],
          ],
    ),
    air: nasal
      ? smooth([
          [214, 206],
          [214, 150],
          [206, 96],
          [180, 66],
          [130, 58],
          [70, 74],
          [28, 98],
        ])
      : smooth([[214, 206], [208, 140], ...above, [lips.upper[0], 122 + drop / 2], [14, 126]]),
  };
}

export interface MouthFrame {
  /** 0 to 1 within the whole animation. */
  at: number;
  shape: MouthShape;
  /** Air is flowing. */
  air: boolean;
}

export interface MouthPlan {
  /** What the still picture shows. */
  still: MouthShape;
  frames: MouthFrame[];
  voiced: boolean;
  nasal: boolean;
  stop: boolean;
}

type Step = readonly [at: number, pose: Pose, air: boolean];

/** Between two positions of the same mouth; the lips are those of `to`. */
function between(from: Pose, to: Pose, share: number): Pose {
  const mix = (a: number, b: number) => a + (b - a) * share;
  const tongue = from.tongue.map((point, i) => {
    const target = to.tongue[i] as Point;
    return [mix(point[0], target[0]), mix(point[1], target[1])] as const;
  }) as unknown as Pose['tongue'];
  return { tongue, jaw: mix(from.jaw, to.jaw), lips: to.lips };
}

/** One saying of the sound, from rest to rest. */
function steps({ poses, stop }: MouthSound): Step[] {
  const first: Pose = POSES[poses[0]];
  const second: Pose | undefined = poses[1] && POSES[poses[1]];
  if (stop) {
    const open = second ?? between(first, REST, 0.5);
    return [
      [0, REST, false],
      [0.22, first, false],
      [0.48, first, false],
      [0.56, open, true],
      [0.8, open, true],
      [1, REST, false],
    ];
  }
  if (second) {
    return [
      [0, REST, false],
      [0.18, first, true],
      [0.4, first, true],
      [0.62, second, true],
      [0.82, second, true],
      [1, REST, false],
    ];
  }
  return [
    [0, REST, false],
    [0.2, first, true],
    [0.8, first, true],
    [1, REST, false],
  ];
}

/** Says the sound twice, then goes back to the position of the still picture: under 5 s in all. */
export const MOUTH_SECONDS = 4.8;
const ROUND = 0.45;

export function mouthPlan(symbol: string): MouthPlan | undefined {
  const sound = SOUNDS[symbol];
  if (!sound) return undefined;
  const nasal = sound.nasal === true;
  const still = shapeOf(POSES[sound.poses[0]], nasal);
  const round = (start: number) =>
    steps(sound).map(([at, pose, air]) => ({
      at: start + at * ROUND,
      shape: shapeOf(pose, nasal),
      air,
    }));
  return {
    still,
    // The second round starts where the first one ended.
    frames: [...round(0), ...round(ROUND).slice(1), { at: 1, shape: still, air: !sound.stop }],
    voiced: sound.voiced,
    nasal,
    stop: sound.stop === true,
  };
}
