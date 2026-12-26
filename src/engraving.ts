/**
 * Fork (SumisoraOMR): where the marks around a digit go when the score is laid
 * out as LilyPond prints it (stage V4b).
 *
 * Lengths in staff spaces, read off PDFs of jianpu-ly's output (LilyPond
 * 2.24.4). y runs down from the middle of the barlines, x right from a
 * digit's left edge.
 *
 * @license
 * Copyright 2025 flufy3d All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */


/** Baseline of the digits (jianpu-ly's `\\lower #0.5`). */
export const DIGIT_BASELINE = 0.5;
/** Width of a digit: 0.556 em of 11 pt. */
export const DIGIT_WIDTH = 1.223;

/** Barline: thickness, and how far it reaches above and below the middle (`bar-extent`). */
export const BAR_WIDTH = 0.19;
/** The final barline, in thin barlines: a thin one, a gap of 1.6, a thick one of 3.16. */
export const FINAL_BAR_WIDTH = 5.76;
export const BAR_HALF = 2;
/** The line down the left of a system, and a volta bracket (`thickness` 1.6). */
export const THIN_LINE = 0.16;

/** The dash that lengthens a note is an en dash of the digits' font, and that is a plain rectangle. */
export const DASH = { x: -0.02, y: -0.072, width: 1.25, thickness: 0.23 };

/** Underlines: middle of the first, distance to the next, thickness (`beam-thickness`). */
const UNDERLINE_Y = 0.85;
const UNDERLINE_PITCH = 0.475;
export const UNDERLINE_WIDTH = 0.1;

/** Middle of the underline of level 1, 2, ... */
export function underlineY(level: number): number {
  return UNDERLINE_Y + (level - 1) * UNDERLINE_PITCH;
}

/** Middles of the augmentation dots, level with the middle, and how big they are. */
export const AUGMENTATION_DOT = { x: 1.903, pitch: 0.9, diameter: 0.447 };

/** Octave dots: middles across, by how many there are, and diameters. The three are a character of whatever font has it. */
const OCTAVE_X = [0, 0.61, 0.625, 0.606];
const OCTAVE_DIAMETER = [0, 0.4, 0.413, 0.3];

/**
 * Middles of a note's octave dots.
 *
 * @param octave How many octaves up, or down when negative; the PDF has marks for three.
 * @param lines Underlines the dots must clear: the most in the note's beam group, and at least 2 if the
 *     score has a note with 2 -- jianpu-ly lengthens all its (invisible) stems then.
 */
export function octaveDots(octave: number, lines = 0): { x: number; y: number[]; diameter: number } {
  const n = Math.min(3, Math.abs(octave));
  const below = lines > 0 ? lines * 0.5 : 0;
  // From the first dot, the one nearest the digit. Below, the character hangs with its highest dot first.
  let y: number[] = [];
  if (octave > 0) {
    y = [[], [-1.46], [-1.467, -2.15], [-1.447, -1.853, -2.258]][n];
  } else if (octave < 0) {
    y = lines > 0 ? [[], [0.95], [0.951, 1.634], [0.932, 1.337, 1.743]][n].map((v) => v + below)
      : [[], [1.2], [1.143, 1.826], [1.501, 1.906, 2.312]][n];
  }
  // More octaves than there are marks for: carry on in step, rather than lose them.
  for (let i = n; i < Math.abs(octave); i++) y.push(y[y.length - 1] + Math.sign(-octave) * 0.41);
  return { x: OCTAVE_X[n], y, diameter: OCTAVE_DIAMETER[n] };
}

/**
 * Accidentals: outlines of our own at the size of Emmentaler's with jianpu-ly's
 * `Accidental.font-size -4`, their origin at `x` and ACCIDENTAL_Y.
 */
export const ACCIDENTAL_Y = -0.7;
const ACCIDENTALS = [null, {
  x: -1.043,
  // two stems, two bars rising to the right: [x0, y0 at x0, y1 at x1, x1, thickness]
  d: 'M 0.137,-0.767 h 0.119 v 1.656 h -0.119 Z M 0.44,-0.888 h 0.119 v 1.656 h -0.119 Z '
    + 'M 0,-0.339 L 0.696,-0.615 V -0.326 L 0,-0.05 Z M 0,0.326 L 0.696,0.05 V 0.339 L 0,0.615 Z',
}, {
  x: -0.854,
  d: 'M -0.081,-1.12 Q 0,-1.155 0.081,-1.12 L 0.056,-0.27 C 0.13,-0.34 0.22,-0.38 0.31,-0.38 '
    + 'C 0.43,-0.38 0.506,-0.26 0.506,-0.12 C 0.506,0.1 0.29,0.19 0.15,0.33 C 0.1,0.39 0.06,0.45 0.02,0.45 '
    + 'C -0.03,0.45 -0.045,0.4 -0.046,0.35 Z M 0.056,-0.09 V 0.05 C 0.056,0.12 0.06,0.18 0.09,0.25 '
    + 'C 0.2,0.16 0.31,0.05 0.31,-0.1 C 0.31,-0.18 0.28,-0.25 0.21,-0.25 C 0.13,-0.25 0.09,-0.17 0.056,-0.09 Z',
}];

