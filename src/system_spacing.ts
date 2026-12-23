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
  /** Held at least this long by the lyrics of the line it is on now (see spaceSyllables); recomputed with the line. */
  held?: number;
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

/** How long a spring is under force `f` (lily/spring.cc): never shorter than its minimum, or than it is held. */
function springLength(s: Spring, f: number): number {
  return Math.max(s.min, s.held ?? 0, s.ideal + f * s.k);
}

/** How much a spring has grown under force `f` from the length it was drawn at -- unforced, and not held by lyrics. */
export function springGrowth(s: Spring, f: number): number {
  return springLength(s, f) - Math.max(s.min, s.ideal);
}

/** A syllable, as the spacing sees it: how far its text reaches on either side of the column its note is on. */
export interface Syllable {
  /** The spring that starts at its column, in its measure. */
  at: number;
  /** Its part and verse: only syllables of one lane follow each other. */
  lane: string;
  left: number;
  right: number;
  /** Like `left`, with the verse number before it if it has one: what must stay inside the line's left edge. */
  reach: number;
  /** Joined to the next syllable by a hyphen. */
  hyphen: boolean;
}

/** A measure on a line, as spaceSyllables takes it. */
export interface SungMeasure {
  springs: Spring[];
  /** The fixed room from the end of its last spring to the next measure's first column: the barline and what follows. */
  after: number;
  syllables: Syllable[];
}

/** Holds `springs` out so that together they are at least `need` long: all under one force, as LilyPond's rods do. */
function holdApart(springs: Spring[], need: number): void {
  const total = (f: number) => springs.reduce((sum, s) => sum + springLength(s, f), 0);
  if (!springs.length || total(0) >= need) return;
  let lo = 0;
  let hi = 1;
  while (total(hi) < need) hi *= 2;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (total(mid) < need) lo = mid; else hi = mid;
  }
  for (const s of springs) s.held = springLength(s, hi);
}

/**
 * Makes room for the lyrics of one line, as LilyPond does: a syllable and
 * the next one of its verse stay `wordGap` apart, or `hyphenGap` when a
 * hyphen joins them (LyricSpace and LyricHyphen `minimum-distance`, rods in
 * lily/lyric-hyphen.cc), however many notes without one lie between and
 * whether or not a barline does -- a syllable may reach under both. The last
 * one of each verse stays left of the line's closing barline, the first one
 * right of the line's left edge (PaperColumn `keep-inside-line`). Sets `held` on
 * the line's springs, from scratch each time.
 * @param edge How far left of the line's first column a syllable may reach.
 * @returns How far the whole line must move right because a syllable of its
 *     first column reaches further: nothing before that column can stretch.
 */
export function spaceSyllables(
  measures: SungMeasure[], edge: number, wordGap: number, hyphenGap: number
): number {
  for (const m of measures) for (const s of m.springs) s.held = undefined;
  const lanes = new Map<string, Array<{ i: number; syllable: Syllable }>>();
  measures.forEach((m, i) => {
    for (const syllable of m.syllables) {
      const lane = lanes.get(syllable.lane);
      if (lane) lane.push({ i, syllable }); else lanes.set(syllable.lane, [{ i, syllable }]);
    }
  });
  // The springs, and the fixed room, from one column to a later one (or to the end of a measure).
  const between = (i: number, at: number, j: number, to: number) => {
    const springs: Spring[] = [];
    let fixed = 0;
    for (let n = i; n <= j; n++) {
      const all = measures[n].springs;
      springs.push(...all.slice(n === i ? at : 0, n === j ? to : all.length));
      if (n < j) fixed += measures[n].after;
    }
    return { springs, fixed };
  };
  let lead = 0;
  lanes.forEach((lane) => {
    const first = lane[0];
    const before = between(0, 0, first.i, first.syllable.at);
    if (before.springs.length) holdApart(before.springs, first.syllable.reach - edge - before.fixed);
    else lead = Math.max(lead, first.syllable.reach - edge);
    lane.forEach(({ i, syllable }, n) => {
      const next = lane[n + 1];
      const j = next ? next.i : measures.length - 1;
      const { springs, fixed } = between(i, syllable.at, j, next ? next.syllable.at : measures[j].springs.length);
      const need = syllable.right + (next ? next.syllable.left + (syllable.hyphen ? hyphenGap : wordGap) : 0);
      holdApart(springs, need - fixed);
    });
  });
  return lead;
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
