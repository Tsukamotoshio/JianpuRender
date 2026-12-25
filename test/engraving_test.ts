/**
 * Unit tests for engraving.ts (stage V4b of the SumisoraOMR jianpu graphical editor).
 * Positions are LilyPond's, read off its PDFs.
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
import {
  accidental, dotsTop, headTop, marksBase, octaveDots, splitKey, stackMarks, tieShape, tupletY, underlineY,
} from '../src/engraving';

const near = (a: number, b: number) => Math.abs(a - b) < 0.02;

test('engraving: octave dots clear the underlines of their beam group', (t) => {
  t.deepEqual(octaveDots(0).y, []);
  t.ok(near(octaveDots(-1).y[0], 1.2));
  for (const [lines, y] of [[1, 1.45], [2, 1.95], [3, 2.45]]) t.ok(near(octaveDots(-1, lines).y[0], y), `${lines} lines`);
  for (let octave = 1; octave <= 5; octave++) {
    for (const lines of [0, 1, 2, 3, 4]) {
      const { y, diameter } = octaveDots(-octave, lines);
      t.equal(y.length, octave, 'a dot for every octave');
      t.ok(!lines || y[0] - diameter / 2 > underlineY(lines), 'below the last underline');
      t.ok(y.every((v, i) => i === 0 || v - y[i - 1] > diameter), 'apart from each other');
    }
    t.ok(octaveDots(octave).y.every((v, i, all) => v < -1 && (i === 0 || v < all[i - 1])), 'above, going up');
  }
  t.end();
});

test('engraving: a tie is as high as LilyPond draws it, and above the dots', (t) => {
  // half the outline's thickness is 0.06, the peak of the curve 3/4 of its control points' height
  const top = (width: number, octave: number) => -tieShape(width, octave, 1).top - 0.04;
  t.ok(near(top(4.02, 0), 1.56 + 0.75 * 0.91));
  t.ok(near(top(9.88, 0), 1.56 + 0.75 * 1.454));
  t.ok(near(top(4.02, 1) - top(4.02, 0), 0.5));
  t.ok(near(top(4.02, 3) - top(4.02, 0), 1.5));
  t.equal(top(4.02, -2), top(4.02, 0), 'dots below do not lift it');
  t.equal(tieShape(4, 0, 10).top, tieShape(4, 0, 1).top, 'in staff spaces at any scale');
  t.ok(tieShape(4, 0, 10).d.startsWith('M 0,-15.6'), 'the outline is scaled');
  t.end();
});

test('engraving: a slur is raised over what is in its way, as in the PDF', (t) => {
  // y of the ends, from the outline's first point
  const ends = (width: number, octave: number, under: Array<{ x: number; y: number }>) => (
    Number(/^M 0,(\S+)/.exec(tieShape(width, octave, 1, under).d)![1]));
  t.ok(near(ends(5.85, 0, [{ x: 2.93, y: dotsTop(1) }]), -1.56), 'one dot fits under it');
  t.ok(near(ends(5.85, 0, [{ x: 2.93, y: dotsTop(2) }]), -2.06), 'two do not');
  t.ok(near(ends(4.86, 0, [{ x: 0, y: tupletY(0) }, { x: 4.86, y: tupletY(0) }]), -2.56), 'over a tuplet');
  const { yAt, top } = tieShape(8, 0, 1);
  t.ok(near(yAt(0), -1.56) && near(yAt(8), -1.56) && yAt(4) > top && yAt(4) - top < 0.15 && near(yAt(2), yAt(6)), 'its height at x');
  t.end();
});

test('engraving: a tuplet bracket clears the octave dots, at the heights of the PDF', (t) => {
  for (const [octave, y] of [[-1, -2.19], [0, -2.19], [1, -2.79], [2, -3.48]]) t.ok(near(tupletY(headTop(octave, [])), y), `${octave} octaves`);
  t.end();
});

test('engraving: marks stack up from the digit or its octave dots, as in the PDF', (t) => {
  const ys = (octave: number, ...names: string[]) => stackMarks(names, marksBase(octave)).ys;
  t.ok(near(ys(0, 'accent')[0], -1.68) && near(ys(0, 'fermata')[0], -1.536) && near(ys(0, 'trill')[0], -1.304));
  t.ok(near(ys(1, 'accent')[0] - ys(0, 'accent')[0], dotsTop(1) + 1.06), 'above the dot');
  t.ok(near(ys(-1, 'accent')[0], ys(0, 'accent')[0]), 'dots below do not lift them');
  const [tenuto, wedge] = ys(0, 'tenuto', 'staccatissimo');
  t.ok(near(tenuto, -1.34) && near(wedge, -1.672), 'one above the other');
  t.ok(near(tupletY(headTop(0, ['staccatissimo'])), -1.312 - 1 - 1.13), 'a tuplet bracket clears them');
  t.end();
});

test('engraving: signs for sharp and flat only', (t) => {
  t.equal(accidental(0), null);
  t.ok(accidental(1) && accidental(2));
  t.equal(accidental(3), null);
  t.end();
});

test('engraving: a key caption and the sign after its letter', (t) => {
  t.deepEqual(splitKey('1=C'), { text: '1=C', sign: 0 });
  t.deepEqual(splitKey('6=Bb'), { text: '6=B', sign: 2 });
  t.deepEqual(splitKey('1=F#'), { text: '1=F', sign: 1 });
  t.deepEqual(splitKey('1=E\u266d'), { text: '1=E', sign: 2 });
  t.deepEqual(splitKey('b'), { text: 'b', sign: 0 }, 'anything else is left as it is');
  t.end();
});