/** The outline of a note's accidental (1 sharp, 2 flat) and where its origin goes; fill it even-odd. */
export function accidental(kind: number): { x: number; d: string } | null {
  return ACCIDENTALS[kind] ?? null;
}

/**
 * A slur, or the curve over a note held into the next measure, printed there
 * again: jianpu-ly writes that as a slur too, so both are LilyPond's Slur. It
 * runs from above the middle of one digit to above the middle of another.
 */
export const TIE_X = 0.62;
export const TIE_STROKE = 0.08;
const TIE_HALF_THICKNESS = 0.06;
/** Height of its ends, by the octave dots above the digits. */
const TIE_Y = [-1.56, -2.06, -3.06];
/** How far a slur stays above what it runs over, and the steps it is raised in until it does. */
const SLUR_CLEAR = 0.25;
const SLUR_STEP = 0.5;
/** From the middle of a slur's line, where `yAt` is, to its outer edge. */
export const SLUR_OUTER = 0.085;
/** Between a slur and the baseline of a tempo mark over it. */
export const SLUR_TO_TEMPO = 0.31;

/**
 * The outline of a tie `width` long that starts at x = 0, and its highest
 * point. Flatter the shorter it is, by lily/bezier-bow.cc with Slur's
 * `height-limit` 2.0 and `ratio` 0.25; the indent of its control points is
 * fitted to the PDF. `scale` px to a staff space:
 * the outline is in px, `top` in staff spaces.
 *
 * @param octave Octave dots of the notes (see NoteInfo), above when positive.
 * @param under Points it has to clear, in staff spaces like `yAt`, its height above x.
 */
export function tieShape(width: number, octave: number, scale: number, under: Array<{ x: number; y: number }> = []):
    { d: string; top: number; yAt: (x: number) => number } {
  const height = 4 / Math.PI * Math.atan(Math.PI * width * 0.25 / 4);
  const indent = width * 0.3218 / (1 + 0.0795 * width);
  const p = (x: number, y: number) => `${x * scale},${y * scale}`;
  // How far the curve is above its ends at x: x(t) only grows, so t is found by halving.
  const rise = (x: number) => {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 20; i++) {
      const t = (lo + hi) / 2;
      const at = 3 * (1 - t) * t * ((1 - t) * indent + t * (width - indent)) + t * t * t * width;
      if (at < x) lo = t; else hi = t;
    }
    return 3 * lo * (1 - lo) * height;
  };
  const start = TIE_Y[Math.max(0, Math.min(2, octave))];
  const lift = Math.max(0, ...under.map((o) => start - rise(o.x) - (o.y - SLUR_CLEAR)));
  const ends = start - Math.ceil(lift / SLUR_STEP) * SLUR_STEP;
  const outer = ends - height - TIE_HALF_THICKNESS;
  const inner = ends - height + TIE_HALF_THICKNESS;
  return {
    d: `M ${p(0, ends)} C ${p(indent, outer)} ${p(width - indent, outer)} ${p(width, ends)} `
      + `C ${p(width - indent, inner)} ${p(indent, inner)} ${p(0, ends)} Z`,
    top: ends - 0.75 * (height + TIE_HALF_THICKNESS) - TIE_STROKE / 2,
    yAt: (x) => ends - rise(Math.max(0, Math.min(width, x))),
  };
}

/**
 * A tuplet's bracket: how far it reaches out before its first head and after
 * its last, how long its hooks are, and the gap its number stands in, from the
 * bracket's middle; `size` and `baseline` (below the bracket) are the number's;
 * `toTempo`: how far above it the baseline of a tempo mark over it is.
 */
export const TUPLET = { overhang: 0.2, hook: 0.7, gapLeft: 0.88, gapRight: 1.08, size: 1.75, baseline: 0.6, toTempo: 1.12 };

/**
 * Marks above a note, by LilyPond's names, as outlines of our own (text would
 * count for a whole line's height in getBBox()): filled, or stroked `stroke`
 * thick. `depth` and `height` are what they reach below and above y = 0,
 * `half` half their width, `pad` the room below them. `slur`: whether a slur
 * goes over them, always or, `around`, where they fit under it.
 */
