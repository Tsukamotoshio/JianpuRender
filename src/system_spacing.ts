/**
 * Fork (SumisoraOMR): the arithmetic of LilyPond's horizontal spacing, as
 * the wrapped layout uses it -- for one part, and for several parts sharing
 * one set of columns. No drawing here: lengths are in quarter notes, widths
 * in px. Rules and default values are read from LilyPond's source; no
 * LilyPond code is copied.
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

/** A spring between two columns: the room it would like, the least it can have, how readily it stretches. */
export interface Spring {
  ideal: number;
  min: number;
  k: number;
}

/**
 * LilyPond's `get_duration_space` (lily/spacing-options.cc) in staff spaces:
 * (shortest-duration-space 2.0 + log2(duration / common shortest)) *
 * spacing-increment 1.2, linear below the shortest.
 */
export function durationSpace(length: number, shortest: number): number {
  const ratio = length / shortest;
  return (ratio < 1 ? 2.0 + ratio - 1 : 2.0 + Math.log2(ratio)) * 1.2;
}

/**
 * LilyPond's common shortest duration (`calc-common-shortest-duration` in
 * lily/spacing-spanner.cc): the shortest note starting in each measure,
 * taken over the measures, the most frequent one -- the shorter on a tie --
 * and never longer than `base-shortest-duration`, 3/16 of a whole note.
 * @param measures For each measure, the lengths of what starts in it, in any order.
 */
export function commonShortestOf(measures: number[][]): number {
  const counts = new Map<number, number>();
  for (const lengths of measures) {
    let shortest = Infinity;
    for (const length of lengths) {
      if (length > 1e-9) shortest = Math.min(shortest, length);
    }
    if (shortest !== Infinity) {
      const d = Math.round(shortest * 1e6) / 1e6;
      counts.set(d, (counts.get(d) ?? 0) + 1);
    }
  }
  let best = Infinity;
  let bestCount = 0;
  counts.forEach((count, d) => {
    if (count > bestCount || (count === bestCount && d < best)) {
      best = d;
      bestCount = count;
    }
  });
  return Math.min(0.75, best);
}

/** How much a spring has grown under force `f` (lily/spring.cc): it never gets shorter than its minimum. */
export function springGrowth(s: Spring, f: number): number {
  return Math.max(s.min, s.ideal + f * s.k) - Math.max(s.min, s.ideal);
}

/**
 * How much a line grows under force `f`: its measures' springs, and the
 * room after each of its `bars` inner barlines, which stretches by
 * `barSpring` per unit of force.
 */
export function lineGrowth(measures: Spring[][], f: number, barSpring: number, bars: number): number {
  return measures.reduce(
    (sum, springs) => springs.reduce((s2, s) => s2 + springGrowth(s, f), sum), f * barSpring * bars);
}

/**
 * The force that makes a line grow by `need` (lily/simple-spacer.cc: one
 * force for the whole line), found by halving -- what the springs grow by
 * rises with it, though not linearly once a spring that was held at its
 * minimum starts to grow. 0 when the line needs no stretching, or cannot be
 * stretched that far.
 */
export function lineForce(measures: Spring[][], need: number, barSpring: number, bars: number): number {
  const stretchBy = (f: number) => lineGrowth(measures, f, barSpring, bars);
  if (!(need > 0) || !(stretchBy(1e6) > need)) return 0;
  let lo = 0;
  let hi = 1;
  while (stretchBy(hi) < need) hi *= 2;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (stretchBy(mid) < need) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** What one part has in a measure: a block (note, rest or dash) starting at `t`, measured from the measure's start. */
export interface PartBlock {
  t: number;
  length: number;
  /** The width LilyPond takes its head to be, in staff spaces. */
  head: number;
  /** The least room it needs before whatever follows it in its part, in px. */
  min: number;
}

/** A measure's columns: every time something starts in some part, and the spring from each to the next. */
export interface MeasureColumns {
  /** Column times, from the measure's start, ascending; the first is 0. */
  times: number[];
  /** springs[i] runs from column i to column i + 1, or to the measure's end for the last. */
  springs: Spring[];
}

/**
 * Lays out one measure of several parts on shared columns, as LilyPond
 * spaces a system: a column wherever a note starts in any part, and between
 * two columns a spring for the shortest note sounding at the left one
 * (lily/spacing-basic.cc, `note_spacing`) -- its duration space, times the
 * fraction of that note the gap covers, both in length and in how readily
 * it stretches. As in the single-part layout, the canonical head (1.2 staff
 * spaces) is replaced by the widest head starting there. A block holds its
 * part apart from the next column at least by its own `min`; one held over
 * several columns pushes the last of them out if they leave it too little.
 * With one part every column is one block and every fraction 1, and this is
 * the single-part spacing exactly.
 * @param parts Each part's blocks in the measure, in order.
 * @param length The measure's length: its longest part's.
 * @param shortest The score's common shortest duration (commonShortestOf).
 * @param staffSpace One staff space, in px.
 */
export function measureColumns(
  parts: PartBlock[][], length: number, shortest: number, staffSpace: number
): MeasureColumns {
  const eps = 1e-6;
  const times: number[] = [];
  for (const blocks of parts) {
    for (const b of blocks) {
      if (!times.some((t) => Math.abs(t - b.t) < eps)) times.push(b.t);
    }
  }
  times.sort((a, b) => a - b);
  const at = (t: number) => {
    const i = times.findIndex((c) => c > t - eps);
    return i < 0 ? times.length : i;
  };
  const springs: Spring[] = times.map((t, i) => {
    const delta = (i + 1 < times.length ? times[i + 1] : length) - t;
    let playing = Infinity;
    let head = 0;
    for (const blocks of parts) {
      for (const b of blocks) {
        if (b.length > 1e-9 && b.t < t + eps && b.t + b.length > t + eps) playing = Math.min(playing, b.length);
        if (Math.abs(b.t - t) < eps) head = Math.max(head, b.head);
      }
    }
    if (playing === Infinity) playing = delta > 1e-9 ? delta : shortest;
    const fraction = delta > 1e-9 ? delta / playing : 1;
    const space = durationSpace(playing, shortest);
    return {
      ideal: (fraction * space - 1.2 + head) * staffSpace,
      min: 0,
      k: fraction * Math.max(0.1, space - 1.2) * staffSpace,
    };
  });
  // Each block's own room: on its one spring when it ends at the next column,
  // or -- held over several -- by pushing out the last of them.
  const spans: Array<{ from: number; to: number; min: number }> = [];
  for (const blocks of parts) {
    for (const b of blocks) {
      const from = at(b.t);
      const to = Math.max(from + 1, at(b.t + b.length));
      if (to === from + 1) springs[from].min = Math.max(springs[from].min, b.min);
      else spans.push({ from, to, min: b.min });
    }
  }
  for (const span of spans) {
    const room = springs.slice(span.from, span.to).reduce((sum, s) => sum + Math.max(s.ideal, s.min), 0);
    if (room < span.min) {
      const last = springs[span.to - 1];
      last.min = Math.max(last.ideal, last.min) + span.min - room;
    }
  }
  return { times, springs };
}
