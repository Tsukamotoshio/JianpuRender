/**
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

import * as test from 'tape';
import {
  PartBlock, commonShortestOf, durationSpace, lineForce, lineGrowth, measureColumns
} from '../src/system_spacing';

const SS = 10;   // one staff space, px
const close = (a: number, b: number) => Math.abs(a - b) < 1e-9;

/** A part's blocks from their lengths, back to back from the measure's start. */
function part(lengths: number[], min = 5, head = 1.223): PartBlock[] {
  let t = 0;
  return lengths.map((length) => {
    const b = { t, length, head, min };
    t += length;
    return b;
  });
}

test('durationSpace: 2.4 staff spaces for the shortest, 1.2 more per doubling, linear below', (t: test.Test) => {
  t.ok(close(durationSpace(0.5, 0.5), 2.4));
  t.ok(close(durationSpace(1, 0.5), 3.6));
  t.ok(close(durationSpace(2, 0.5), 4.8));
  t.ok(close(durationSpace(0.25, 0.5), 1.8));
  t.end();
});

test('commonShortestOf: the most frequent shortest per measure, the shorter on a tie, at most 3/16', (t: test.Test) => {
  t.equal(commonShortestOf([[1, 1], [0.5, 0.5, 1], [0.5, 1.5]]), 0.5);
  t.equal(commonShortestOf([[1, 1], [0.5, 1.5]]), 0.5);
  t.equal(commonShortestOf([[2], [2], [1, 1]]), 0.75);
  t.equal(commonShortestOf([[0, 1, 1]]), 0.75, 'a zero-length block is not counted');
  t.end();
});

test('measureColumns: one part is spaced note by note, as the single-part layout spaces it', (t: test.Test) => {
  const blocks = part([1, 0.5, 0.5, 2], 7, 0.8);
  const { times, springs } = measureColumns([blocks], 4, 0.5, SS);
  t.deepEqual(times, [0, 1, 1.5, 2]);
  blocks.forEach((b, i) => {
    const space = durationSpace(b.length, 0.5);
    t.ok(close(springs[i].ideal, (space - 1.2 + 0.8) * SS), `ideal ${i}`);
    t.ok(close(springs[i].k, Math.max(0.1, space - 1.2) * SS), `k ${i}`);
    t.equal(springs[i].min, 7, `min ${i}`);
  });
  t.end();
});

test('measureColumns: a column wherever any part starts; spaced by the shortest note sounding', (t: test.Test) => {
  // A: a quarter; B: two eighths. Both columns are spaced as eighths.
  const { times, springs } = measureColumns([part([1]), part([0.5, 0.5])], 1, 0.5, SS);
  t.deepEqual(times, [0, 0.5]);
  const eighth = (durationSpace(0.5, 0.5) - 1.2 + 1.223) * SS;
  t.ok(close(springs[0].ideal, eighth));
  t.ok(close(springs[1].ideal, eighth));
  t.end();
});

test('measureColumns: a gap covering part of the ruling note gets that fraction of its space', (t: test.Test) => {
  // A: dotted eighth + sixteenth; B: two eighths. Columns at 0, 0.5 and 0.75.
  const { times, springs } = measureColumns([part([0.75, 0.25]), part([0.5, 0.5])], 1, 0.25, SS);
  t.deepEqual(times, [0, 0.5, 0.75]);
  const space = durationSpace(0.5, 0.25);
  // At 0.5 the eighth starting in B rules, and the gap to 0.75 is half of it.
  t.ok(close(springs[1].ideal, (0.5 * space - 1.2 + 1.223) * SS), 'ideal');
  t.ok(close(springs[1].k, 0.5 * Math.max(0.1, space - 1.2) * SS), 'k');
  // At 0.75 A's sixteenth starts: a whole sixteenth's space.
  t.ok(close(springs[2].ideal, (durationSpace(0.25, 0.25) - 1.2 + 1.223) * SS));
  t.end();
});

test('measureColumns: a block held over several columns pushes the last one out if it needs more room', (t: test.Test) => {
  // A: a whole note that needs 200 px (a long lyric, say); B: four quarters.
  const a: PartBlock[] = [{ t: 0, length: 4, head: 1.223, min: 200 }];
  const { springs } = measureColumns([a, part([1, 1, 1, 1])], 4, 1, SS);
  const room = springs.reduce((sum, s) => sum + Math.max(s.ideal, s.min), 0);
  t.ok(close(room, 200), `the four springs together are 200 px (${room})`);
  t.ok(springs[3].min > springs[3].ideal, 'the last one took the difference');
  const { springs: roomy } = measureColumns([[{ t: 0, length: 4, head: 1.223, min: 10 }], part([1, 1, 1, 1])],
                                            4, 1, SS);
  t.ok(roomy.every((s) => s.min <= s.ideal), 'one that fits pushes nothing');
  t.end();
});

test('lineForce: the force that grows the line by what it needs', (t: test.Test) => {
  const measures = [[{ ideal: 30, min: 10, k: 12 }, { ideal: 20, min: 25, k: 8 }], [{ ideal: 40, min: 10, k: 20 }]];
  t.equal(lineForce(measures, 0, 4.5, 1), 0, 'nothing needed');
  t.equal(lineForce(measures, -5, 4.5, 1), 0, 'already too long');
  const f = lineForce(measures, 60, 4.5, 1);
  t.ok(Math.abs(lineGrowth(measures, f, 4.5, 1) - 60) < 1e-6, `grows by 60 (force ${f})`);
  // The spring held at its minimum (25 > 20) only starts to grow once 20 + f * 8 > 25.
  t.ok(close(lineGrowth([[{ ideal: 20, min: 25, k: 8 }]], 0.5, 0, 0), 0));
  t.ok(close(lineGrowth([[{ ideal: 20, min: 25, k: 8 }]], 1, 0, 0), 3));
  t.end();
});
