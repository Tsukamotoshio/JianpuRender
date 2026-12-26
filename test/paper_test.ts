/**
 * Unit tests for paper.ts (stage V3d of the SumisoraOMR jianpu graphical editor).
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

import * as test from 'tape';
import { firstStaffY, PAGE_HEIGHT, paginate, SystemBox } from '../src/paper';

const plain: SystemBox = { top: -3, bottom: 1.9, span: 0, lyrics: false, sung: false };
const systems = (n: number, box: Partial<SystemBox> = {}) => Array.from({ length: n }, () => ({ ...plain, ...box }));
const perPage = (boxes: SystemBox[], first: number) => {
  const counts: number[] = [];
  paginate(boxes, first).forEach(({ page }) => { counts[page] = (counts[page] || 0) + 1; });
  return counts;
};

test('paper: as many lines on a page as LilyPond puts there', (t) => {
  // George Winston's Canon and Bakamitai, as LilyPond pages them by itself
  t.deepEqual(perPage(systems(33), firstStaffY(true, false, true)), [13, 14, 6]);
  t.deepEqual(perPage(systems(18, { lyrics: true }), firstStaffY(true, true, false)), [16, 2]);
  t.end();
});

test('paper: a full page reaches the bottom margin, the last keeps its spacing', (t) => {
  const boxes = systems(20);
  const placed = paginate(boxes, firstStaffY(true, false, false));
  const last = placed.map((s) => s.page).lastIndexOf(0);
  t.ok(Math.abs(placed[last].y + plain.bottom - (PAGE_HEIGHT - 6 * 72.27 / 25.4 / 5)) < 1e-6);
  t.ok(Math.abs(placed[last + 2].y - placed[last + 1].y - 12) < 1e-9);
  t.end();
});

test('paper: nothing sticks out of a page, and lines stay in order', (t) => {
  for (const box of [{}, { lyrics: true, sung: true, bottom: 7.6 }, { bottom: 29, span: 27 }]) {
    let before = { page: 0, y: -Infinity };
    for (const s of paginate(systems(60, box), firstStaffY(true, true, true))) {
      t.ok(s.page > before.page || s.y > before.y);
      t.ok(s.y + (box.bottom ?? plain.bottom) <= PAGE_HEIGHT);
      before = s;
    }
  }
  t.end();
});

test('paper: a system taller than a page gets one of its own; nothing to place gives nothing', (t) => {
  t.deepEqual(perPage(systems(3, { bottom: 200, span: 198 }), 10), [1, 1, 1]);
  t.deepEqual(paginate([], 10), []);
  t.end();
});

test('paper: the music starts lower for each line of the title block', (t) => {
  const y = [[false, false], [false, true], [true, false], [true, true]].map(([title, composer]) => firstStaffY(title, composer, false));
  t.deepEqual(y, [8.8, 14.7, 15.2, 18.4]);
  t.end();
});
