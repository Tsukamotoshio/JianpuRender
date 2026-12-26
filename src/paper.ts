/**
 * Fork (SumisoraOMR): the A4 page of the PDF, and which lines go on which page.
 *
 * All lengths are in staff spaces, read off the PDFs LilyPond makes of the
 * same scores (stage V3d): 12 between systems and 9 between the staves of one,
 * more where the ink needs it; in a part with lyrics the ink alone decides. A page that is not the last is filled to its bottom margin.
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

const MM = 72.27 / 25.4 / 5;   // a staff space is 5 pt
export const PAGE_HEIGHT = 297 * MM;
export const PAGE_MARGIN = 10 * MM;
/** Between two pages on screen. */
export const PAGE_GAP = 3;
/** Baselines of the title and the composer, and of a composer without a title. */
export const TITLE_Y = 6.2;
export const COMPOSER_Y = 9.24;
export const COMPOSER_ALONE_Y = 5.7;
/** Baseline of the page number, from the second page on. */
export const PAGE_NUMBER_Y = 4.39;
export const STAFF_PITCH = 9;
const SYSTEM_PITCH = 12;
const PADDING = 1;
const BOTTOM = PAGE_HEIGHT - 6 * MM;
/** How far LilyPond squeezes a page's systems together rather than turn the page. */
const SQUEEZE = 3.2;

/** Centre of the first staff on the first page: lower for each line of text that stands above it, `mark` more for a tall one. */
export function firstStaffY(title: boolean, composer: boolean, tempo: boolean, mark = 0): number {
  return (composer ? (title ? 18.4 : 14.7) : title ? 15.2 : 8.8) + (tempo ? 3.6 : 0) + mark;
}

/**
 * One system: its ink above (negative) and below its first staff's centre and
 * where its last staff's centre is. `lyrics`: some staff has lyrics
 * somewhere in the piece; `sung`: its last staff has some in this very system.
 */
export interface SystemBox { top: number; bottom: number; span: number; lyrics: boolean; sung: boolean }

/** Centre of the first staff of a system that opens a later page: below the page number. */
function pageTop(s: SystemBox): number {
  return Math.max(7.65, 4.85 - s.top);
}

/**
 * From one system's first staff to the next one's, nothing stretched.
 *
 * With lyrics LilyPond goes by the outlines and keeps 5 between them, whether
 * or not this line is sung. An outline is not a box: what rises above the bar
 * numbers (3 above the centre) hardly ever meets what hangs lowest, and the
 * box of a line of text is about 1 taller than its letters. Nor do octave dots
 * hang wide enough to push the next line down. Fitted to the
 * corpus, within about 1 per line.
 */
function pitch(a: SystemBox, b: SystemBox): number {
  const usual = a.lyrics ? (a.sung ? a.bottom + 6.53 : Math.max(9.45, a.bottom + 6.7)) : a.span + SYSTEM_PITCH;
  return Math.max(usual, a.bottom - b.top + PADDING);
}

/**
 * @param systems In order.
 * @param first Centre of the first one's first staff.
 * @return Per system its page and its first staff's centre, from the top of that page.
 */
export function paginate(systems: SystemBox[], first: number): Array<{ page: number; y: number }> {
  const out: Array<{ page: number; y: number }> = [];
  let start = 0;
  const finish = (end: number, last: boolean) => {
    const n = end - start;
    const slack = BOTTOM - (out[end - 1].y + systems[end - 1].bottom);
    // The last page keeps its natural spacing, unless it has to be squeezed.
    if (n > 1 && (slack < 0 || !last)) for (let i = 1; i < n; i++) out[start + i].y += slack * i / (n - 1);
  };
  systems.forEach((s, i) => {
    if (i === 0) {
      out.push({ page: 0, y: first });
      return;
    }
    const y = out[i - 1].y + pitch(systems[i - 1], s);
    const page = out[i - 1].page;
    if (y + s.bottom <= BOTTOM + SQUEEZE) {
      out.push({ page, y });
      return;
    }
    finish(i, false);
    start = i;
    out.push({ page: page + 1, y: pageTop(s) });
  });
  if (systems.length) finish(systems.length, true);
  return out;
}