export const MARKS: { [name: string]: { d: string; stroke: number; half: number; depth: number; height: number;
                                        pad: number; slur: 'over' | 'around' | 'under' } } = {
  tenuto: { d: 'M -0.52,0 H 0.52', stroke: 0.16, half: 0.6, depth: 0.08, height: 0.08, pad: 0.2, slur: 'over' },
  staccatissimo: { d: 'M -0.204,-0.85 C -0.204,-1.05 0.204,-1.05 0.204,-0.85 L 0.05,0 Q 0,0.1 -0.05,0 Z', stroke: 0,
                   half: 0.2, depth: 0.052, height: 1, pad: 0.2, slur: 'over' },
  accent: { d: 'M -0.69,-0.36 L 0.69,0 L -0.69,0.36', stroke: 0.12, half: 0.75, depth: 0.42, height: 0.42, pad: 0.2, slur: 'around' },
  trill: { d: 'M -0.42,-2.05 L -0.82,-0.55 C -0.92,-0.1 -0.6,-0.02 -0.22,-0.35 M -1.18,-1.4 H -0.05 '
             + 'M 0.02,-1.25 Q 0.2,-1.45 0.32,-1.3 L 0,-0.07 M 0.22,-0.85 C 0.42,-1.35 0.78,-1.55 1,-1.25', stroke: 0.22,
           half: 1.2, depth: 0.044, height: 2.16, pad: 0.2, slur: 'under' },
  fermata: { d: 'M -1.328,0.07 C -1.328,-1.96 1.328,-1.96 1.328,0.07 H 1.25 C 1.1,-1.58 -1.1,-1.58 -1.25,0.07 Z '
               + 'M -0.2,-0.13 a 0.2,0.2 0 1 0 0.4,0 a 0.2,0.2 0 1 0 -0.4,0 Z', stroke: 0,
             half: 1.33, depth: 0.076, height: 1.452, pad: 0.4, slur: 'around' },
};

/** Between the top of a mark and the baseline of a tempo mark over it. */
export const MARK_TO_TEMPO = 0.46;

/** Where marks stacked up from `base` have their y = 0, and the top of the pile. */
export function stackMarks(names: string[], base: number): { ys: number[]; top: number } {
  let top = base;
  const ys = names.map((name) => {
    const { depth, height, pad } = MARKS[name];
    const y = top - pad - depth;
    top = y - height;
    return y;
  });
  return { ys, top };
}

/** What marks on a digit with `octave` dots above it stack up from. */
export function marksBase(octave: number): number {
  return octave > 0 ? dotsTop(octave) : -1.06;
}

/** The top of what a digit has above it: its octave dots and `marks`. */
export function headTop(octave: number, marks: string[]): number {
  return marks.length ? stackMarks(marks, marksBase(octave)).top : dotsTop(octave);
}

/** The top of the octave dots above a digit; 0, the digit's middle, when there are none. */
export function dotsTop(octave: number): number {
  const { y, diameter } = octaveDots(Math.max(0, octave));
  return Math.min(0, ...y.map((dot) => dot - diameter / 2));
}

/** How high a tuplet's bracket is over notes that reach up to `top` (see headTop()). */
export function tupletY(top: number): number {
  return Math.min(-2.19, top - 1.13);
}

/** Hairpin: how far either line is from the middle where it is open, and their thickness. */
export const HAIRPIN_HALF = 0.667;
export const HAIRPIN_STROKE = 0.1;
/** Room between what hangs from the notes and a dynamic below it (DynamicLineSpanner `padding`). */
export const DYNAMIC_PADDING = 0.6;
/** Dynamic marks: font size, ascent without and with an f in them, descent, and their baseline below the row's middle. */
export const DYNAMIC = { size: 2.45, ascent: 1.17, tallAscent: 1.85, descent: 0.5, baseline: 0.6 };
/** Between a hairpin and the dynamic mark at its end. */
export const HAIRPIN_MARK_GAP = 1;
/** Between a hairpin and a barline above it; and where it ends before one, from the barline (`to-barline`). */
export const HAIRPIN_BAR_PADDING = 0.46;
export const HAIRPIN_TO_BAR = 0.815;

/**
 * What stands before the first line, from the left edge of its staff: the time
 * signature, a digit for each figure stacked above and below the middle; after
 * it the first note, further when an accidental or a `|:` comes first. The key
 * is centred on that left edge, the metronome mark starts where the time
 * signature does, below the key.
 */
export const TIME = { x: 1, size: 4, after: 2, toAccidental: 1.3, toRepeat: 1, repeatToNote: 1.3, repeatToAccidental: 0.6 };
export const TEMPO = { size: 2.2, y: -2.48, text: 1.77, headX: 0.58, headY: -2.96, stemX: 1.1, stemTop: -5.62 };
/** A tempo inside the score, over digits rather than a time signature: its baseline, by the octave dots over them. */
export const TEMPO_OVER_DIGITS = [-1.59, -2.15, -3.15];
/** `below` and `above` are what a sign after the key's letter adds, by accidental(): it hangs lower, and is taller. */
export const KEY = { size: 2.773, y: -2.52, yOverTempo: -6.11, cap: 2, signGap: [0, 0.59, 0.74], signScale: 2,
                     below: [0, 1.9, 0.73], above: [0, 1.87, 1.06] };

/** A key caption (`1=C`, `6=Bb`) as its text and the accidental after it, as accidental() counts them. */
export function splitKey(caption: string): { text: string; sign: number } {
  const m = /^(.+?=\s*[A-G])([#\u266f]|b|\u266d)$/.exec(caption);
  return m ? { text: m[1], sign: /[#\u266f]/.test(m[2]) ? 1 : 2 } : { text: caption, sign: 0 };
}
