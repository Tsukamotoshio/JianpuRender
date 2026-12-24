/**
 * Unit tests for repeats.ts (stage 6.2d of the SumisoraOMR jianpu graphical editor).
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
import { barShape, RepeatIndex } from '../src/repeats';

test('repeat barlines: pieces in reading order', (t) => {
  const kinds = (bar: 'end' | 'start' | 'both') => barShape(bar, 10, 1).pieces
    .map((p) => (p.kind === 'dots' ? ':' : p.width > 1 ? 'I' : '|')).join('');
  t.equal(kinds('end'), ':|I');
  t.equal(kinds('start'), 'I|:');
  t.equal(kinds('both'), ':|I|:');
  t.end();
});

test('repeat barlines: pieces fill the width without overlapping', (t) => {
  for (const bar of ['end', 'start', 'both'] as const) {
    const { pieces, width } = barShape(bar, 10, 1);
    let right = 0;
    for (const p of pieces) {
      t.ok(p.x - p.width / 2 >= right - 1e-9, `${bar}: ${p.kind} starts after the piece before`);
      right = p.x + p.width / 2;
    }
    t.ok(Math.abs(right - width) < 1e-9, `${bar}: the last piece ends at the width`);
  }
  t.end();
});

test('repeat barlines: a bracket ends at the thin line before and starts after the thick one', (t) => {
  const both = barShape('both', 10, 1);
  t.equal(both.closeAt, both.pieces[1].x);
  t.equal(both.openAt, both.pieces[3].x);
  const end = barShape('end', 10, 1);
  t.equal(end.openAt, end.width);
  t.end();
});

test('repeat index: the barline between two measures', (t) => {
  const index = new RepeatIndex({ starts: [0, 2, 4], ends: [1, 4] });
  t.equal(index.between(0), null);
  t.equal(index.between(1), 'both');
  t.equal(index.between(3), 'start');
  t.equal(index.between(4), 'end');
  t.end();
});

test('repeat index: measures cut in mid-bar are not counted as bars', (t) => {
  const index = new RepeatIndex({ joined: [2, 6] });
  t.deepEqual([2, 3, 6, 7].map((m) => index.joinedBefore(m)), [0, 1, 1, 2]);
  t.end();
});

test('repeat index: a score without repeats', (t) => {
  const index = new RepeatIndex();
  t.equal(index.between(0), null);
  t.equal(index.joinedBefore(9), 0);
  t.deepEqual(index.voltas, []);
  t.end();
});
