/**
 * Fork (SumisoraOMR): the shapes of repeat barlines, and what is printed at
 * each measure boundary of a score with repeats.
 *
 * Proportions and rules are read off LilyPond's output for the same score
 * (stage 6.2d). Lines keep the ratios of the renderer's 1 px barline, as its
 * final barline does (thick 3.16, gap 1.6); the dots are sized in staff
 * spaces, or they would vanish beside the digits.
 *
 * @license
 * Copyright 2025 flufy3d. All Rights Reserved.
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
import { RepeatMarks } from './jianpu_info';

/** A repeat barline: `:|.`, `.|:`, or both at once (`:|.|:`). */
export type RepeatBar = 'end' | 'start' | 'both';

/** One piece of a barline: a vertical line or a pair of dots, `x` its centre from the glyph's left edge. */
export interface BarPiece { kind: 'line' | 'dots'; x: number; width: number }

/** A repeat barline laid out from its left edge, and where volta brackets meet it. */
export interface BarShape {
  pieces: BarPiece[];
  width: number;
  /** Where a bracket that ends at this barline in mid-line ends. */
  closeAt: number;
  /** Where a bracket that starts at this barline starts. */
  openAt: number;
}

/** Diameter of a repeat dot, and the gap between the dots and the thin line, in staff spaces. */
export const REPEAT_DOT = 0.448;
export const REPEAT_DOT_GAP = 0.3;
const THICK = 3.16;
const GAP = 1.6;

/**
 * @param bar Which barline.
 * @param staffSpace LilyPond's staff space, in px.
 * @param stroke Width of an ordinary barline, in px.
 */
export function barShape(bar: RepeatBar, staffSpace: number, stroke: number): BarShape {
  const pieces: BarPiece[] = [];
  let x = 0;
  const put = (kind: BarPiece['kind'], width: number, before: number) => {
    x += before;
    pieces.push({ kind, x: x + width / 2, width });
    x += width;
    return pieces[pieces.length - 1].x;
  };
  const dot = REPEAT_DOT * staffSpace;
  const dotGap = REPEAT_DOT_GAP * staffSpace;
  let closeAt = 0;
  if (bar !== 'start') {
    put('dots', dot, 0);
    closeAt = put('line', stroke, dotGap);
  }
  put('line', THICK * stroke, bar === 'start' ? 0 : GAP * stroke);
  let openAt = x;
  if (bar !== 'end') {
    openAt = put('line', stroke, GAP * stroke);
    put('dots', dot, dotGap);
  }
  return { pieces, width: x, closeAt, openAt };
}

/** Quick lookups into a score's RepeatMarks, by 0-based measure. */
export class RepeatIndex {
  private starts: Set<number>;
  private ends: Set<number>;
  private joined: Set<number>;
  readonly voltas: Array<{ label: string; first: number; last: number }>;

  constructor(marks?: RepeatMarks) {
    this.starts = new Set(marks?.starts);
    this.ends = new Set(marks?.ends);
    this.joined = new Set(marks?.joined);
    this.voltas = marks?.voltas ?? [];
  }

  startsAt(measure: number): boolean { return this.starts.has(measure); }
  endsAt(measure: number): boolean { return this.ends.has(measure); }
  /** Whether `measure` stops short of a barline: the measure after it completes the same bar. */
  joinsNext(measure: number): boolean { return this.joined.has(measure); }

  /** How many barlines LilyPond does not count before `measure` (see joinsNext). */
  joinedBefore(measure: number): number {
    return Array.from(this.joined).filter((m) => m < measure).length;
  }

  /** The repeat barline between `measure` and the next one when both are on a line, or null for an ordinary one. */
  between(measure: number): RepeatBar | null {
    if (this.endsAt(measure)) return this.startsAt(measure + 1) ? 'both' : 'end';
    return this.startsAt(measure + 1) ? 'start' : null;
  }
}
