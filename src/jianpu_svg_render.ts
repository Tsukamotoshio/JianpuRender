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
 * =============================================================================
 */

import {
  COMPOSER_ALONE_Y, COMPOSER_Y, PAGE_GAP, PAGE_HEIGHT, PAGE_MARGIN, PAGE_NUMBER_Y, STAFF_PITCH, SystemBox, TITLE_Y, firstStaffY, paginate,
} from './paper';
import {
  FINAL_BAR_WIDTH, ACCIDENTAL_Y, AUGMENTATION_DOT, BAR_HALF, BAR_WIDTH, DASH, DIGIT_BASELINE, DIGIT_WIDTH, DYNAMIC, DYNAMIC_PADDING,
  HAIRPIN_BAR_PADDING, HAIRPIN_HALF, HAIRPIN_MARK_GAP, HAIRPIN_STROKE, HAIRPIN_TO_BAR, KEY, MARKS, MARK_TO_TEMPO, SLUR_OUTER, SLUR_TO_TEMPO, TEMPO, TEMPO_OVER_DIGITS, THIN_LINE,
  TIE_STROKE, TIE_X, TIME, TUPLET, UNDERLINE_WIDTH, accidental, headTop, marksBase, octaveDots, splitKey, stackMarks, tieShape,
  tupletY, underlineY,
} from './engraving';
import {
  LINE_STROKE_WIDTH, COMPACT_SPACING_FACTOR, UNDERLINE_SPACING_FACTOR,
  OCTAVE_DOT_OFFSET_FACTOR, DOT_SIZE_FACTOR, AUGMENTATION_DASH_FACTOR,
  FONT_SIZE_MULTIPLIER, SMALL_FONT_SIZE_MULTIPLIER, DURATION_LINE_SCALES,
  DYNAMIC_Y_FACTOR, DYNAMIC_FONT_SIZE_MULTIPLIER,
  HAIRPIN_HEIGHT_FACTOR, HAIRPIN_GAP_FACTOR,
  LYRIC_OFFSET_FACTOR, WORD_GAP, HYPHEN_GAP, VERSE_PITCH, STANZA_PADDING, LYRIC_LINE_GAP, LYRIC_ASCENT,
  HANZI_ASCENT
} from './render_constants';

import { BarShape, RepeatBar, RepeatIndex, barShape } from './repeats';
import {
  SVGNS, drawSVGPath, drawSVGText, createSVGGroupChild, setBlinkAnimation,
  setStroke, highlightElement, resetElementHighlight, measureSVGTextWidth
} from './svg_tools';

import  {
  PATH_SCALE, ACCIDENTAL_TEXT, // Using text for accidentals
  barPath, underlinePath, augmentationDashPath, tiePath, dotPath,
  crescendoPath, decrescendoPath
} from './svg_paths';

import { printedBarNumber } from './bar_numbers';

import {
  PartBlock, Syllable, commonShortestOf, durationSpace, lineForce, lineGrowth, measureColumns,
  spaceSyllables, springGrowth
} from './system_spacing';

import {
  JianpuInfo, TimeSignatureInfo, NoteInfo, LyricInfo,
   DEFAULT_TIME_SIGNATURE
} from './jianpu_info';

import {
  JianpuBlock, JianpuNote
} from './jianpu_block';

import {
  JianpuModel
} from './jianpu_model';

import { PITCH_CLASS_NAMES } from './model_constants';

import {
  BeamGroup, beamLevelsBetweenConsecutiveBlocks, computeBeamGroups
} from './beam_grouping';


/**
 * Enumeration of different ways of horizontal score scrolling.
 */
export enum ScrollType {
  PAGE = 0, // Scroll page by page
  NOTE = 1, // Center each highlighted note
  BAR = 2   // Scroll to center the start of a measure when its first note is highlighted
}

/**
 * Configuration options for JianpuSVGRender.
 */
export interface JianpuSVGRenderConfig {
  /** Base vertical height in pixels for a standard note number (e.g., '1'). Controls overall scale. */
  noteHeight?: number;
  /** Horizontal spacing factor in COMPACT mode (multiple of note width). This factor determines the base gap *after* a note. */
  noteSpacingFactor?: number;
  /** Pixels per quarter note in PROPORTIONAL mode. 0 or undefined for COMPACT mode. */
  pixelsPerTimeStep?: number;
  /** Color for standard notes/symbols (RGB string or CSS color name). */
  noteColor?: string;
  /** Color for highlighted/active notes (RGB string or CSS color name). */
  activeNoteColor?: string;
  /** Default key signature (0-11) if not specified in JianpuInfo at time 0. */
  defaultKey?: number;
  /** Scroll behavior during playback. */
  scrollType?: ScrollType;
  /** Font family for rendering numbers and text. */
  fontFamily?: string;
  /** Fork: font family of the digits, rests included; fontFamily when not given. Must be loaded before drawing. */
  digitFontFamily?: string;
  /**
   * Fork: font family of the lettering LilyPond sets in its roman face -- key
   * and tempo marks, bar and page numbers, lyrics, volta numbers; fontFamily
   * when not given. Must be loaded before drawing.
   */
  textFontFamily?: string;
  /**
   * Fork: font family of the figures of the time signature, stacked while
   * wrapping: a music font whose digits are half an em tall. textFontFamily's
   * bold when not given. Must be loaded before drawing.
   */
  timeFontFamily?: string;
  /** Explicitly set the width of the SVG container */
  width?: number;
   /** Explicitly set the height of the SVG container */
  height?: number;
  /** Whether to draw the measure (bar) number centered above each measure-start bar line. Default false. */
  showBarNumbers?: boolean;
  /** Whether to draw tempo markings as "♩=qpm" after the key/time signatures at
   *  the start of the score, and inline at every tempo change within the score.
   *  Default false. Note: the quarter-note glyph (♩, U+2669) is written as plain
   *  text and relies on the browser's font fallback to render. */
  showTempoMarking?: boolean;
  /** Called when a rendered note is clicked. Receives the note data and its SVG group. */
  onNoteClick?: (note: JianpuNote, element: SVGGElement) => void;
  /**
   * Fork: lay the score out as LilyPond prints it: notes spaced by duration
   * with LilyPond's own rules, wrapped into lines no wider than this many
   * pixels (breaking only at barlines), every line -- the last one too --
   * justified so that its last barline sits at the right edge; a score that
   * fits on one line keeps its natural spacing, as LilyPond's does. A measure
   * wider than the line gets a line of its own and is neither squeezed nor
   * stretched. Compact mode only. 0, the default, keeps the whole score on one
   * line with the original compact spacing. Drawn in one redraw() pass: for
   * other notes, make a new renderer.
   */
  lineWidth?: number;
  /**
   * Fork: wraps like lineWidth, but gives the length of the staff itself in
   * staff spaces -- what LilyPond's `line-width` is -- instead of the width of
   * the drawing in pixels: the room for the bar numbers, which the PDF hangs
   * in the page margin, comes on top. Overrides lineWidth.
   */
  staffLength?: number;
  /** Fork: while wrapping, how far the first line is indented, in staff spaces. Default 0. */
  firstIndent?: number;
  /**
   * Fork: with staffLength, lay the lines out on A4 pages, as LilyPond does
   * with its default margins (see paper.ts), and draw the sheets: the layout
   * is a page wide, and pageStarts says where each page begins. Made for
   * parts that lie on one another or a single one; parts alignSystem() cannot
   * line up get sheets of their own.
   */
  paper?: boolean;
  /**
   * Fork: with lineWidth, draw the measures but leave them off the lines:
   * alignSystem() then lays out this renderer together with the other parts
   * of the same score, so that they share their line breaks and every
   * measure's columns. Nothing is sized until it has.
   */
  layoutLater?: boolean;
}

/**
 * Fork: one measure while wrapping. It is drawn into a group of its own, in x
 * relative to its own start; once its width is known it is placed on a line
 * (`line`, `offset` from the line's left edge) by moving that group. What it
 * holds is recorded so that justifying its line can move it: its blocks and
 * barlines by where they start (`x`, measure-relative, before justifying),
 * and the beams, which are only drawn then.
 */
interface MeasureFrame {
  g: SVGGElement;
  /** Its measure, counted from 1 as `JianpuBlock.measureNumber` counts. */
  number: number;
  line: number;
  offset: number;
  /**
   * Each block, where it was drawn, and what layOut() spaces it by: the least
   * room it can have, its start and length in quarters, and the width of its
   * head (see headWidth()). `octave`: the octave dots above it; `marks`: its
   * marks (see MARKS), of which those from index `outside` on go above `over`,
   * the slurs over it (see drawSlurs()).
   */
  blocks: Array<{ g: SVGGElement; x: number; min: number; t: number; length: number; head: number; octave: number;
                  marks: string[]; outside: number; over: number }>;
  /** `at`: where the springs that move it end, when not at `x` (the final barline's thin line). */
  bars: Array<{ el: SVGPathElement; x: number; at?: number }>;
  beams: Array<{ group: BeamGroup; anchors: Array<{ x: number; width: number; at: number }> }>;
  /** x of its closing barline (the score's final barline for the last measure). */
  closingBarX?: number;
  /** Left edge and width of what closes it: an ordinary barline, or a repeat's (see drawRepeats()). */
  closeLeft: number;
  closeWidth: number;
  /** Its ordinary closing barline, when it has one. */
  closingBar?: SVGPathElement;
  /** What a first note's accidental, or a time signature before it, needs beyond the usual room after a barline. */
  clear: number;
  /** The time signature takes over here. */
  newMeter: boolean;
  /** The caption of a key that takes over here (see placeKeys()), and its width. */
  key?: { el: SVGGElement; width: number; caption: string };
  /** The metronome mark of a tempo that takes over here, and its width. */
  tempo?: { el: SVGGElement; width: number };
  /** Its lyrics, placed once every line is settled (see placeLyrics()). */
  syllables: DrawnSyllable[];
  /** What is drawn below its digits, for the lyrics to clear: moves with the block that starts at `at`. */
  under: Array<{ x0: number; x1: number; bottom: number; at: number; el?: SVGTextElement }>;
}

/**
 * Fork: one verse's syllable under one note, while wrapping; all x relative
 * to the measure, moving with the note's block, which starts at `at`.
 */
interface DrawnSyllable {
  verse: number;
  /** Index of the note's block in its measure. */
  block: number;
  at: number;
  /** The text's left edge and width; `el` null for a verse number on a note without a syllable. */
  x: number;
  width: number;
  el: SVGTextElement | null;
  hyphen: boolean;
  stanza: { el: SVGTextElement; width: number } | null;
}

/**
 * Fork: a line of the wrapped score: its group,
 * and once it is justified, how far a point of one of its measures has moved
 * (`shift`, given the measure and where the point starts in it) and where its
 * last barline now is (`end`).
 */
interface LineInfo {
  g: SVGGElement;
  measures: MeasureFrame[];
  shift?: (m: MeasureFrame, x: number) => number;
  end?: number;
  /** The hairpin pieces drawn on it, in line coordinates. */
  hairpins: Array<{ x0: number; x1: number; y: number; open: [number, number]; el: SVGPathElement }>;
}

/** Internal structure to track visual elements tied together (e.g., across blocks). */
interface LinkedSVGDetails {
  /** The SVG group element containing the note parts. */
  g: SVGGElement;
  /** x position at the rightmost edge of the note number/dots/dashes (for tie start). */
  xNoteRight: number;
  /** y position of the note number baseline (for tie vertical placement). */
  yNoteBaseline: number;
}

/**
 * Fork: a hairpin, while wrapping. Its two ends move by different amounts
 * when a line is justified, so it is drawn only once the line it ends on is --
 * in one piece, or in more if line breaks fall in between. `at` fields are
 * the block starts each end moves with.
 */
interface PendingHairpin {
  direction: string;
  xFrom: number;
  fromAt: number;
  from: MeasureFrame;
  xTo: number;
  toAt: number;
  to: MeasureFrame;
}

/** Map to link logical notes to their rendered SVG elements for ties. */
type LinkedNoteMap = Map<JianpuNote, LinkedSVGDetails>;

/**
 * Builds the stable `data-id` for a note's SVG group from its start time and
 * pitch. `start` is quantized to the same 1e-6 tolerance this codebase
 * already treats as "the same instant" everywhere else (see e.g.
 * `JianpuModel.isLastMeasureAtQ()` or the "Fill Rests" comparisons in
 * `infoToBlocks()`) — without this, a `start` value that arrives at the same
 * musical position via a different chain of floating-point additions (e.g.
 * `0.9999999959999997` instead of `1`) produces a *different* id for what is
 * musically the same note. That breaks two things at once: `redraw(note,
 * true)` looks up the SVG group by recomputing this same id from a
 * caller-supplied `NoteInfo`, so any drift between the id computed at draw
 * time and the id computed at highlight time makes playback highlighting
 * silently no-op; and consumers that persist ids across re-renders (e.g. for
 * mouse hit-testing) see a note's identity change even when nothing about
 * the note itself changed. `pitch` is always an integer MIDI value, so it
 * never needs quantizing.
 */
export function noteElementId(start: number, pitch: number): string {
  return `${start.toFixed(6)}-${pitch}`;
}

/**
 * Renders `JianpuInfo` data as numbered musical notation (Jianpu) in an SVG element.
 */
export class JianpuSVGRender {
  public jianpuInfo: JianpuInfo;
  public jianpuModel: JianpuModel;
  private config: Required<JianpuSVGRenderConfig>; // Use Required for internal consistency
  private height: number;
  private width: number;

  // SVG Elements
  private parentElement: HTMLElement; // The user-provided container div's direct child for scrolling
  private div: HTMLDivElement;       // The user-provided container div
  private mainSVG: SVGSVGElement;    // The main SVG drawing area
  private mainG: SVGGElement;        // Top-level group in mainSVG for transforms
  private musicG: SVGGElement;       // Group for notes, rests, ties, bar lines
  private signaturesG: SVGGElement;  // Group for key/time signatures *within* the scrollable area
  private overlaySVG: SVGSVGElement; // Fixed overlay SVG for current signatures
  private overlayG: SVGGElement;     // Group within overlaySVG
  private sheetsG: SVGGElement | null = null;   // Fork: the sheets of paper, below everything else (config.paper)
  private sheetsHeight = 0;          // Fork: how far down they reach
  private linePages: number[] = [];  // Fork: the page each line is on (config.paper)
  private headerG: SVGGElement;      // Fork: title block at the top of mainSVG, above mainG
  private headerHeight = 0;          // Fork: height the title block takes; everything else sits below it
  private topRoom = 0;               // Fork: extra room above the first line, for its volta bracket, key and tempo
  private repeats = new RepeatIndex();   // Fork: the score's repeats (see drawRepeats())
  private musicBottom: number | null = null;   // Fork: lowest point drawn, for wrapping (see reachDown); null: nothing
  private headerMinWidth = 0;        // Fork: the title block's width, so a short score still holds it
  private leftMargin = 0;            // Fork: room before the first note for its accidental
  private lineStartX = 0;            // Fork: where a wrapped line's music starts (room for its bar number)
  private firstLead = 0;             // Fork: how much later the first line's does (indent, time signature)
  private indent = 0;                // Fork: the first line's indent, in staff spaces: config.firstIndent, or less (see fitIndent())
  private keyWidth = 0;              // Fork: how wide the key at the head of the first line is
  private firstKeySign = 0;          // Fork: the accidental in the first line's key, as splitKey() has it
  private tempoRight = 0;            // Fork: how far right of the staff's left edge its tempo mark reaches; 0: no mark
  private overhead: Array<{ left: number; right: number; y: number }> = [];   // Fork: how high the line being laid out reaches, see keepAbove()
  private tempoY = 0;                // Fork: the highest that mark's baseline may be for what stands under it
  // Fork: line wrapping (config.lineWidth); see MeasureFrame.
  private lines: LineInfo[] = [];
  private measure: MeasureFrame | null = null;   // the measure being drawn, while wrapping
  private blockAt = 0;                           // where the block being drawn starts in it
  private staffSpace = 0;                        // LilyPond's unit, in px, while wrapping (see idealRoom())
  private mostLines = 0;                         // the most underlines any note of the part has
  private shortestQ = 0.75;                      // the piece's common shortest duration, in quarters
  private nextOverhang = 0;                      // how far the next note's accidental reaches left of it
  /** Fork: while wrapping, the curves between tied digits, drawn as slurs are (see drawSlurs()). */
  private ties: Array<{ start: number; end: number }> = [];
  private pendingHairpins: PendingHairpin[] = [];
  // Fork: the measures drawn in this pass, waiting to go onto lines, and how wide each is
  private unplaced: Array<{ m: MeasureFrame; width: number }> = [];
  // Fork: laid out as one part of a system (alignSystem): whether its lines print
  // bar numbers (only the top part's do).
  private barNumbers = true;
  // Fork: whether any lyrics have been drawn while wrapping.
  private sung = false;

  // State
  private signaturesBlinking: boolean;
  private lastKnownScrollLeft: number;
  private isScrolling: boolean;
  private currentKey: number;
  private currentKeyLabel?: string;   // Fork: caption to draw verbatim, when the caller gave one
  private currentTimeSignature: TimeSignatureInfo;
  private currentTempoQpm: number;
  private playingNotes: Map<string, NoteInfo>; // Map key: `${start}-${pitch}`
  private lastRenderedQ: number; // Track the last quarter note time rendered
  private estimatedNoteWidth: number; // Estimated width of a basic number for spacing
  private destroyed: boolean; // 已销毁标志，阻止后续 clear/redraw 操作

  // Hot-path element caches (avoid full-tree querySelector on every highlighted note)
  private noteGroupCache: Map<string, SVGGElement>; // Key: noteId `${start}-${pitch}`

  // Click-delegation map: noteId `${start}-${pitch}` → the JianpuNote drawn
  // into the note group carrying that data-id. Filled in drawNotes, cleared
  // whenever the SVG structure is rebuilt (clear) or released (destroy).
  private noteById: Map<string, JianpuNote>;

  // Beam grouping (see beam_grouping.ts): which BeamGroup (if any) each block
  // belongs to, and the x/width anchors recorded so far for each group's
  // blocks as they get drawn one at a time in time order. A group's merged
  // beam bar(s) are drawn once its last block's anchor is recorded.
  // Recomputed fresh on every full `redraw()` call. A group whose blocks are
  // split across two *partial* redraw calls is not reconciled: the editor
  // integration re-renders from a fresh instance on every edit rather than
  // appending to an existing one, so that path stays unexercised.
  private beamGroupByBlock: Map<JianpuBlock, BeamGroup>;
  private beamGroupAnchors: Map<BeamGroup, Array<{ x: number; width: number; at: number }>>;
  /**
   * The hairpin waiting for the note that closes it, during one drawing pass
   * (fork addition). A hairpin spans notes, so it can only be drawn once the
   * note it ends on has a position -- the same bookkeeping ties already do.
   * `markEl` is the dynamic drawn on the note it started from, kept so an
   * unfinished hairpin can take it away again; see finishOpenHairpin().
   */
  private openHairpin: {
    direction: string; xFrom: number; markEl: SVGTextElement | null;
    frame: MeasureFrame | null;   // fork: the measure xFrom is relative to, while wrapping
    at: number;                   // fork: and where its note's block starts in it
  } | null = null;

  // Layout & Scaling
  private numberFontSize: number;
  private smallFontSize: number;
  private yBaseline: number; // Vertical position for the number baseline


    /**
     * 解析多种格式的颜色字符串为有效的CSS颜色值
     * @param colorStr 颜色字符串，支持格式："blue"、"rgb(255,165,0)"、"255,165,0"
     * @returns 标准化的CSS颜色字符串
     */
    private parseColorString(colorStr: string): string {
        // 如果是CSS颜色名称或rgb()格式，直接返回
        if (/^[a-z]+$/i.test(colorStr) || colorStr.startsWith('rgb(')) {
            return colorStr;
        }
        // 处理"255,165,0"格式
        if (/^\d+,\s*\d+,\s*\d+$/.test(colorStr)) {
            return `rgb(${colorStr})`;
        }
        return colorStr; // 默认返回原字符串
    }


  /**
   * `JianpuSVGRender` constructor.
   * @param score The `JianpuInfo` to visualize.
   * @param config Visualization configuration options.
   * @param div The HTMLDivElement where the visualization should be displayed.
   */
  constructor(
    score: JianpuInfo,
    config: JianpuSVGRenderConfig,
    div: HTMLDivElement
  ) {
    this.jianpuInfo = score;
    this.div = div;

    // --- Default Configuration ---
    const defaultNoteHeight = 20; // Base size in pixels
    const defaultPixelsPerTimeStep = 0; // Default to compact mode
    this.config = {
      noteHeight: config.noteHeight ?? defaultNoteHeight,
      noteSpacingFactor: config.noteSpacingFactor ?? COMPACT_SPACING_FACTOR,
      pixelsPerTimeStep: config.pixelsPerTimeStep ?? defaultPixelsPerTimeStep,
      noteColor: this.parseColorString(config.noteColor ?? 'black'),
      activeNoteColor: this.parseColorString(config.activeNoteColor ?? 'red'),
      defaultKey: config.defaultKey ?? 0, // Default to C Major
      scrollType: config.scrollType ?? ScrollType.PAGE,
      fontFamily: config.fontFamily ?? 'sans-serif',
      digitFontFamily: config.digitFontFamily ?? config.fontFamily ?? 'sans-serif',
      textFontFamily: config.textFontFamily ?? config.fontFamily ?? 'sans-serif',
      timeFontFamily: config.timeFontFamily ?? '',
      firstIndent: config.firstIndent ?? 0,
      width: config.width ?? 0, // Auto-width by default
      height: config.height ?? 0, // Auto-height by default
      showBarNumbers: config.showBarNumbers ?? false,
      showTempoMarking: config.showTempoMarking ?? false,
      onNoteClick: config.onNoteClick, // 可选回调，无默认值
      lineWidth: config.lineWidth ?? 0,
      staffLength: config.staffLength ?? 0,
      paper: !!config.paper && (config.staffLength ?? 0) > 0,
      layoutLater: config.layoutLater ?? false,
    };

     // --- Initial Model Creation ---
    this.jianpuModel = new JianpuModel(this.jianpuInfo, this.config.defaultKey);
    this.currentKey = this.jianpuModel.measuresInfo.keySignatureAtQ(0);
    this.currentKeyLabel = this.jianpuModel.measuresInfo.keySignatureLabelAtQ(0);
    this.currentTimeSignature = this.jianpuModel.measuresInfo.timeSignatureAtQ(0) ?? DEFAULT_TIME_SIGNATURE;
    this.currentTempoQpm = this.jianpuModel.measuresInfo.tempoAtQ(0);


    // --- Initialize State & Layout ---
    this.playingNotes = new Map();
    this.noteGroupCache = new Map();
    this.noteById = new Map();
    this.lastRenderedQ = -1;
    this.signaturesBlinking = false;
    this.lastKnownScrollLeft = 0;
    this.isScrolling = false;
    this.beamGroupByBlock = new Map();
    this.beamGroupAnchors = new Map();
    this.destroyed = false;

    // Calculate scaling and font sizes based on noteHeight
    this.numberFontSize = this.config.noteHeight * FONT_SIZE_MULTIPLIER;
    this.smallFontSize = this.config.noteHeight * SMALL_FONT_SIZE_MULTIPLIER;
     // Estimate width for spacing (crude, might need measurement)
    this.estimatedNoteWidth = this.numberFontSize * 0.6; // Guess based on typical font aspect ratio
    // Fork: the first note's accidental hangs to the left of its digit; with
    // the music starting at x = 0 it was drawn outside the SVG and cut off.
    this.leftMargin = this.estimatedNoteWidth * 0.8;
    // Position baseline: place it slightly above center for balanced look with dots/lines
    this.yBaseline = this.config.noteHeight * 1.5; // Start baseline lower to allow space above

    this.height = 0; // Will be calculated
    this.width = 0; // Will be calculated

    this.clear(); // Setup SVG structure
    this.redraw(); // Initial drawing
  }

  /**
   * Clears the SVG elements and resets internal state for a fresh draw.
   */
  public clear() {
    if (this.destroyed) return; // 已销毁：不重建 SVG 结构，避免复活已释放的资源
    // Empty the container div
    while (this.div.lastChild) {
      this.div.removeChild(this.div.lastChild);
    }
    this.openHairpin = null;   // fork: the element it pointed at is gone too
    this.lines = [];
    this.measure = null;
    this.ties = [];
    this.pendingHairpins = [];
    this.unplaced = [];
    this.barNumbers = true;
    this.sung = false;
    this.topRoom = 0;
    this.indent = this.config.firstIndent;
    this.linePages = [];
    this.div.style.position = 'relative'; // Needed for overlay positioning
    this.div.style.overflow = 'hidden'; // Hide internal scrollbars if parentElement scrolls

    // --- Overlay for Fixed Signatures ---
    this.overlaySVG = document.createElementNS(SVGNS, 'svg');
    this.overlaySVG.style.position = 'absolute';
    this.overlaySVG.style.left = '0';
    this.overlaySVG.style.top = '0';
    this.overlaySVG.style.pointerEvents = 'none'; // Allow interaction with content below
    this.div.appendChild(this.overlaySVG);
    this.overlayG = createSVGGroupChild(this.overlaySVG, 'overlay');

    // --- Scrollable Container ---
    this.parentElement = document.createElement('div');
    this.parentElement.style.overflowX = 'auto'; // Enable horizontal scrolling
    this.parentElement.style.overflowY = 'hidden'; // Vertical scroll managed by overall height
    this.parentElement.style.width = '100%';
    this.parentElement.style.height = '100%'; // Take available space
    this.div.appendChild(this.parentElement);
    this.parentElement.addEventListener('scroll', this.handleScrollEvent);

    // --- Main SVG for Score Content ---
    this.mainSVG = document.createElementNS(SVGNS, 'svg');
    this.mainSVG.style.display = 'block'; // Prevent extra space below SVG
    this.parentElement.appendChild(this.mainSVG);
    this.sheetsG = this.config.paper ? createSVGGroupChild(this.mainSVG, 'sheets') : null;
    this.headerG = createSVGGroupChild(this.mainSVG, 'header'); // Fork: outside mainG's offset
    this.mainG = createSVGGroupChild(this.mainSVG, 'main-content');

    // Specific layers within main content
    this.signaturesG = createSVGGroupChild(this.mainG, 'signatures'); // In-line signatures
    this.musicG = createSVGGroupChild(this.mainG, 'music'); // Notes, rests, bars, ties

    // Click delegation for note interaction: a single listener on the SVG root
    // instead of one per note group. handleNoteClick is a stable arrow-function
    // reference, so the removeEventListener in destroy() always targets the
    // same listener instance.
    this.mainSVG.addEventListener('click', this.handleNoteClick);

    // Reset state
    this.playingNotes.clear();
    this.noteGroupCache.clear(); // 重建后旧 SVG 元素全部失效，缓存必须一并清空
    this.noteById.clear(); // 重建后旧 noteId 映射一并失效，由 drawNotes 重新填充
    this.lastRenderedQ = -1;
    this.signaturesBlinking = false;
    this.lastKnownScrollLeft = 0;
    this.isScrolling = false;
    this.height = this.config.height > 0 ? this.config.height : this.config.noteHeight * 5; // Initial guess
    this.width = this.config.width > 0 ? this.config.width : this.leftMargin;

    // Initial signature setup
    this.currentKey = this.jianpuModel.measuresInfo.keySignatureAtQ(0);
    this.currentKeyLabel = this.jianpuModel.measuresInfo.keySignatureLabelAtQ(0);
    this.currentTimeSignature = this.jianpuModel.measuresInfo.timeSignatureAtQ(0) ?? DEFAULT_TIME_SIGNATURE;
    this.currentTempoQpm = this.jianpuModel.measuresInfo.tempoAtQ(0);
    if (this.config.staffLength > 0) {
      this.staffSpace = this.numberFontSize * 5 / 11;
      this.setLineWidth(this.barNumberGutter());
    }
    this.firstKeySign = splitKey(this.keyCaption()).sign;
    this.drawHeader();
    // Fork: while wrapping they belong to the first line (see drawFirstSignatures()).
    if (!this.wraps()) this.drawSignatures(this.overlayG, 0, true, true, this.drawsTempo()); // Draw initial signatures in overlay
    this.updateLayout(); // Set initial sizes
  }

  /**
   * Destroys the renderer and releases all resources it holds:
   * removes the scroll listener from parentElement, stops the overlay blink
   * animation, empties the container div and drops every cached element
   * reference. After this call the instance is unusable — clear() and
   * redraw() become no-ops (returning -1) instead of rebuilding the SVG.
   */
  public destroy(): void {
    if (this.destroyed) return; // Already destroyed, nothing left to release
    this.parentElement.removeEventListener('scroll', this.handleScrollEvent); // handleScrollEvent is a stable arrow-function reference
    // Defensive: the click listener dies together with mainSVG once it is
    // detached below, but remove it explicitly in case the detached SVG is
    // ever re-attached externally. Same stable reference as in clear().
    this.mainSVG.removeEventListener('click', this.handleNoteClick);
    setBlinkAnimation(this.overlayG, false); // Stop the signature blink animation
    while (this.div.lastChild) {
      this.div.removeChild(this.div.lastChild);
    }
    this.playingNotes.clear();
    this.noteGroupCache.clear();
    this.noteById.clear();
    this.destroyed = true;
  }

  /** Fork: draw the tempo mark only when asked to, or when the score declares one. */
  private drawsTempo(): boolean {
    return !!this.config.showTempoMarking || !!(this.jianpuInfo.header && this.jianpuInfo.header.tempo);
  }

  /**
   * Fork: the title block, as the PDF prints it above the first system --
   * title centred, composer right-aligned below it. Centred on the width the
   * staff is shown in, not on the score's full (scrolling) width, so it sits
   * over the start of the music like a page header. Sets headerHeight; the
   * signatures and the music are laid out below it.
   *
   * Sized and spaced as SumisoraOMR's pipeline asks LilyPond to print it
   * (core/render/renderer.py, build_lilypond_title_markup): the title at
   * `\fontsize #3` and the composer at `\fontsize #1` over the 11 pt text the
   * digits are set in -- each step is 2^(1/6) -- one above the other at
   * LilyPond's text `baseline-skip` of 3 staff spaces. Both in the regular
   * upright face although the markup asks for `\bold` and `\italic`: it also
   * names a font (`font-name`), and in LilyPond that overrides weight and
   * shape, so the PDF shows them plain. One wider than the line is made
   * smaller until it fits, on the same baseline.
   */
  private drawHeader(): void {
    this.headerHeight = 0;
    this.headerMinWidth = 0;
    const header = this.jianpuInfo.header;
    if (this.config.paper) {
      this.drawPaperHeader();
      return;
    }
    if (!header || !(header.title || header.composer)) return;
    const visible = this.wraps() ? this.config.lineWidth
      : (this.parentElement.clientWidth || this.div.clientWidth || 600);
    const pad = this.config.noteHeight * 0.4;
    const titleSize = this.numberFontSize * Math.pow(2, 3 / 6);
    const composerSize = this.numberFontSize * Math.pow(2, 1 / 6);
    const staffSpace = this.numberFontSize * 5 / 11;   // LilyPond's: 11 pt text on a 20 pt staff
    let y = pad;
    const room = visible - 2 * this.leftMargin;
    const fit = (el: SVGTextElement, size: number) => {
      const w = measureSVGTextWidth(el, el.textContent ?? '', `${size}px`);
      if (w > room && room > 0) el.setAttribute('font-size', `${size * room / w}px`);
    };
    if (header.title) {
      y += titleSize;
      const title = drawSVGText(this.headerG, header.title, visible / 2, y, `${titleSize}px`,
        'normal', 'middle', 'alphabetic', this.config.noteColor, 1, this.config.fontFamily);
      title.setAttribute('data-header', 'title');
      fit(title, titleSize);
    }
    if (header.composer) {
      y += header.title ? 3 * staffSpace : composerSize;   // baseline to baseline
      const composer = drawSVGText(this.headerG, header.composer, visible - this.leftMargin, y,
        `${composerSize}px`, 'normal', 'end', 'alphabetic', this.config.noteColor, 1, this.config.fontFamily);
      composer.setAttribute('data-header', 'composer');
      fit(composer, composerSize);
    }
    this.headerHeight = y + pad;
    this.headerMinWidth = visible;
  }

  /**
   * Fork: the title block on paper: drawHeader()'s texts where LilyPond puts
   * them on the sheet. headerHeight is what brings the first line of music to
   * its place (see firstStaffY(), musicTop()).
   */
  private drawPaperHeader(): void {
    const ss = this.staffSpace;
    const header = this.jianpuInfo.header;
    const text = (what: string, content: string, x: number, y: number, size: number, anchor: 'middle' | 'end') => {
      const el = drawSVGText(this.headerG, content, x * ss, y * ss, `${size}px`, 'normal', anchor, 'alphabetic',
        this.config.noteColor, 1, this.config.fontFamily);
      el.setAttribute('data-header', what);
      const w = measureSVGTextWidth(el, content, `${size}px`);
      const room = this.config.staffLength * ss;
      if (w > room) el.setAttribute('font-size', `${size * room / w}px`);
    };
    const title = header?.title;
    const composer = header?.composer;
    const right = PAGE_MARGIN + this.config.staffLength;
    if (title) text('title', title, (PAGE_MARGIN + right) / 2, TITLE_Y, this.numberFontSize * Math.pow(2, 3 / 6), 'middle');
    if (composer) text('composer', composer, right, title ? COMPOSER_Y : COMPOSER_ALONE_Y, this.numberFontSize * Math.pow(2, 1 / 6), 'end');
    this.headerHeight = firstStaffY(!!title, !!composer, this.drawsTempo(),
                                    KEY.above[this.firstKeySign]) * ss - this.musicTop();
  }

  /** Fork: where the first line of music sits, below the title block and the signatures. */
  private musicTop(): number {
    // 增加yBaseline的值，使乐谱内容下移
    // Fork: 2.2 (was 1.65). The signature row sits above the music, and a tie
    // over a long first note rose into it -- ties peak ~1.6 noteHeights above
    // the digits' centre line, the signatures' lower edge reached ~0.4 below theirs.
    const verticalPadding = this.config.noteHeight * 2.2;
    return this.headerHeight + this.yBaseline + verticalPadding + this.topRoom;
  }

  /** Fork: with staffLength, the width of a drawing whose music starts at x = `start`. */
  private setLineWidth(start: number): void {
    if (this.config.staffLength > 0) this.config.lineWidth = start + (this.config.staffLength - 2) * this.staffSpace;
  }

  /**
   * Fork: how wide the score is laid out, in pixels (see lineWidth and
   * staffLength), on paper the sheet's width; 0 when it is not wrapped.
   */
  public get layoutWidth(): number {
    if (!this.wraps()) return 0;
    return this.config.lineWidth + (this.config.paper ? PAGE_MARGIN * this.staffSpace : 0);
  }

  /** Fork: the 0-based measures of the text that begin a line after the first; empty when all is on one. */
  public get lineStarts(): number[] {
    return this.lines.slice(1).filter((line) => line.measures.length > 0).map((line) => line.measures[0].number - 1);
  }

  /** Fork: with `paper`, the 0-based measures of the text that begin a page after the first. */
  public get pageStarts(): number[] {
    return this.lines.filter((line, k) => k > 0 && line.measures.length > 0 && this.linePages[k] !== this.linePages[k - 1])
      .map((line) => line.measures[0].number - 1);
  }

  /**
   * Fork: with `paper`, the pages as drawings of their own, each A4 in its
   * width and height, for printing: of one renderer, or of the parts that
   * alignSystem() laid out as one system. A page holds only what is on it, so
   * the text of the PDF made from it is the text one sees. A line too long
   * for the paper makes its pages smaller instead of being cut off.
   */
  public static printPages(parts: JianpuSVGRender[]): SVGSVGElement[] {
    const live = parts.filter((r) => !r.destroyed && r.config.paper && r.linePages.length > 0);
    if (!live.length) return [];
    const ss = live[0].staffSpace;
    const width = Math.max(...live.map((r) => Math.max(r.width, r.layoutWidth)));
    const count = Math.max(...live.map((r) => r.linePages[r.linePages.length - 1])) + 1;
    return Array.from({ length: count }, (_, page) => {
      const svg = document.createElementNS(SVGNS, 'svg');
      svg.setAttribute('width', '210mm');
      svg.setAttribute('height', '297mm');
      svg.setAttribute('viewBox', `0 ${page * (PAGE_HEIGHT + PAGE_GAP) * ss} ${width} ${PAGE_HEIGHT * ss}`);
      svg.setAttribute('preserveAspectRatio', 'xMidYMin meet');
      for (const r of live) {
        if (page === 0) svg.appendChild(r.headerG.cloneNode(true));
        r.sheetsG?.querySelectorAll(`[data-page-number="${page + 1}"]`).forEach((el) => svg.appendChild(el.cloneNode(true)));
        const main = r.mainG.cloneNode(false) as SVGGElement;
        for (const el of Array.from(r.musicG.children)) {
          const line = el.getAttribute('data-line') ?? el.getAttribute('data-system-start');
          if (line !== null && r.linePages[Number(line)] === page) main.appendChild(el.cloneNode(true));
        }
        svg.appendChild(main);
      }
      return svg;
    });
  }

  /** Fork: whether this pass wraps the score into lines (see config.lineWidth). */
  private wraps(): boolean {
    return this.config.lineWidth > 0 && this.config.pixelsPerTimeStep <= 0;
  }

  /** Fork: where drawing goes -- the measure being drawn while wrapping, else the one line. */
  private target(): SVGGElement {
    return this.measure ? this.measure.g : this.musicG;
  }

  /** Fork: this part's common shortest duration (see commonShortestOf), in quarter notes. */
  private commonShortest(): number {
    const measures: number[][] = [];
    this.jianpuModel.jianpuBlockMap.forEach((block) => {
      if (!measures.length || (block.isMeasureBeginning() && block.start > 1e-6)) measures.push([]);
      measures[measures.length - 1].push(block.length);
    });
    return commonShortestOf(measures);
  }

  /**
   * Fork: LilyPond's spacing for one note (or rest, or dash -- jianpu-ly
   * prints each as a note or rest of its own), in px: the room
   * from its start to the next one's: `get_duration_space` in
   * lily/spacing-options.cc, (shortest-duration-space 2.0 + log2(duration /
   * common shortest)) * spacing-increment 1.2 staff spaces, linear below the
   * shortest -- less the 1.2 of a canonical notehead and plus the head's own
   * width (lily/note-spacing.cc; see headWidth()).
   */
  private idealRoom(block: JianpuBlock): number {
    const space = durationSpace(block.length, this.shortestQ);
    return (space - 1.2 + this.headWidth(block)) * this.staffSpace;
  }

  /**
   * Fork: how wide LilyPond takes a block's head to be, in staff spaces.
   * jianpu-ly draws every head as text, but LilyPond still measures a rest by
   * its own glyph (`ly:rest::width`). A digit, or a dash after a note, is
   * 0.556 em of NimbusSans-Bold at 11 pt = 1.223. A rest, or a dash after
   * one, is Emmentaler's neomensural rest (jianpu-ly's `Rest.style`): 0.8 up
   * to a quarter, 0.4 from a half up -- and since there is no neomensural
   * 32nd or 64th rest, those fall back to the default glyphs (lily/rest.cc),
   * 1.52 and 1.668. Except that jianpu-ly writes an underlined rest no beam
   * reaches from the left as a note (its `use_rest_hack`), spaced as one.
   */
  private headWidth(block: JianpuBlock): number {
    if (block.notes.length > 0) return 1.223;
    const group = this.beamGroupByBlock.get(block);
    if ((block.durationLines ?? 0) >= 1 && (!group || group.blocks[0] === block)) return 1.223;
    const dots = block.augmentationDots ?? 0;
    // As written: in a tuplet the block sounds shorter than that.
    const lines = block.durationLines ?? 0;
    const base = lines ? 0.5 ** lines : block.length / (dots === 1 ? 1.5 : dots === 2 ? 1.75 : 1);
    if (base >= 2 - 1e-6) return 0.4;
    if (base >= 0.25 - 1e-6) return 0.8;
    return base >= 0.125 - 1e-6 ? 1.52 : 1.668;
  }

  /**
   * Fork: how far a block's accidental reaches left of its digit, in px, as
   * LilyPond places it: Emmentaler's sharp or flat at jianpu-ly's
   * `Accidental.font-size -4` (0.693 / 0.572 staff spaces) and
   * AccidentalPlacement `right-padding` 0.15 between it and the head.
   */
  private overhang(block: JianpuBlock | undefined): number {
    if (!block) return 0;
    let ss = 0;
    for (const note of block.notes) {
      if (note.accidental === 1) ss = Math.max(ss, 0.693 + 0.15);
      else if (note.accidental === 2) ss = Math.max(ss, 0.572 + 0.15);
    }
    return ss * this.staffSpace;
  }

  /**
   * Fork: how much wider than its digit a lone note's underline is drawn. On
   * one line, upstream's 1.15-1.78. Laid out as LilyPond does, the digit's own
   * width: there the underline is a beamlet about a head long
   * (`beamlet-default-length` 1.1 staff spaces), and the wider one reached
   * into the next note and past the barline once the spacing tightened.
   */
  private loneUnderlineScale(lines: number): number {
    return this.measure ? 1 : (DURATION_LINE_SCALES.get(lines) ?? 1);
  }

  /** Fork: y of a digit, and which line of it that is: its baseline while wrapping. */
  private digitY(): number { return this.measure ? DIGIT_BASELINE * this.staffSpace : 0; }
  private digitAnchor(): string { return this.measure ? 'alphabetic' : 'middle'; }

  /** Fork: underlines, in px: the first one's y, the distance to the next, and their thickness. */
  private underline(): { first: number; pitch: number; width: number } {
    if (this.wraps()) {
      const ss = this.staffSpace;
      return { first: underlineY(1) * ss, pitch: (underlineY(2) - underlineY(1)) * ss, width: UNDERLINE_WIDTH * ss };
    }
    const pitch = this.config.noteHeight * UNDERLINE_SPACING_FACTOR;
    return { first: pitch * 2.5, pitch, width: LINE_STROKE_WIDTH };
  }

  /** Fork: size of a dynamic mark, in px. */
  private dynamicFontSize(): number {
    return this.wraps() ? DYNAMIC.size * this.staffSpace : this.config.noteHeight * DYNAMIC_FONT_SIZE_MULTIPLIER;
  }

  /** Fork: while wrapping, the dash that lengthens a note, in place of a digit at `x`. Returns a digit's width. */
  private drawDash(container: SVGGElement, x: number): number {
    const ss = this.staffSpace;
    const dash = drawSVGPath(container, augmentationDashPath, x + DASH.x * ss, DASH.y * ss, DASH.width * ss / 50, 1);
    setStroke(dash, this.config.noteColor, DASH.thickness * ss);
    return DIGIT_WIDTH * ss;
  }

  /** Fork: while wrapping, a dot of `diameter` staff spaces centred on (x, y), in px. */
  private drawDot(container: SVGGElement, x: number, y: number, diameter: number): SVGPathElement {
    const scale = diameter * this.staffSpace / 30;
    return drawSVGPath(container, dotPath, x, y - 15 * scale, scale, scale);   // dotPath hangs from its top
  }

  /** Fork: while wrapping, a block's augmentation dots, its digit at `x`. Returns their right edge. */
  private drawAugmentationDots(container: SVGGElement, x: number, count: number): number {
    const ss = this.staffSpace;
    for (let i = 0; i < count; i++) {
      this.drawDot(container, x + (AUGMENTATION_DOT.x + i * AUGMENTATION_DOT.pitch) * ss, 0, AUGMENTATION_DOT.diameter)
        .setAttribute('data-mark', 'dot');
    }
    return x + (AUGMENTATION_DOT.x + (count - 1) * AUGMENTATION_DOT.pitch + AUGMENTATION_DOT.diameter / 2) * ss;
  }

  /** Fork: while wrapping, the underlines a block's low octave dots must clear (see octaveDots()). */
  private linesAbove(block: JianpuBlock): number {
    const own = block.durationLines ?? 0;
    if (own === 0) return 0;
    const group = this.beamGroupByBlock.get(block);
    return Math.max(own, Math.min(2, this.mostLines), ...(group ? group.blocks.map((b) => b.durationLines ?? 0) : []));
  }

  /** Fork: a barline centred on x, drawn into `container`. */
  private drawBarLine(container: SVGGElement, x: number): SVGPathElement {
    const bar = drawSVGPath(container, barPath, x, 0, 1, this.barScaleY()); // Scale bar path (height 100)
    setStroke(bar, this.config.noteColor, this.barWidth());
    return bar;
  }

  /** Fork: how thick a barline is: LilyPond's when wrapping, else 1 px. */
  private barWidth(): number {
    return this.wraps() ? BAR_WIDTH * this.staffSpace : LINE_STROKE_WIDTH;
  }

  /**
   * Fork: the score's final barline (jianpu-ly ends every part with `\bar "|."`),
   * its thick line's right edge where an ordinary barline centred on x would
   * end. As LilyPond draws it: the thick line about 3.2 times the thin one,
   * and 1.6 thin lines apart (PDF: 0.95 and 2.99 pt, centres 3.46 pt apart).
   */
  private drawFinalBarLine(container: SVGGElement, x: number): void {
    const thinWidth = this.barWidth();
    const thick = thinWidth * 3.16;
    const thickX = x + thinWidth / 2 - thick / 2;
    const thinX = x - (FINAL_BAR_WIDTH - 1) * thinWidth;
    const thin = this.drawBarLine(container, thinX);
    thin.setAttribute('data-bar', 'final-thin');
    const bar = this.drawBarLine(container, thickX);
    setStroke(bar, this.config.noteColor, thick);
    bar.setAttribute('data-bar', 'final');
    if (this.measure) {
      this.measure.bars.push({ el: thin, x: thinX, at: x });
      this.measure.bars.push({ el: bar, x: thickX, at: x });
      this.measure.closingBarX = x;
    }
  }

  /**
   * Fork: how much more than the usual 0.9 staff spaces a barline must keep before `block`, for its
   * accidental, or for a time signature that changes there. To be asked before the block is drawn.
   */
  private clearance(block: JianpuBlock): number {
    const hang = Math.max(0, this.overhang(block) - this.staffSpace * 0.15);
    const meter = this.newMeterAt(block);
    if (!meter) return hang;
    const probe = this.drawMeter(this.musicG, meter, 0);
    probe.g.remove();
    return probe.width + this.meterToNote(block);
  }

  /** Fork: the time signature that takes over at `block`, while the one before it is still in force. */
  private newMeterAt(block: JianpuBlock): TimeSignatureInfo | null {
    const next = block.start > 1e-6 ? this.jianpuModel.measuresInfo.timeSignatureAtQ(block.start, true) : null;
    const now = this.currentTimeSignature;
    return next && (next.numerator !== now.numerator || next.denominator !== now.denominator) ? next : null;
  }

  /** Fork: from the right edge of a time signature to the note after it. */
  private meterToNote(block: JianpuBlock): number {
    const ss = this.staffSpace;
    const hang = Math.max(0, this.overhang(block) - ss * 0.15);
    return Math.max(TIME.after, hang > 0 ? TIME.toAccidental + hang / ss + 0.15 : 0) * ss;
  }

  /**
   * Fork: closes measure `m` at x = `left`, where the last note's room ends.
   * An ordinary barline is drawn now; for a repeat only the room is kept, as
   * what is printed there depends on whether the line breaks here (see
   * drawRepeats()). Returns the room it takes in mid-line, up to where the next
   * note stands: none where a repeat cuts a bar without a barline.
   */
  private closeMeasure(m: MeasureFrame, left: number): number {
    const measure = m.number - 1;
    const end = this.repeats.endsAt(measure);
    m.closeLeft = left;
    m.closeWidth = end ? barShape('end', this.staffSpace, this.barWidth()).width : this.barWidth();
    const x = left + m.closeWidth - this.barWidth() / 2;
    if (end || this.repeats.joinsNext(measure)) m.closingBarX = x;
    else {
      m.closingBar = this.drawBarLine(m.g, x);
      this.recordBar(m.closingBar, x, true);
    }
    const mid = this.repeats.between(measure);
    if (!mid && this.repeats.joinsNext(measure)) return 0;
    return (mid ? barShape(mid, this.staffSpace, this.barWidth()).width : m.closeWidth) + this.staffSpace * 0.9;
  }

  /** Fork: how far the first note of a line that starts with `m` moves right for a `|:` before it. */
  private openingLead(m: MeasureFrame | undefined): number {
    if (!m) return 0;
    const ss = this.staffSpace;
    const repeat = this.repeats.startsAt(m.number - 1);
    const width = repeat ? barShape('start', ss, this.barWidth()).width : 0;
    if (m.number === 1) {   // after the time signature: firstLead has the usual room
      const hang = m.clear > 0 ? m.clear / ss + 0.15 : 0;   // see clearance()
      const room = repeat ? TIME.toRepeat + width / ss + Math.max(TIME.repeatToNote, TIME.repeatToAccidental + hang)
        : Math.max(TIME.after, TIME.toAccidental + hang);
      return (room - TIME.after) * ss;
    }
    if (!repeat) return m.newMeter ? m.clear + (TIME.x - 2) * ss : 0;   // a note stands 2 staff spaces in as it is
    return Math.max(0, width + this.staffSpace * 0.9 + m.clear - 2 * this.staffSpace);
  }

  /** Fork: a repeat barline with its left edge at `left`, in `container`. */
  private drawRepeatBar(container: SVGGElement, bar: RepeatBar, left: number): BarShape {
    const shape = barShape(bar, this.staffSpace, this.barWidth());
    const g = createSVGGroupChild(container);
    g.setAttribute('data-repeat', bar);
    for (const piece of shape.pieces) {
      if (piece.kind === 'line') {
        setStroke(this.drawBarLine(g, left + piece.x), this.config.noteColor, piece.width);
        continue;
      }
      for (const side of [-1, 1]) {
        const dot = document.createElementNS(SVGNS, 'circle');
        dot.setAttribute('cx', `${left + piece.x}`);
        dot.setAttribute('cy', `${side * this.staffSpace / 2}`);
        dot.setAttribute('r', `${piece.width / 2}`);
        dot.setAttribute('fill', this.config.noteColor);
        g.appendChild(dot);
      }
    }
    return shape;
  }

  /**
   * Fork: the repeat barlines and volta brackets of line `k`, once it is
   * justified. As LilyPond prints them: a repeat that starts where the line
   * breaks leaves an ordinary barline at the end of the line, and its `|:`
   * opens the next one. A bracket runs from the barline before its first
   * measure to the one after its last, 5.08 staff spaces above the digits or
   * higher if what it spans reaches up there; it is hooked down on the right
   * only at a `:|` or the end of the score, and where a line break cuts it
   * the pieces run to the line's ends unhooked.
   */
  private drawRepeats(k: number): void {
    const ss = this.staffSpace;
    const line = this.lines[k];
    const count = line.measures.length;
    const measureOf = (i: number) => line.measures[i].number - 1;
    // Where a bracket over measure i starts and ends, in line coordinates.
    const opens: number[] = [];
    const closes: number[] = [];
    line.measures.forEach((m, i) => {
      if (i === 0) {
        const starts = this.repeats.startsAt(measureOf(0));
        const left = k === 0 && starts ? this.lineStartX + this.firstLead + (TIME.toRepeat - TIME.after) * ss : this.staffStartX(k);
        opens.push(left + (starts ? this.drawRepeatBar(m.g, 'start', left - m.offset).openAt : 0));
      }
      const atEnd = i === count - 1;
      const bar = atEnd ? (this.repeats.endsAt(measureOf(i)) ? 'end' : null) : this.repeats.between(measureOf(i));
      const left = m.closeLeft + line.shift!(m, m.closingBarX ?? m.closeLeft);
      if (bar) {
        if (m.closingBar) m.closingBar.remove();
        const shape = this.drawRepeatBar(m.g, bar, left);
        closes.push(m.offset + left + shape.closeAt);
        opens.push(m.offset + left + shape.openAt);
      } else {
        // With no barline to meet, a bracket stands clear of the note that follows.
        const at = m.offset + left + (this.repeats.joinsNext(measureOf(i)) ? -0.78 * this.staffSpace : this.barWidth() / 2);
        closes.push(at);
        opens.push(at);
      }
      if (atEnd) closes[i] = line.end!;
    });
    for (const volta of this.repeats.voltas) {
      const spanned = line.measures.map((_, i) => i).filter((i) => volta.first <= measureOf(i) && measureOf(i) <= volta.last);
      if (!spanned.length) continue;
      const from = spanned[0];
      const to = spanned[spanned.length - 1];
      const first = measureOf(from) === volta.first;
      const last = measureOf(to) === volta.last;
      const hook = last && (this.repeats.endsAt(volta.last) || this.jianpuModel.isLastMeasureAtQ(this.endOf(line.measures[to])));
      let y = -5.08 * ss;
      for (const i of spanned) {
        try {
          y = Math.min(y, line.measures[i].g.getBBox().y - 2.3 * ss);   // its hooks, 2 long, clear of the notes
        } catch (e) {
          break;   // not rendered
        }
      }
      const g = createSVGGroupChild(line.g);
      g.setAttribute('data-volta', volta.label);
      const bracket = document.createElementNS(SVGNS, 'path');
      bracket.setAttribute('d', `M ${opens[from]} ${y + (first ? 2 * ss : 0)} V ${y} H ${closes[to]}`
        + (hook ? ` V ${y + 2 * ss}` : ''));
      setStroke(bracket, this.config.noteColor, THIN_LINE * ss);
      bracket.setAttribute('fill', 'none');
      g.appendChild(bracket);
      if (first) {
        drawSVGText(g, volta.label, opens[from] + 0.92 * ss, y + 1.78 * ss, `${1.75 * ss}px`, 'bold', 'start',
                    'alphabetic', this.config.noteColor, 1, this.config.textFontFamily);
      }
      if (k === 0) this.roomAbove(-y);
      this.overhead.push({ left: opens[from], right: closes[to], y: y - MARK_TO_TEMPO * ss });
    }
  }

  /** Fork: when measure `m` ends, in quarters. */
  private endOf(m: MeasureFrame): number {
    const b = m.blocks[m.blocks.length - 1];
    return b ? b.t + b.length : 0;
  }

  /** Fork: the vertical scale of a barline's path. */
  private barScaleY(): number {
    if (this.wraps()) return 2 * BAR_HALF * this.staffSpace / PATH_SCALE;
    // Adjust bar height based on estimated content height or fixed value
    const barHeight = this.config.noteHeight * 2; // Example height
    return barHeight / PATH_SCALE;
  }

  /** Fork: while wrapping, records a barline drawn at measure x, so justifying its line can move it. */
  private recordBar(bar: SVGPathElement, x: number, closing: boolean): void {
    if (!this.measure) return;
    this.measure.bars.push({ el: bar, x });
    if (closing) this.measure.closingBarX = x;
  }

  /** Fork: a tie to draw while wrapping: one for a whole chord. */
  private addTie(start: number, end: number): void {
    if (!this.ties.some((t) => t.start === start && t.end === end)) this.ties.push({ start, end });
  }

  /** Fork: a curve tieShape() gave, starting at x = `left` in `g`. */
  private drawCurve(g: SVGGElement, d: string, left: number): SVGPathElement {
    const tie = drawSVGPath(g, d, left, 0, 1, 1);
    tie.setAttribute('fill', this.config.noteColor);
    setStroke(tie, this.config.noteColor, TIE_STROKE * this.staffSpace);
    tie.setAttribute('stroke-linejoin', 'round');
    return tie;
  }

  /** Fork: a new, empty line of the wrapped score. */
  private newLine(): LineInfo {
    const g = createSVGGroupChild(this.musicG);
    g.setAttribute('data-line', `${this.lines.length}`);
    if (!this.lines.length) this.drawFirstSignatures(g);
    const line: LineInfo = { g, measures: [], hairpins: [] };
    this.lines.push(line);
    return line;
  }

  /** Fork: starts the group that the measure beginning with `block` is drawn into. */
  private startMeasure(block: JianpuBlock): void {
    const line = this.lines[this.lines.length - 1];
    const g = createSVGGroupChild(line.g);
    g.setAttribute('data-measure', `${Math.floor(block.measureNumber)}`);
    // line -1 until placed: justifying the line before must not take it (or what ends in it) for its own.
    this.measure = { g, number: Math.floor(block.measureNumber + 1e-6), line: -1, offset: 0,
                     blocks: [], bars: [], beams: [], syllables: [], under: [],
                     closeLeft: 0, closeWidth: this.barWidth(), clear: this.clearance(block),
                     newMeter: !!this.newMeterAt(block) };
  }

  /** Fork: puts the measures drawn in this pass onto lines, on this part's own columns. */
  private placeDrawnMeasures(): void {
    const drawn = this.unplaced;
    this.unplaced = [];
    if (drawn.length) JianpuSVGRender.layOut([this], drawn.map((f) => [f]), false);
  }

  /**
   * Fork: a syllable as spaceSyllables() takes it, on column `at`, in part
   * `part`. Its text stays right of the staff's left edge; its verse number
   * may hang in the gutter before that, as LilyPond's does in the margin.
   */
  private syllableExtent(s: DrawnSyllable, at: number, part: number): Syllable {
    const left = s.at - s.x;
    const stanza = s.stanza ? left + this.staffSpace * STANZA_PADDING + s.stanza.width : 0;
    return { at, lane: `${part}:${s.verse}`, left, right: s.x + s.width - s.at,
             reach: Math.max(left, stanza - this.staffStartX() + 1), hyphen: s.hyphen };
  }

  /**
   * Fork: moves what line `k` holds to where its line.shift puts it -- each
   * block and barline by where it starts -- and then draws what spans between
   * blocks with the new positions: beams, slurs and ties, the hairpins that
   * end on this line, and the line's bar number.
   */
  private applyLine(k: number): void {
    const line = this.lines[k];
    const shift = line.shift!;
    for (const m of line.measures) {
      const at = (x: number) => shift(m, x);
      for (const b of m.blocks) b.g.setAttribute('transform', `translate(${at(b.x)}, 0)`);
      for (const bar of m.bars) {
        bar.el.setAttribute('transform', `translate(${bar.x + at(bar.at ?? bar.x)}, 0) scale(1, ${this.barScaleY()})`);
      }
      for (const beam of m.beams) {
        this.drawBeamGroup(beam.group, beam.anchors.map((a) => ({ x: a.x + at(a.at), width: a.width })), m.g);
      }
    }
    const ss = this.staffSpace;
    this.tempoY = TEMPO.y * ss;
    this.overhead = [];
    this.settle(k);
    const incoming = this.drawSlurs(k);
    this.drawMarks(k);
    this.drawBarNumber(k, incoming);
    this.drawRepeats(k);
    this.drawTuplets(k);
    this.placeTempos(k);
    this.placeKeys(k);
    if (this.tempoY < TEMPO.y * ss) this.placeFirstSignatures(TEMPO.y * ss - this.tempoY);
  }

  /** Fork: notes on line `k` reach up to `y` between `left` and `right`: the tempo mark and the keys above them stay clear. */
  private keepAbove(k: number, left: number, right: number, y: number): void {
    if (k === 0 && left < this.staffStartX(0) + this.tempoRight) this.tempoY = Math.min(this.tempoY, y);
    this.overhead.push({ left, right, y });
  }

  /** Fork: the tempos that take over on line `k`, over the new time signature or else the first note, clear of what is there. */
  private placeTempos(k: number): void {
    const ss = this.staffSpace;
    for (const m of this.lines[k].measures.filter((measure) => measure.tempo)) {
      const { el, width } = m.tempo!;
      el.removeAttribute('display');
      const xOf = (b: MeasureFrame['blocks'][0]) => m.offset + b.x + this.lines[k].shift!(m, b.x);
      const left = xOf(m.blocks[0]) - (m.newMeter ? m.clear : 0);
      const right = left + width;
      const dots = Math.max(0, ...m.blocks.filter((b) => xOf(b) < right).map((b) => b.octave));
      const y = Math.min(m.newMeter ? TEMPO.y : 0, TEMPO_OVER_DIGITS[Math.min(dots, 2)],
                         ...this.overhead.filter((o) => o.left < right && o.right > left).map((o) => o.y / ss)) * ss;
      el.setAttribute('transform', `translate(${left - m.offset}, ${y - TEMPO.y * ss})`);
      this.overhead.push({ left, right, y: y + (KEY.yOverTempo - TEMPO.y) * ss });
      if (k === 0) this.roomAbove(-y + (TEMPO.y - TEMPO.stemTop) * ss);
    }
  }

  /**
   * Fork: the keys that take over on line `k`: centred over the barline before them, or over the staff's
   * left edge where the line begins with one, clear of what stands under them.
   */
  private placeKeys(k: number): void {
    const ss = this.staffSpace;
    const line = this.lines[k];
    line.measures.forEach((m, i) => {
      if (!m.key) return;
      m.key.el.removeAttribute('display');
      const before = line.measures[i - 1];
      const bar = before ? before.offset + before.closingBarX! + line.shift!(before, before.closingBarX!) : this.staffStartX(k);
      const left = Math.max(0, bar - m.key.width / 2);
      const right = left + m.key.width;
      const rise = Math.min(0, ...this.overhead.filter((o) => o.left < right && o.right > left).map((o) => o.y - KEY.y * ss));
      m.key.el.setAttribute('transform', `translate(${left - m.offset}, ${rise})`);
      if (k === 0) this.roomAbove(-rise + (KEY.cap + KEY.below[splitKey(m.key.caption).sign] - KEY.y) * ss);
    });
  }

  /**
   * Fork: what wrapped line k has of each tie and slur, which LilyPond draws alike:
   * raised where octave dots, marks or a whole tuplet's bracket under it are in the
   * way, and under the marks that do not go below it. Returns the tops of those that
   * come in from the line before.
   */
  private drawSlurs(k: number): number[] {
    const ss = this.staffSpace;
    const line = this.lines[k];
    const incoming: number[] = [];
    const slurs = this.ties.concat(this.jianpuInfo.slurs ?? []);
    if (!slurs.length) return incoming;
    const at = (t: number, u: number) => Math.abs(t - u) < 1e-6;
    const blocks = line.measures.reduce<Array<{ m: MeasureFrame; b: MeasureFrame['blocks'][0]; t: number; x: number; head: number;
                                                octave: number; top: number }>>(
      (all, m) => all.concat(m.blocks.map((b) => ({
        m, b, t: b.t, head: b.head, octave: b.octave, x: m.offset + b.x + line.shift!(m, b.x),
        top: headTop(b.octave, b.marks.filter((name) => MARKS[name].slur === 'over')),
      }))), []);
    for (const slur of slurs) {
      const under = blocks.filter((b) => b.t > slur.start - 1e-6 && b.t < slur.end + 1e-6);
      if (!under.length) continue;
      const first = under[0];
      const last = under[under.length - 1];
      const begins = at(first.t, slur.start);
      const ends = at(last.t, slur.end);
      const left = begins ? first.x + TIE_X * ss : this.staffStartX();
      const right = ends ? last.x + TIE_X * ss : line.end! - 1;
      if (right - left <= 1) continue;
      const isEnd = (b: typeof first) => at(b.t, slur.start) || at(b.t, slur.end);
      // its ends are above their octave dots as it is
      const clear = under.filter((b) => (isEnd(b) ? b.top < headTop(b.octave, []) : b.top < 0))
        .map((b) => ({ x: b.x / ss + TIE_X, y: b.top }));
      for (const tuplet of this.jianpuInfo.tuplets ?? []) {
        const inside = under.filter((b) => b.t > tuplet.start - 1e-6 && b.t < tuplet.end - 1e-6);
        // the last note is under the slur too, unless the slur ends before it
        if (!inside.length || tuplet.start < slur.start - 1e-6
            || blocks.some((b) => b.t > slur.end + 1e-6 && b.t < tuplet.end - 1e-6)) continue;
        const y = tupletY(Math.min(...inside.map((b) => b.top)));
        clear.push({ x: inside[0].x / ss - TUPLET.overhang, y });
        clear.push({ x: inside[inside.length - 1].x / ss + inside[inside.length - 1].head + TUPLET.overhang, y });
      }
      const width = (right - left) / ss;
      const octave = Math.max(begins ? first.octave : 0, ends ? last.octave : 0);
      const { d, top, yAt } = tieShape(width, octave, ss,
        clear.map((o) => ({ x: Math.max(0, Math.min(width, o.x - left / ss)), y: o.y })));
      const curve = this.drawCurve(first.m.g, d, left - first.m.offset);
      curve.setAttribute(this.ties.indexOf(slur) < 0 ? 'data-slur' : 'data-tie', `${slur.start}`);
      for (const { b, x } of under.filter((u) => u.b.marks.length)) {
        const middle = (x - left) / ss + TIE_X;
        const outside = b.marks.findIndex((name, i) => MARKS[name].slur === 'under' || (MARKS[name].slur === 'around'
          && (at(b.t, slur.start) || at(b.t, slur.end)
              || headTop(b.octave, b.marks.slice(0, i + 1)) < yAt(middle) + SLUR_OUTER)));
        if (outside < 0) continue;
        const { half } = MARKS[b.marks[outside]];
        b.outside = Math.min(b.outside, outside);
        b.over = Math.min(b.over, yAt(middle - half) - SLUR_OUTER, yAt(middle) - SLUR_OUTER, yAt(middle + half) - SLUR_OUTER);
      }
      if (!begins) incoming.push(top * ss);
      if (k === 0) this.roomAbove(-top * ss);
      const covered = (this.staffStartX(0) + this.tempoRight - left) / ss;   // how much of it the tempo mark is over
      this.keepAbove(k, left, right, (yAt(Math.min(width / 2, covered)) - SLUR_TO_TEMPO) * ss);
    }
    return incoming;
  }

  /** Fork: the marks above wrapped line k's notes, once its slurs are drawn. */
  private drawMarks(k: number): void {
    const ss = this.staffSpace;
    for (const m of this.lines[k].measures) {
      for (const b of m.blocks.filter((block) => block.marks.length)) {
        const inside = stackMarks(b.marks.slice(0, b.outside), marksBase(b.octave));
        const outside = stackMarks(b.marks.slice(b.outside), Math.min(b.over, inside.top));
        inside.ys.concat(outside.ys).forEach((y, i) => {
          const { d, stroke } = MARKS[b.marks[i]];
          const path = drawSVGPath(b.g, d, b.x + TIE_X * ss, y * ss, ss, ss);
          path.setAttribute('data-mark', b.marks[i]);
          path.setAttribute('fill', stroke ? 'none' : this.config.noteColor);
          if (stroke) setStroke(path, this.config.noteColor, stroke);
        });
        if (k === 0) this.roomAbove(-outside.top * ss);
        const reach = Math.max(...b.marks.map((name) => MARKS[name].half));
        const x = m.offset + b.x + this.lines[k].shift!(m, b.x) + TIE_X * ss;
        this.keepAbove(k, x - reach * ss, x + reach * ss, (outside.top - MARK_TO_TEMPO) * ss);
      }
    }
  }

  /** Fork: the brackets of wrapped line k's tuplets, as LilyPond draws them (see TUPLET). */
  private drawTuplets(k: number): void {
    const ss = this.staffSpace;
    const line = this.lines[k];
    for (const tuplet of this.jianpuInfo.tuplets ?? []) {
      for (const m of line.measures) {
        const inside = m.blocks.filter((b) => b.t > tuplet.start - 1e-6 && b.t < tuplet.end - 1e-6);
        if (!inside.length) continue;
        const last = inside[inside.length - 1];
        const at = (b: typeof last) => b.x + line.shift!(m, b.x);
        const left = at(inside[0]) - TUPLET.overhang * ss;
        const right = at(last) + (last.head + TUPLET.overhang) * ss;
        const middle = (left + right) / 2;
        const y = tupletY(Math.min(...inside.map((b) => headTop(b.octave, b.marks.slice(0, b.outside))))) * ss;
        const g = createSVGGroupChild(m.g);
        g.setAttribute('data-tuplet', `${tuplet.number}`);
        const bracket = document.createElementNS(SVGNS, 'path');
        bracket.setAttribute('d', `M ${left} ${y + TUPLET.hook * ss} V ${y} H ${middle - TUPLET.gapLeft * ss} `
          + `M ${middle + TUPLET.gapRight * ss} ${y} H ${right} V ${y + TUPLET.hook * ss}`);
        setStroke(bracket, this.config.noteColor, THIN_LINE * ss);
        bracket.setAttribute('fill', 'none');
        g.appendChild(bracket);
        drawSVGText(g, `${tuplet.number}`, middle, y + TUPLET.baseline * ss, `${TUPLET.size * ss}px`, 'normal', 'middle',
                    'alphabetic', this.config.noteColor, 1, this.config.textFontFamily).setAttribute('font-style', 'italic');
        if (k === 0) this.roomAbove(-y);
        this.keepAbove(k, m.offset + left, m.offset + right, y - TUPLET.toTempo * ss);
      }
    }
  }

  /**
   * Fork: puts measures onto lines, the same line breaks for all of `live`: `rows` holds each measure as
   * every part drew it. Returns whether the parts' lines are to be stacked as systems: they are when
   * `stackable`, unless a measure is wider than a line.
   */
  private static layOut(live: JianpuSVGRender[], rows: Array<Array<{ m: MeasureFrame; width: number } | undefined>>,
                        stackable: boolean): boolean {
    const staffSpace = live[0].staffSpace;
    const barWidth = live[0].barWidth();
    const lineStartX = live[0].lineStartX;
    const firstLead = live[0].firstLead;
    const lineWidth = Math.min(...live.map((r) => r.config.lineWidth));
    const shortest = commonShortestOf(rows.map((frames) => frames.reduce<number[]>(
      (lengths, f) => (f ? lengths.concat(f.m.blocks.map((b) => b.length)) : lengths), [])));

    // Each measure, as all the parts share it: its columns, where each column
    // starts with nothing stretched, where its closing barline is, and how wide
    // it is with the room after that barline (the widest any part needs).
    const measures = rows.map((frames) => {
      const blocks: PartBlock[][] = frames.map((f) => {
        if (!f || !f.m.blocks.length) return [];
        const start = f.m.blocks[0].t;
        return f.m.blocks.map((b) => ({ t: b.t - start, length: b.length, head: b.head, min: b.min }));
      });
      const length = Math.max(...blocks.map((bs) => bs.reduce((end, b) => Math.max(end, b.t + b.length), 0)));
      const columns = measureColumns(blocks, length, shortest, staffSpace);
      const xs = [0];
      for (const s of columns.springs) xs.push(xs[xs.length - 1] + Math.max(s.ideal, s.min));
      const closeWidth = Math.max(barWidth, ...frames.map((f) => (f ? f.m.closeWidth : 0)));
      const closeX = xs[xs.length - 1] + closeWidth - barWidth / 2;
      const after = Math.max(...frames.map((f) => (f ? f.width - (f.m.closingBarX ?? f.width) : 0)));
      // Every part's syllables, each on the shared column its note starts at.
      const syllables: Syllable[] = [];
      frames.forEach((f, p) => {
        if (!f) return;
        for (const s of f.m.syllables) {
          const t = f.m.blocks[s.block].t - f.m.blocks[0].t;
          const c = columns.times.findIndex((ct) => Math.abs(ct - t) < 1e-6);
          syllables.push(live[p].syllableExtent(s, Math.max(0, c), p));
        }
      });
      const width = closeX + after;
      return { frames, columns, xs, closeX, width, offset: 0, springs: columns.springs, syllables,
               after: width - xs[xs.length - 1] };
    });
    // Holds a line's springs out as far as its lyrics need (see spaceSyllables): `lead` is how far its
    // first column must move right, `widening` how much longer all this makes the line.
    const sung = measures.some((m) => m.syllables.length > 0);
    const spaceLyrics = (line: typeof measures) => {
      const opening = Math.max(0, ...(line.length ? line[0].frames : []).map((f, p) => live[p].openingLead(f?.m)));
      if (!sung) return { lead: opening, widening: opening };
      const lead = Math.max(opening,
                            spaceSyllables(line, 2 * staffSpace, WORD_GAP * staffSpace, HYPHEN_GAP * staffSpace));
      return { lead, widening: lead + lineGrowth(line.map((m) => m.springs), 0, 0, 0) };
    };

    // Line breaks. A measure fits if its closing barline does; the space after that only matters mid-line.
    const lines: Array<typeof measures> = [[]];
    const over = lineStartX + firstLead + measures[0].closeX + barWidth / 2 + spaceLyrics([measures[0]]).widening - lineWidth;
    const cuts = live.map((r) => r.fitIndent(over));   // the same for all: they have the same indent
    let x = lineStartX + firstLead - cuts[0];
    for (const m of measures) {
      const line = lines[lines.length - 1];
      if (line.length > 0
          && x + m.closeX + barWidth / 2 + spaceLyrics([...line, m]).widening > lineWidth) {
        lines.push([]);
        x = lineStartX;
      }
      m.offset = x;
      lines[lines.length - 1].push(m);
      x += m.width;
    }

    // Each line stretched so that its last barline lands at the right edge (lineWidth, less half the
    // barline's own width), the way LilyPond's springs do (lily/spring.cc, lily/simple-spacer.cc): one
    // force for the whole line, each spring then as long as max(its minimum, ideal + force * k) -- a
    // column's from measureColumns(), and the room after each barline but the last its own k, half of
    // BarLine's `next-note` semi-fixed-space 0.9 (the other half is fixed; lily/staff-spacing.cc). A line
    // already too long -- one measure wider than the line -- is left as it is, and a score that fits on a
    // single line keeps its natural spacing (lily/constrained-breaking.cc, space_line).
    const justified = lines.map((line) => {
      const last = line[line.length - 1];
      const { lead } = spaceLyrics(line);
      const natural = last.offset + last.closeX + lead;
      const barSpring = staffSpace * 0.45;
      const bars = line.length - 1;
      const springs = line.map((m) => m.columns.springs);
      const onlyLine = lines.length === 1;
      const force = onlyLine ? 0 : lineForce(springs, lineWidth - barWidth / 2 - natural, barSpring, bars);
      const end = natural + lineGrowth(springs, force, barSpring, bars) + barWidth / 2;
      let before = lead;
      // How far each column, and the closing barline, of each measure has moved.
      const moved = line.map((m, i) => {
        const shifts = [before];
        for (const s of m.columns.springs) shifts.push(shifts[shifts.length - 1] + springGrowth(s, force));
        before = shifts[shifts.length - 1] + (i < bars ? force * barSpring : 0);
        return shifts;
      });
      return { end, moved };
    });
    // 只在每个声部都归它排、且没有一行比行宽还宽时叠成系统：一小节宽过一行时各声部的 SVG
    // 都比谱表宽，各自横向滚动；叠在一起的几个滚动条互相盖住、各滚各的，同一系统里的声部
    // 就错开了。这时退回 V2g 的样子——仍按共享的列对齐，但各声部一个接一个地排。
    // 容差一个线宽：两端对齐压到弹簧下限时行尾会多出零点几像素，那不算放不下。
    const stack = stackable && justified.every(({ end }) => end <= lineWidth + barWidth / 2 + 1e-6);
    live.forEach((r, p) => {
      r.barNumbers = !stack || p === 0;   // LilyPond numbers a system once, over its top staff
      if (stack && p > 0) r.dropKeyAndTempo();   // and prints these once
    });

    lines.forEach((line, k) => {
      const { end, moved } = justified[k];
      live.forEach((r, p) => {
        const lineInfo = k === 0 ? r.lines[0] : r.newLine();
        // Where each of this part's points now is, relative to where it was drawn:
        // a block by the column it starts at, the closing barline by the measure's.
        const disps = new Map<MeasureFrame, (at: number) => number>();
        line.forEach((m, i) => {
          const f = m.frames[p];
          if (!f) return;
          const frame = f.m;
          if (frame.g.parentNode !== lineInfo.g) lineInfo.g.appendChild(frame.g);
          if (stack && p > 0 && frame.key && frame.key.caption === m.frames[0]?.m.key?.caption) {
            frame.key.el.remove();   // printed once, over the top part
            frame.key = undefined;
          }
          frame.line = k;
          frame.offset = m.offset;
          frame.g.setAttribute('transform', `translate(${frame.offset}, 0)`);
          lineInfo.measures.push(frame);
          const start = frame.blocks.length ? frame.blocks[0].t : 0;
          const column = (t: number) => {
            const c = m.columns.times.findIndex((ct) => Math.abs(ct - (t - start)) < 1e-6);
            return c < 0 ? 0 : c;
          };
          const byBlock = frame.blocks.map((b) => {
            const c = column(b.t);
            return { x: b.x, disp: m.xs[c] + moved[i][c] - b.x };
          });
          const closing = frame.closingBarX;
          const closingDisp = closing === undefined ? 0 : m.closeX + moved[i][moved[i].length - 1] - closing;
          disps.set(frame, (at: number) => {
            if (closing !== undefined && at > closing - 1e-6) return closingDisp;
            let disp = 0;
            for (const b of byBlock) {
              if (b.x < at + 1e-6) disp = b.disp;
            }
            return disp;
          });
        });
        lineInfo.end = end;
        lineInfo.shift = (m: MeasureFrame, at: number) => disps.get(m)!(at);
        r.applyLine(k);
      });
    });
    return stack;
  }

  /**
   * Fork: lays out the parts of one score together, as LilyPond spaces a
   * system: every measure on shared columns (see measureColumns()), so that
   * notes that start together line up and every part's barlines fall in the
   * same place; the same line breaks for all; and each line justified once,
   * for all of them. Line k of every part then goes into system k, the parts
   * in order, one below the other (see stackSystem()). Each part keeps its
   * own SVG, all of them the same size and in the same coordinates: whoever
   * holds them lays them on top of each other. Takes the renderers made with
   * lineWidth and layoutLater, after they have drawn; ignores any other.
   * Returns whether it laid them out as one system. It does not when it laid
   * out each part on its own (see below), when some of `parts` were not its
   * to lay out, or when a measure is wider than a line, so that every part
   * scrolls sideways on its own; the parts are then each stacked as before,
   * to be shown one below the other.
   */
  public static alignSystem(parts: JianpuSVGRender[]): boolean {
    const live = parts.filter((r) => !r.destroyed && r.wraps() && r.config.layoutLater);
    if (!live.length) return false;
    // A measure is matched across the parts by its number. That is only sound when a
    // number names the same span of time in every part: each part numbers a measure
    // once, and every part that has measure n starts it at the same time. Otherwise
    // (a pickup in one part only, different time signatures, an OMR measure of the
    // wrong length) -- or when nothing was drawn -- each part is laid out on its own,
    // as before parts were aligned.
    const drawn = live.map((r) => {
      const frames = new Map<number, { m: MeasureFrame; width: number }>();
      for (const f of r.unplaced) {
        if (frames.has(f.m.number)) return null;
        frames.set(f.m.number, f);
      }
      return frames;
    });
    const starts = new Map<number, number>();
    const matched = drawn.every((frames) => frames !== null && Array.from(frames.values()).every(({ m }) => {
      const t = m.blocks.length ? m.blocks[0].t : NaN;
      const seen = starts.get(m.number);
      if (seen === undefined) starts.set(m.number, t);
      return Math.abs((seen ?? t) - t) < 1e-6;
    }));
    if (!matched || !starts.size) {
      for (const r of live) {
        r.placeDrawnMeasures();
        r.finishPass(0, 0);   // while wrapping it takes the width from the lines
      }
      return false;
    }
    const lineStartX = Math.max(...live.map((r) => r.lineStartX));
    const firstLead = Math.max(...live.map((r) => r.firstLead));
    live.forEach((r) => {
      r.unplaced = [];
      r.lineStartX = lineStartX;
      r.firstLead = firstLead;
      r.setLineWidth(lineStartX);
      r.placeFirstSignatures();
    });
    const numbers = Array.from(starts.keys()).sort((a, b) => a - b);
    const stack = JianpuSVGRender.layOut(live, numbers.map((n) => drawn.map((frames) => frames!.get(n))),
                                         live.length === parts.length);
    // Hairpins left open are settled before the lines are measured: dropping their marks changes the bounds.
    for (const r of live) r.finishOpenHairpin();
    // While wrapping, finishPass() takes the width from the lines and ignores the height before.
    if (!stack) {
      for (const r of live) r.finishPass(0, 0);
      return false;
    }
    for (const r of live) r.placeLyrics();
    JianpuSVGRender.stackSystem(live);
    for (const r of live) r.finishPass(0, 0, true);
    // Every SVG as tall as the lowest part needs, so that they lie on top of each other.
    const height = Math.max(...live.map((r) => r.height));
    for (const r of live) {
      r.height = height;
      r.updateLayout();
    }
    return true;
  }

  /**
   * Fork: stackSystem() on paper: where line k of part p goes, in SVG y, by
   * the rules of paper.ts. Also draws the sheets, in the first part's SVG --
   * the one that lies under the others.
   */
  private static placeOnSheets(parts: JianpuSVGRender[], boxes: Array<Array<{ top: number; bottom: number }>>): number[][] {
    const top = parts[0];
    const ss = top.staffSpace;
    const systems: SystemBox[] = [];
    const offsets: number[][] = [];   // of each part's staff in system k, from the first one's; staff spaces
    for (let k = 0; k < Math.max(...parts.map((r) => r.lines.length)); k++) {
      const system: SystemBox = { top: 0, bottom: 0, span: 0, lyrics: false, sung: false };
      let above: { y: number; bottom: number; sung: boolean } | null = null;
      offsets[k] = parts.map((r, p) => {
        const box = boxes[p][k];
        if (!box) return 0;
        const inkTop = Math.min(box.top, 0) / ss;
        const y: number = above
          ? above.y + Math.max(STAFF_PITCH, above.bottom - inkTop + (above.sung ? 1.5 : 1)) : 0;
        above = { y, bottom: box.bottom / ss, sung: r.sings(k) };
        system.top = Math.min(system.top, y + inkTop);
        system.bottom = Math.max(system.bottom, y + box.bottom / ss);
        system.span = y;
        system.lyrics = system.lyrics || r.sung;
        system.sung = above.sung;
        return y;
      });
      systems.push(system);
    }
    const placed = paginate(systems, top.musicTop() / ss);
    const pages = placed.length ? placed[placed.length - 1].page + 1 : 1;
    for (const r of parts) r.linePages = placed.map((s) => s.page);
    top.drawSheets(pages);
    const height = (pages * (PAGE_HEIGHT + PAGE_GAP) - PAGE_GAP) * ss;
    for (const r of parts) r.sheetsHeight = height;
    return parts.map((_r, p) => placed.map((s, k) => (s.page * (PAGE_HEIGHT + PAGE_GAP) + s.y + offsets[k][p]) * ss));
  }

  /** Fork: the sheets of paper and, from the second on, their page numbers: outer corner, as LilyPond's. */
  private drawSheets(count: number): void {
    const ss = this.staffSpace;
    const sheets = this.sheetsG;
    if (!sheets) return;
    sheets.replaceChildren();
    for (let page = 0; page < count; page++) {
      const y = page * (PAGE_HEIGHT + PAGE_GAP) * ss;
      const sheet = document.createElementNS(SVGNS, 'rect');
      sheet.setAttribute('x', '0.5');
      sheet.setAttribute('y', `${y + 0.5}`);
      sheet.setAttribute('width', `${this.layoutWidth - 1}`);
      sheet.setAttribute('height', `${PAGE_HEIGHT * ss - 1}`);
      sheet.setAttribute('class', 'jp-sheet');
      sheet.setAttribute('fill', 'none');
      sheet.setAttribute('stroke', this.config.noteColor);
      sheet.setAttribute('stroke-opacity', '0.25');
      sheets.appendChild(sheet);
      if (page === 0) continue;
      const left = page % 2 === 1;
      const number = drawSVGText(sheets, String(page + 1), left ? PAGE_MARGIN * ss : this.config.lineWidth,
        y + PAGE_NUMBER_Y * ss, `${this.numberFontSize}px`, 'normal', left ? 'start' : 'end', 'alphabetic',
        this.config.noteColor, 1, this.config.textFontFamily);
      number.setAttribute('data-page-number', String(page + 1));
    }
  }

  /**
   * Fork: stacks the lines of the parts alignSystem() laid out, system by
   * system: in system k line k of each part, in order. As in LilyPond's PDF
   * (jianpu-ly's staves), the staves of a system sit closer together than
   * the systems do -- about 9 staff spaces from one part's digits to the
   * next's, against about 12 from the last part of a system to the first of
   * the next -- so a system's staves sit at 3/4 of the pitch between
   * systems, the pitch stackLines() keeps between the lines of one part.
   * Either is widened, as there, when what hangs below one line and what
   * rises above the next need the room. Coordinates are the SVG's,
   * which all the parts share; each part's lines are drawn from its own
   * musicTop(). A system is marked by a thin line down its left edge, from
   * the middle of its first staff to that of its last (LilyPond's
   * SystemStartBar, on staves without lines).
   */
  private static stackSystem(parts: JianpuSVGRender[]): void {
    const noteHeight = parts[0].config.noteHeight;
    const between = noteHeight * 4;
    const within = between * 3 / 4;
    // Below a line with lyrics more, so that they read as that line's: see stackLines(). Within a
    // system LilyPond's Lyrics keep `nonstaff-unrelatedstaff-spacing` padding 1.5 from the next staff.
    const gapBelow = (r: JianpuSVGRender, k: number, last: boolean) => (!r.sings(k) ? noteHeight * 0.6
      : (last ? LYRIC_LINE_GAP : 1.5) * r.staffSpace);
    // Measure every line before moving any: each move would force a new layout.
    const boxes = parts.map((r) => r.lines.map((line) => {
      try {
        const box = line.g.getBBox();
        return { top: box.y, bottom: box.y + box.height };
      } catch (e) {
        return { top: 0, bottom: 0 };   // not rendered
      }
    }));
    const lineCount = Math.max(...parts.map((r) => r.lines.length));
    const at: number[][] = parts.map(() => []);   // where line k of part p sits, in SVG y
    parts.forEach((r) => { r.musicBottom = null; });
    const sheets = parts[0].config.paper ? JianpuSVGRender.placeOnSheets(parts, boxes) : null;
    let previous: { y: number; bottom: number; gap: number } | null = null;
    for (let k = 0; k < lineCount; k++) {
      parts.forEach((r, p) => {
        const box = boxes[p][k];
        if (!box) return;
        let y = r.musicTop();
        if (previous) {
          y = sheets ? sheets[p][k] : Math.max(previous.y + (p === 0 ? between : within), previous.y + previous.bottom - box.top + previous.gap);
        }
        at[p][k] = y;
        r.lines[k].g.setAttribute('transform', `translate(0, ${y - r.musicTop()})`);
        r.reachDown(y - r.musicTop(), box);
        previous = { y, bottom: box.bottom, gap: gapBelow(r, k, p === parts.length - 1) };
      });
    }
    if (parts.length < 2) return;
    // 系统起始竖线画在最上面那个声部里；它的坐标从自己的 musicTop() 算起
    const top = parts[0];
    const last = parts.length - 1;
    const half = BAR_HALF * top.staffSpace;
    for (let k = 0; k < lineCount; k++) {
      const y0 = at[0][k];
      const y1 = at[last][k];
      if (y0 === undefined || y1 === undefined) continue;
      const x = top.staffStartX(k);
      const bar = document.createElementNS(SVGNS, 'path');
      bar.setAttribute('d', `M ${x} ${y0 - top.musicTop()} V ${y1 - top.musicTop()}`);
      setStroke(bar, top.config.noteColor, THIN_LINE * top.staffSpace);
      bar.setAttribute('data-system-start', `${k}`);
      top.musicG.appendChild(bar);
      top.reachDown(y1 - top.musicTop(), { top: -half, bottom: half });
    }
  }

  /**
   * Fork: draws the hairpins that end on line `k`, now that it is justified
   * (and so is every line before it). Where a line break falls in between,
   * each is drawn as LilyPond draws it: as a piece on each line, its ends as
   * open as LilyPond's are (see below).
   */
  private settle(k: number): void {
    // A piece carried over from the line before starts where LilyPond's staff does:
    // the bar number's right edge (see drawBarNumber).
    const lineStart = this.staffStartX();
    // Where measure-relative x, moving with the block that starts at `at`, now is on its line.
    const onLine = (m: MeasureFrame, x: number, at: number) => m.offset + x + this.lines[m.line].shift!(m, at);
    this.pendingHairpins = this.pendingHairpins.filter((h) => {
      if (h.to.line !== k) return true;
      // In line coordinates: a line's group is only ever moved vertically.
      const gap = this.config.noteHeight * HAIRPIN_GAP_FACTOR;
      const lineEnd = (j: number) => this.lines[j].end! - gap;
      const xFrom = onLine(h.from, h.xFrom, h.fromAt);
      const xTo = onLine(h.to, h.xTo, h.toAt);
      const pieces: Array<[number, number, number]> = [];   // line, from x, to x
      // One that closes on a measure's first note ends before the barline there (LilyPond's
      // `to-barline`), so at the end of the line before when that measure starts a line.
      const before = this.lines[k].measures[this.lines[k].measures.indexOf(h.to) - 1];
      const toBar = h.from !== h.to && h.toAt <= h.to.blocks[0].x + 1e-6;
      const last = toBar && !before ? k - 1 : k;
      let end = xTo;
      if (toBar) {
        end = (before ? onLine(before, before.closeLeft, before.closingBarX ?? before.closeLeft)
                      : this.lines[last].end! - this.barWidth()) - HAIRPIN_TO_BAR * this.staffSpace;
      }
      for (let j = h.from.line; j <= last; j++) {
        pieces.push([j, j === h.from.line ? xFrom : lineStart, j === last ? end : lineEnd(j)]);
      }
      // How far each piece is open at its ends is fixed, not shared out by length
      // (lily/hairpin.cc): a crescendo carried on to the next line ends 2/3 open and
      // the piece that picks it up starts 1/3 open; a decrescendo the other way round.
      pieces.forEach(([j, x0, x1], n) => {
        const first = n === 0;
        const last = n === pieces.length - 1;
        const openings: [number, number] = h.direction === '>'
          ? [first ? 1 : 2 / 3, last ? 0 : 1 / 3]
          : [first ? 0 : 1 / 3, last ? 1 : 2 / 3];
        const el = this.drawHairpin({ direction: h.direction, xFrom: x0 }, x1, this.lines[j].g, openings);
        if (el) this.lines[j].hairpins.push({ x0, x1, y: 0, open: openings, el });
      });
      return false;
    });
  }

  /** Fork: where LilyPond's staff begins on wrapped line `k`: 2 staff spaces before its first note, the first line's at the indent. */
  private staffStartX(k = 1): number {
    return this.lineStartX + ((k === 0 ? this.indent : 0) - 2) * this.staffSpace;
  }

  /** Fork: makes sure the first line has room for what rises `rise` px above its digits' centre. */
  private roomAbove(rise: number): void {
    if (this.config.paper) return;   // firstStaffY() has it
    this.topRoom = Math.max(this.topRoom, rise + 1.5 * this.staffSpace - 3.7 * this.config.noteHeight);
  }

  /**
   * Fork: while wrapping, the key, time signature and tempo at the head of the
   * first line, as LilyPond prints them (see KEY, TIME, TEMPO), and the room
   * they take before its first note (firstLead). In a group whose x = 0 is the
   * left edge of the staff.
   */
  private drawFirstSignatures(line: SVGGElement): void {
    const ss = this.staffSpace;
    const g = createSVGGroupChild(line);
    g.setAttribute('data-first-signatures', '');

    const { width } = this.drawMeter(g, this.currentTimeSignature, TIME.x * ss);

    const tempo = this.drawsTempo();
    this.tempoRight = 0;
    if (tempo) {
      this.tempoRight = TIME.x * ss + this.drawTempo(g, TIME.x * ss).width;
    }

    this.keyWidth = this.drawKey(g, tempo ? KEY.yOverTempo : KEY.y).width;
    this.firstLead = (this.indent + TIME.x) * ss + width;
    this.placeFirstSignatures();
  }

  /** Fork: a time signature with its left edge at `left`, one figure above the other. */
  private drawMeter(container: SVGGElement, meter: TimeSignatureInfo, left: number): { g: SVGGElement; width: number } {
    const ss = this.staffSpace;
    const g = createSVGGroupChild(container);
    g.setAttribute('data-signature', 'time');
    const family = this.config.timeFontFamily;
    const size = (family ? TIME.size : TIME.size * 0.69) * ss;   // digits 2 staff spaces tall either way
    const rows = [meter.numerator, meter.denominator].map((n, i) => {
      const el = drawSVGText(g, `${n}`, 0, i * 2 * ss, `${size}px`, family ? 'normal' : 'bold', 'start', 'alphabetic',
                             this.config.noteColor, 1, family || this.config.textFontFamily);
      return { el, width: measureSVGTextWidth(el, `${n}`, `${size}px`) };
    });
    const width = Math.max(...rows.map((r) => r.width));
    for (const r of rows) r.el.setAttribute('x', `${left + (width - r.width) / 2}`);
    return { g, width };
  }

  /** Fork: the current tempo's metronome mark from `x` on, where it stands over a time signature. */
  private drawTempo(container: SVGGElement, x: number): { el: SVGGElement; width: number } {
    const ss = this.staffSpace;
    const color = this.config.noteColor;
    const el = createSVGGroupChild(container);
    el.setAttribute('data-tempo', '');
    const note = document.createElementNS(SVGNS, 'path');
    const [cx, cy, sx, top] = [x + TEMPO.headX * ss, TEMPO.headY * ss, x + TEMPO.stemX * ss, TEMPO.stemTop * ss];
    note.setAttribute('d', `M ${cx + 0.52 * ss},${cy - 0.2 * ss} A ${0.58 * ss} ${0.38 * ss} -25 1 0 ${cx - 0.52 * ss},${cy + 0.2 * ss} `
      + `A ${0.58 * ss} ${0.38 * ss} -25 1 0 ${cx + 0.52 * ss},${cy - 0.2 * ss} Z `
      + `M ${sx},${cy - 0.15 * ss} V ${top} H ${sx - 0.1 * ss} V ${cy - 0.15 * ss} Z`);
    note.setAttribute('fill', color);
    el.appendChild(note);
    const words = `= ${this.currentTempoQpm}`;
    const text = drawSVGText(el, words, x + TEMPO.text * ss, TEMPO.y * ss, `${TEMPO.size * ss}px`, 'normal', 'start', 'alphabetic',
                             color, 1, this.config.textFontFamily);
    return { el, width: TEMPO.text * ss + measureSVGTextWidth(text, words, `${TEMPO.size * ss}px`) };
  }

  /** Fork: the current key's caption from x = 0 on, its foot `y` staff spaces from the digits' middle. */
  private drawKey(container: SVGGElement, y: number): { el: SVGGElement; width: number } {
    const ss = this.staffSpace;
    const color = this.config.noteColor;
    const el = createSVGGroupChild(container);
    el.setAttribute('data-signature', 'key');
    const caption = splitKey(this.keyCaption());
    const baseline = (y - KEY.below[caption.sign]) * ss;
    const name = drawSVGText(el, caption.text, 0, baseline, `${KEY.size * ss}px`, 'normal', 'start', 'alphabetic', color, 1,
                             this.config.textFontFamily);
    let width = measureSVGTextWidth(name, caption.text, `${KEY.size * ss}px`);
    const sign = accidental(caption.sign);
    if (sign) {
      const scale = KEY.signScale * ss;
      const path = drawSVGPath(el, sign.d, width + KEY.signGap[caption.sign] * ss, baseline, scale, scale);
      path.setAttribute('fill', color);
      path.setAttribute('fill-rule', caption.sign === 2 ? 'evenodd' : 'nonzero');
      width += (KEY.signGap[caption.sign] + (caption.sign === 1 ? 1.39 : 1.01)) * ss;
    }
    return { el, width };
  }

  /** Fork: puts the first line's signatures at its staff's left edge, the key and tempo `lift` px higher than usual. */
  private placeFirstSignatures(lift = 0): void {
    const g = this.musicG.querySelector(':scope > g > g[data-first-signatures]');
    const key = g?.querySelector('[data-signature="key"]');
    if (!g || !key) return;
    const left = this.staffStartX(0);
    g.setAttribute('transform', `translate(${left}, 0)`);
    // Centred on the staff's left edge, as long as that leaves it on the drawing.
    key.setAttribute('transform', `translate(${Math.max(-this.keyWidth / 2, -left)}, ${-lift})`);
    g.querySelector('[data-tempo]')?.setAttribute('transform', `translate(0, ${-lift})`);
    this.roomAbove(lift + ((KEY.cap + KEY.below[this.firstKeySign]) - (this.drawsTempo() ? KEY.yOverTempo : KEY.y)) * this.staffSpace);
  }

  /** Fork: a lower part of a system: the key and tempo stand once, over its top part. */
  private dropKeyAndTempo(): void {
    this.tempoRight = 0;
    this.musicG.querySelectorAll('[data-first-signatures] > [data-signature="key"], [data-tempo]').forEach((el) => el.remove());
  }

  /**
   * Fork: gives up as much of the first line's indent as its first measure
   * runs past the line's end (`over`, in pixels), and returns how much that
   * was: on a line as narrow as a panel the indent must not be what makes the
   * score scroll sideways. A staff of LilyPond's length keeps it, as there.
   */
  private fitIndent(over: number): number {
    if (this.config.staffLength > 0) return 0;
    const cut = Math.min(Math.max(0, over), this.indent * this.staffSpace);
    if (cut > 0) {
      this.indent -= cut / this.staffSpace;
      this.firstLead -= cut;
      this.placeFirstSignatures();
    }
    return cut;
  }

  /** The key's caption: the caller's own, as the pitch class alone loses the mode and the spelling. See KeySignatureInfo.label. */
  private keyCaption(): string {
    return this.currentKeyLabel ?? `1=${PITCH_CLASS_NAMES[this.currentKey % 12] ?? 'C'}`;
  }

  /**
   * Fork: the room a wrapped line keeps before its first note for the bar
   * number: the widest number this score prints, and the 2 staff spaces that
   * LilyPond leaves between the staff's left edge -- where the number ends --
   * and the first note. The PDF hangs the number in the page margin; here
   * the left edge of the SVG is that margin. At least the old left margin,
   * which holds the first note's accidental.
   */
  private barNumberGutter(): number {
    if (this.config.paper) return (PAGE_MARGIN + 2) * this.staffSpace;   // it hangs in the sheet's margin
    let last = 1;
    this.jianpuModel.jianpuBlockMap.forEach((b) => { last = Math.max(last, Math.floor(b.measureNumber + 1e-6)); });
    const widest = String(printedBarNumber(last, !!this.jianpuInfo.anacrusis));
    const probe = drawSVGText(this.musicG, widest, 0, 0, `${this.barNumberFontSize()}px`, 'normal', 'end',
                              'middle', this.config.noteColor, 1, this.config.textFontFamily);
    let width = 0;
    try {
      width = measureSVGTextWidth(probe, widest, `${this.barNumberFontSize()}px`);
    } catch (e) {
      width = 0;   // not rendered: estimate below
    }
    probe.remove();
    if (!(width > 0)) width = widest.length * 0.556 * this.barNumberFontSize();
    return Math.max(this.leftMargin, Math.ceil(width) + 1 + 2 * this.staffSpace);
  }

  /** Fork: LilyPond's BarNumber is `font-size -2`: 2^(-2/6) of the digits' size. */
  private barNumberFontSize(): number {
    return this.numberFontSize * Math.pow(2, -1 / 3);
  }

  /**
   * Fork: the bar number at the start of line `k`, as LilyPond prints it by
   * default: on every line but the first, its right edge at the staff's left
   * edge, its baseline 0.693 digit sizes above the digits' (PDF: 7.6 pt over
   * 11 pt digits) -- about level with the digits' tops. A tie coming in from
   * the line before starts right where the number ends; LilyPond then lifts
   * the number to stand on the arc's top, where it would otherwise cut through
   * the arc.
   */
  private drawBarNumber(k: number, incoming: number[]): void {
    const line = this.lines[k];
    if (k === 0 || !line.measures.length || !this.barNumbers) return;
    const n = printedBarNumber(line.measures[0].number, !!this.jianpuInfo.anacrusis)
      - this.repeats.joinedBefore(line.measures[0].number - 1);
    const size = this.barNumberFontSize();
    let y = DIGIT_BASELINE * this.staffSpace - this.numberFontSize * 0.693;
    for (const top of incoming) y = Math.min(y, top - 0.03 * this.staffSpace);
    const text = drawSVGText(line.g, `${n}`, this.staffStartX(), y, `${size}px`, 'normal', 'end', 'alphabetic',
                             this.config.noteColor, 1, this.config.textFontFamily);
    text.setAttribute('data-bar-number', `${n}`);
  }

  /**
   * Fork: stacks the lines of the wrapped score. Each sits a fixed distance
   * below the one before, or further if what hangs below that line and what
   * rises above this one (lyrics, octave dots, ties) need the room.
   */
  private stackLines(): void {
    const pitch = this.config.noteHeight * 4;
    const gap = (k: number) => (this.sings(k) ? LYRIC_LINE_GAP * this.staffSpace : this.config.noteHeight * 0.6);
    // Measure every line before moving any: each move would force a new layout.
    const boxes = this.lines.map((line) => {
      try {
        const box = line.g.getBBox();
        return { top: box.y, bottom: box.y + box.height };
      } catch (e) {
        return { top: 0, bottom: 0 };   // not rendered
      }
    });
    let y = 0;
    this.musicBottom = null;
    this.lines.forEach((line, k) => {
      if (k > 0) y += Math.max(pitch, boxes[k - 1].bottom - boxes[k].top + gap(k - 1));
      line.g.setAttribute('transform', `translate(0, ${y})`);
      this.reachDown(y, boxes[k]);
    });
  }

  /** Fork: the music reaches down to `box`, measured in a line that sits at `y`. An empty box counts for nothing. */
  private reachDown(y: number, box: { top: number; bottom: number }): void {
    if (box.bottom > box.top) this.musicBottom = Math.max(this.musicBottom ?? -Infinity, y + box.bottom);
  }

  /** Updates SVG and container dimensions */
   private updateLayout(contentWidth?: number) {
        this.width = contentWidth ?? this.width;
        if (this.config.width > 0) {
            this.width = this.config.width;
        }
   
        // 增加基线偏移量，为签名留出更多空间
        this.height = Math.max(this.height, this.config.noteHeight * 6 + this.headerHeight); // 从5增加到6
        if (this.config.height > 0) {
            this.height = this.config.height;
        }
   
        // Fork: the SVG is at least as wide as the title block. Not this.width
        // itself -- that is where the next incremental draw continues from.
        this.mainSVG.setAttribute('width', `${Math.max(this.width, this.headerMinWidth)}`);
        this.mainSVG.setAttribute('height', `${this.height}`);
        this.mainG.setAttribute('transform', `translate(0, ${this.musicTop()})`); // 增加垂直间距
   
        this.overlaySVG.setAttribute('width', '200');
        this.overlaySVG.setAttribute('height', `${this.height}`);
        this.overlayG.setAttribute('transform', `translate(0, ${this.headerHeight + this.yBaseline})`); // 签名保持原位置
   }

  /**
   * Redraws the score or highlights notes.
   * If `activeNote` is provided, highlights that note and deactivates others.
   * If `activeNote` is null/undefined, redraws any part of the score
   * not yet rendered (incremental drawing).
   * @param activeNote The note to highlight (optional).
   * @param scrollIntoView If true, scroll the view to the active note (optional).
   * @returns The x-position of the highlighted note, or -1.
   */
  /**
   * Removes the playback highlight from every currently-highlighted note,
   * leaving the score drawn exactly as it was before playback started.
   *
   * `redraw(note)` only ever clears notes *other* than the one it is about to
   * highlight, so stopping playback had no way to clear the last one: callers
   * were left either passing a deliberately non-existent note to exploit that
   * "deactivate everything else" pass, or re-rendering the whole score. This
   * is the explicit version of that intent.
   */
  public clearHighlight(): void {
    this.playingNotes.forEach((_note, id) => {
      const g = this.mainSVG.querySelector(`g[data-id="${id}"]`) as SVGGElement | null;
      if (g) {
        resetElementHighlight(g, this.config.noteColor);
      }
    });
    this.playingNotes.clear();
  }

  public redraw(
    activeNote?: NoteInfo,
    scrollIntoView?: boolean
  ): number {
    if (this.destroyed) return -1; // 已销毁：不绘制任何内容
    let activeNotePosition = -1;
    const isCompact = this.config.pixelsPerTimeStep <= 0;

    // --- Highlight Handling ---
    if (activeNote) {
        const noteId = noteElementId(activeNote.start, activeNote.pitch);

        // Deactivate previously playing notes that are not the current one
        this.playingNotes.forEach((_note, id) => { // Changed 'note' to '_note' as it's unused
            if (id !== noteId) {
                const g = this.getNoteGroup(id);
                if (g) {
                    resetElementHighlight(g, this.config.noteColor);
                }
                this.playingNotes.delete(id);
            }
        });

        // Activate the current note
        if (!this.playingNotes.has(noteId)) {
             const g = this.getNoteGroup(noteId);
             if (g) {
                highlightElement(g, this.config.activeNoteColor);
                this.playingNotes.set(noteId, activeNote);

                 // Calculate position for scrolling
                 const noteRect = g.getBoundingClientRect();
                 const svgRect = this.mainSVG.getBoundingClientRect();
                 // Position relative to the *scrollable parent's* coordinate system
                  activeNotePosition = noteRect.left - svgRect.left + this.parentElement.scrollLeft;


                 // Handle scrolling
                 const isMeasureStart = g.hasAttribute('data-is-measure-start');
                 if (scrollIntoView && (this.config.scrollType !== ScrollType.BAR || isMeasureStart)) {
                     this.scrollIntoViewIfNeeded(activeNotePosition);
                 }
             }
        }
         // Signature blinking (only in proportional mode)
         if (!isCompact && this.signaturesBlinking) {
            // Logic to stop blinking if playback moves past signature area
            // Determine signature area width (e.g., from overlayG bounds)
             const overlayRect = this.overlayG.getBoundingClientRect();
             const signatureWidthPixels = overlayRect.width;
             // Convert note start time to pixels
              const noteTimePixels = this.jianpuModel.measuresInfo.quartersToTime(activeNote.start, activeNote.start) * this.config.pixelsPerTimeStep;
             if (noteTimePixels > signatureWidthPixels) {
                  this.signaturesBlinking = false;
                  setBlinkAnimation(this.overlayG, false);
             }
         }

    }
    // --- Incremental Redrawing ---
    else {
        this.jianpuModel.update(this.jianpuInfo, this.config.defaultKey); // Ensure model is up-to-date

        // Recompute beam groups over the *whole* score every full redraw (see
        // beam_grouping.ts). This only covers the "draw everything in one
        // pass" usage this class's own incremental loop below already
        // assumes elsewhere (lastRenderedQ starts at -1 and a fresh instance
        // is what stage 3.2's SumisoraOMR integration actually creates per
        // render) -- a group whose blocks straddle two separate *partial*
        // redraw calls isn't reconciled here.
        const allBlocksInOrder = Array.from(this.jianpuModel.jianpuBlockMap.values());
        const beamGroups = computeBeamGroups(allBlocksInOrder, this.jianpuModel.measuresInfo);
        this.beamGroupByBlock = new Map();
        for (const group of beamGroups) {
            for (const block of group.blocks) this.beamGroupByBlock.set(block, group);
        }
        this.beamGroupAnchors = new Map();
        this.openHairpin = null;   // fork: no hairpin carries over into a pass

        let currentX = this.width; // Start drawing from the end of previous content
        let contentWidth = this.width;
        const maxHeight = this.height > 0 ? this.height - this.yBaseline : this.config.noteHeight * 3; // Max extent below baseline

        const linkedNoteMap: LinkedNoteMap = new Map(); // For ties across blocks
        const wrap = this.wraps();
        if (wrap) {
            // Fork: LilyPond's unit. Its jianpu digits are 11 pt text on a 20 pt staff,
            // whose staff space is 5 pt; ours are numberFontSize px.
            this.staffSpace = this.numberFontSize * 5 / 11;
            this.shortestQ = this.commonShortest();
            this.mostLines = 0;
            this.jianpuModel.jianpuBlockMap.forEach((b) => {
                this.mostLines = Math.max(this.mostLines, b.durationLines ?? 0);
            });
            this.repeats = new RepeatIndex(this.jianpuInfo.repeats);
            if (!this.lines.length) {
                this.lineStartX = this.barNumberGutter();
                this.newLine();   // also without a note to put on it: it holds the signatures
            }
        }

        let blockIndex = 0;
        this.jianpuModel.jianpuBlockMap.forEach((block, startTimeQ) => {
            const nextBlock = allBlocksInOrder[++blockIndex];
            // Check if block start time is >= last rendered quarter note time
            // Use a small tolerance for floating point comparisons
            if (startTimeQ >= this.lastRenderedQ - 1e-9) { // Draw new or overlapping blocks
                 // Fork: wrapping. A measure starts a group of its own, x from 0; the one
                 // just finished gets its closing barline and goes onto a line.
                 if (wrap && (!this.measure || (block.isMeasureBeginning() && block.start > 1e-6))) {
                     if (this.measure) {
                         // LilyPond measures the last note's space up to the barline
                         // (lily/note-spacing.cc, space-to-barline); after it, BarLine's
                         // next-note semi-fixed-space 0.9 to the next note.
                         // The fixed half of that grows until a first note's accidental clears the
                         // barline by 0.3 staff spaces (lily/staff-spacing.cc, min_dist_correction).
                         const after = this.closeMeasure(this.measure, contentWidth);
                         this.unplaced.push({ m: this.measure, width: contentWidth + after + this.clearance(block) });
                     }
                     this.startMeasure(block);
                     contentWidth = 0;
                 }
                 if (wrap) {
                     // the next note's accidental, unless a barline comes first
                     this.nextOverhang = nextBlock && !(nextBlock.isMeasureBeginning() && nextBlock.start > 1e-6)
                         ? this.overhang(nextBlock) : 0;
                 }
                 if (isCompact) {
                     // In compact mode, currentX advances with each drawn element
                     currentX = contentWidth; // Position determined by previous element's width
                 } else {
                     // In proportional mode, x is determined by time
                     currentX = this.jianpuModel.measuresInfo.quartersToTime(startTimeQ, startTimeQ) * this.config.pixelsPerTimeStep;
                 }

                const blockWidth = this.drawJianpuBlock(block, currentX, linkedNoteMap);

                if (isCompact) {
                     contentWidth += blockWidth; // Accumulate width in compact mode
                } else {
                    // Proportional mode width is determined by the latest time
                     contentWidth = Math.max(contentWidth, currentX + blockWidth);
                }

                // Update last rendered Q *after* processing the block fully
                this.lastRenderedQ = startTimeQ + block.length; // Move marker to the end of the block
            }
        });

        if (this.measure) {   // fork: the last measure, while wrapping
            this.unplaced.push({ m: this.measure, width: contentWidth });
            this.measure = null;
        }
        // Fork: the measures onto lines -- unless alignSystem() is to lay this part
        // out together with the others; it then finishes the pass.
        if (wrap && this.config.layoutLater) return activeNotePosition;
        if (wrap) this.placeDrawnMeasures();
        this.finishPass(contentWidth, maxHeight);
    }

    return activeNotePosition;
  }

  /**
   * Fork: ends a drawing pass once its measures are on their lines: settles a
   * hairpin nothing closed, stacks the lines, and sizes the SVG to what was
   * drawn. `contentWidth` is how far the pass drew on one line,
   * `maxHeightBefore` how far below the baseline the score reached before it.
   * `stacked`: the lines are already stacked (see stackSystem()).
   */
  private finishPass(contentWidth: number, maxHeightBefore: number, stacked = false): void {
        const wrap = this.wraps();
        let maxHeight = maxHeightBefore;
        let minHeight = 0; // Max extent above baseline (negative y)

        // Fork: settle a hairpin left open by the last note before measuring,
        // since dropping its mark changes the bounds the height comes from.
        this.finishOpenHairpin();

        if (wrap) {
            if (!stacked) {
                this.placeLyrics();
                if (this.config.paper) JianpuSVGRender.stackSystem([this]);
                else this.stackLines();
            }
            // As wide as the lines are meant to be; wider only for a measure that
            // could not fit on a line of its own. A line ends at its last barline --
            // the room after it belongs to the next measure, which is on the next line.
            // Stacked parts keep to the panel: half a barline over would give each a scroll bar.
            contentWidth = stacked ? this.layoutWidth : this.lines.reduce(
                (w, line) => Math.max(w, line.end ?? 0), this.layoutWidth);
        }

        // Track vertical bounds once for the whole music group, rather than
        // once per block inside the loop above. getBBox() forces a synchronous
        // layout, so the per-block version cost one forced layout per block
        // (hundreds for a real score) to compute a value that is by definition
        // the union of them all -- exactly what the container's own bbox is.
        // The container additionally encloses content drawn straight into
        // musicG rather than into a block group (bar lines, merged beam bars),
        // so the resulting bounds can only ever be equal or slightly taller,
        // never tighter: no risk of clipping content that used to fit.
        // Fork: a wrapped score's lines were measured one by one when they were
        // stacked; measuring again now that they have moved would lay the whole
        // score out a second time.
        if (!wrap) {
            try {
                const musicBox = this.musicG.getBBox();
                if (musicBox.height > 0) {
                    minHeight = Math.min(minHeight, musicBox.y);
                    maxHeight = Math.max(maxHeight, musicBox.y + musicBox.height);
                }
            } catch (e) {
                // Ignore getBBox error if the group is not rendered (display:none)
                // or has no graphical content yet.
            }
        }

        // Update overall layout based on new content bounds
        if (this.config.paper) {
            this.height = this.sheetsHeight;
        } else if (wrap) {
            // Fork: down to the bottom of the last line, from where the first one sits.
            this.height = Math.max(this.height, this.musicTop() + (this.musicBottom ?? this.config.noteHeight * 1.5)
                + this.config.noteHeight * 0.5);
        } else {
            this.height = Math.max(this.height, (maxHeight - minHeight) + this.config.noteHeight); // Add buffer
        }
        this.updateLayout(contentWidth);
  }

  /**
   * Looks up a note group by id, from the element cache. On a cache miss
   * falls back to a single querySelector and backfills the cache (guards
   * against incremental-draw ordering); returns null if still not found.
   * @param noteId The note id in `${start}-${pitch}` form.
   */
  private getNoteGroup(noteId: string): SVGGElement | null {
      let g = this.noteGroupCache.get(noteId) ?? null;
      if (!g) {
          g = this.mainSVG.querySelector(`g[data-id="${noteId}"]`) as SVGGElement | null;
          if (g) {
              this.noteGroupCache.set(noteId, g);
          }
      }
      return g;
  }


  /**
   * Draws a single JianpuBlock (notes or rest) at the specified x-position.
   * @param block The JianpuBlock to draw.
   * @param x The horizontal starting position.
   * @param linkedNoteMap Map for handling ties.
   * @returns The calculated width of the drawn block.
   */
   private drawJianpuBlock(
       block: JianpuBlock,
       x: number,
       linkedNoteMap: LinkedNoteMap
   ): number {
    
       let blockWidth = 0;
       const isCompact = this.config.pixelsPerTimeStep <= 0;
       const isMeasureStart = block.isMeasureBeginning();
       const blockGroup = createSVGGroupChild(this.target(), `block-${block.start}`);
       blockGroup.setAttribute('data-block-start', `${block.start}`); // For later lookup
       if (this.measure) {   // fork: justifying the line moves the block by where it starts
           const marks = (block.notes[0]?.articulations ?? []).filter((name) => MARKS[name]);
           this.measure.blocks.push({ g: blockGroup, x, min: 0, t: block.start, length: block.length, head: 0,
                                      octave: block.written?.dash ? 0 : Math.max(0, ...block.notes.map((n) => n.octaveDot)),
                                      marks, outside: marks.length, over: 0 });
           this.blockAt = x;
       }

       // --- 1. Draw Bar Line (if needed) ---
       // Bar lines are drawn *before* the block they precede.
       if (isMeasureStart && block.start > 1e-6) { // Don't draw bar at time 0
           // Fork: while wrapping, the redraw loop has drawn it already, closing the
           // measure before -- a line break leaves it at the end of that line.
           if (!this.measure) {
               this.drawBarLine(this.musicG, x - (isCompact ? this.estimatedNoteWidth * 0.6 : 4)); // Position slightly before block
           }
           if (isCompact && !this.measure) {
                blockWidth += LINE_STROKE_WIDTH; // Add bar width if compact
           }
       }

       // --- 1b. Draw Bar Number (optional) ---
       // Drawn centered above the bar line position. Unlike the bar line
       // itself, the number is also drawn for the first measure at time 0
       // (which has no bar line): there it is left-aligned to the block
       // start so it stays inside the SVG. Per engraving convention bar
       // numbers do not participate in the block width calculation.
       if (this.config.showBarNumbers && isMeasureStart) {
           const isTimeZero = block.start <= 1e-6;
           const barX = x - (isCompact ? this.estimatedNoteWidth * 0.6 : 4); // Same x as the bar line
           const barNumberY = -this.config.noteHeight * 2.2; // Above the octave dots (highest ~ -1.9 * noteHeight)
           drawSVGText(
               this.measure ? blockGroup : this.musicG,   // fork: moves with its block while wrapping
               String(Math.round(block.measureNumber)), // Integer part is the measure number
               isTimeZero ? x : barX,
               barNumberY,
               `${this.smallFontSize}px`,
               'normal',
               isTimeZero ? 'start' : 'middle',
               'middle',
               this.config.noteColor,
               1,
               this.config.textFontFamily
           );
       }


       // --- 2. Draw Signatures (if changed, in-line only) ---
       // Overlay handles the *current* signature. This draws changes *within* the score flow.
       // Each signature kind is drawn independently: only the ones that changed
       // at this block start get drawn (e.g. a tempo change alone draws just "♩=qpm").
       if (this.measure && this.newMeterAt(block)) {
           const { g, width } = this.drawMeter(blockGroup, this.newMeterAt(block)!, 0);
           g.setAttribute('transform', `translate(${x - this.meterToNote(block) - width}, 0)`);
           g.setAttribute('data-change', `${block.start}`);
       }
       const keyChanged = this.updateCurrentKey(block.start);
       const timeChanged = this.updateCurrentTimeSignature(block.start);
       const tempoChanged = this.updateCurrentTempo(block.start);
       let signatureWidth = 0;
       if (this.measure) {   // fork: before the note and above the barline, as LilyPond has them
            if (keyChanged && block.start > 1e-6) {
              this.measure.key = { ...this.drawKey(this.measure.g, KEY.y), caption: this.keyCaption() };
              this.measure.key.el.setAttribute('display', 'none');   // takes no room until placeKeys()
              this.measure.key.el.setAttribute('data-change', `${block.start}`);   // where it takes over, for the editor
            }
            if (tempoChanged && block.start > 1e-6) {
              this.measure.tempo = this.drawTempo(this.measure.g, 0);
              this.measure.tempo.el.setAttribute('display', 'none');   // nor this, until placeTempos()
              this.measure.tempo.el.setAttribute('data-change', `${block.start}`);
            }
       } else if ((keyChanged || timeChanged || tempoChanged) && block.start > 1e-6) {
            // Draw the new signature(s) in the signaturesG (scrollable part)
            const sigX = x + blockWidth; // Position it after potential bar line
            signatureWidth = this.drawSignatures(this.signaturesG,
                                                 sigX, keyChanged, timeChanged, tempoChanged);
            if (isCompact) {
                 blockWidth += signatureWidth + this.estimatedNoteWidth * 0.2; // Add width and spacing
            }
       }


       // --- 3. Draw Notes or Rest ---
       const contentX = x + blockWidth; // Adjust starting X based on preceding elements
       let contentWidth = 0;
       if (block.notes.length > 0) {
           contentWidth = this.drawNotes(block, contentX, linkedNoteMap, blockGroup);
       } else if (block.length > 1e-6) { // Only draw rest if it has duration
           // It's a rest block
           contentWidth = this.drawRest(block, contentX, blockGroup);
       }


       // --- 4. Calculate Total Width ---
        if (this.measure) {
            // Fork: wrapping -- LilyPond's spacing (see idealRoom()): the note's ideal room,
            // or what it holds (a lyric, a dynamic, an in-line signature) if that is wider.
            // The least it can have (lily/separation-item.cc): what it holds, padding 0.1,
            // and the next note's accidental.
            const min = blockWidth + contentWidth + this.staffSpace * 0.1 + this.nextOverhang;
            blockWidth = Math.max(this.idealRoom(block), min);
            Object.assign(this.measure.blocks[this.measure.blocks.length - 1],
                          { min, head: this.headWidth(block) });
        } else if (isCompact) {
            // Total width is accumulated width of bar, signature, and content
            blockWidth += contentWidth;
            
            // Adjust spacing based on block duration for compact mode
            let gap = this.estimatedNoteWidth * this.config.noteSpacingFactor;
            // block.length is in quarter notes.
            // e.g., 64th note: 0.0625; 32nd note: 0.125; 16th note: 0.25; 8th note: 0.5; quarter note: 1.0
            if ( block.beatEnd) {
                gap *= 1.0; // Longer spacing for beat start
            } else if (block.length < 0.0625) { // 对于 64 分音符或更短的音符
                gap *= 0.05; // 极小的间距
            } else if (block.length < 0.125) { // 对于 32 分音符
                gap *= 0.1; // 非常小的间距
            } else if (block.length < 0.25) { // 对于 16 分音符
                gap *= 0.2; // 小间距
            } else if (block.length < 0.5) { // 对于 8 分音符
                gap *= 0.4;  // 半间距
            } else if (block.length < 1.0) { // 对于 4 分音符
                gap *= 0.5;  // 中等间距
            }
            
            // For quarter notes (length 1.0) or longer, the full gap is used.
            blockWidth += gap;
           

        } else {
            // Proportional mode: width is determined by the maximum extent of elements at this time
             blockWidth = Math.max(signatureWidth, contentWidth);
        }

        // --- 更新结束小节线判断
        const isFinalBlock = this.jianpuModel.isLastMeasureAtQ(block.start + block.length);
        if (isFinalBlock) {
            let barWidth = this.barWidth();
            const barX = x + blockWidth;
            if (this.measure && this.repeats.endsAt(this.measure.number - 1)) {
                barWidth = this.closeMeasure(this.measure, x + blockWidth);   // fork: the score ends in `:|.`
            } else if (this.measure) {   // fork: wrapped, as the PDF ends: the last note's room is up to the thin line
                this.measure.closeWidth = barWidth = FINAL_BAR_WIDTH * barWidth;
                this.drawFinalBarLine(this.target(), barX + barWidth - this.barWidth() / 2);
            }
            else this.recordBar(this.drawBarLine(this.target(), barX), barX, true);
            if (isCompact) {
                blockWidth += barWidth;
            }
        }

       return blockWidth; // Return the width *occupied* by this block's drawing operations
   }

 /**
 * Draws the notes within a JianpuBlock.
 * @param block The block containing notes.
 * @param x The starting x position for drawing this block's content.
 * @param linkedNoteMap Map for handling ties.
 * @param blockGroup The parent SVG group for this block.
 * @returns The horizontal space occupied by the notes (excluding final padding).
 */
private drawNotes(
    block: JianpuBlock,
    x: number,
    linkedNoteMap: LinkedNoteMap,
    blockGroup: SVGGElement
): number {
    let currentX = x;
    let maxX = x; // Track the rightmost edge
    const noteSpacing = this.estimatedNoteWidth * 0.1; // Small spacing between elements
    const FONT_SIZE = `${this.numberFontSize}px`;
    const SMALL_FONT_SIZE = `${this.smallFontSize}px`;

    const { durationLines = 0, augmentationDots = 0, augmentationDash = false } = block;


    // Draw notes (potentially a chord)
    block.notes.forEach((note) => { // Removed index as it wasn't used
        const noteId = noteElementId(note.start, note.pitch);
        // Group for individual note allows highlighting and tie linking
        const noteG = createSVGGroupChild(blockGroup, noteId);
        this.noteGroupCache.set(noteId, noteG); // Cache for hot-path lookups
        this.noteById.set(noteId, note); // noteId → note data, for click delegation
        if (block.isMeasureBeginning()) {
             noteG.setAttribute('data-is-measure-start', 'true'); // Mark for scrolling
        }

        let noteStartX = currentX; // Reset start X for each element relative to block start 'x'
        let noteEndX = noteStartX; // Track right edge of elements for this note

        // --- Accidental ---
        if (note.accidental !== 0) {
            const accText = ACCIDENTAL_TEXT[note.accidental];
            const sign = this.measure ? accidental(note.accidental) : null;
            if (sign) {   // fork: wrapping -- a sign of LilyPond's size and place
                const ss = this.staffSpace;
                const el = drawSVGPath(noteG, sign.d, noteStartX + sign.x * ss, ACCIDENTAL_Y * ss, ss, ss);
                el.setAttribute('fill', this.config.noteColor);
                el.setAttribute('fill-rule', note.accidental === 2 ? 'evenodd' : 'nonzero');
                el.setAttribute('data-accidental', `${note.accidental}`);
            // Position accidental slightly before the number
            } else             drawSVGText(noteG, accText, noteStartX + noteSpacing, 0, SMALL_FONT_SIZE, 'normal', 'end', 'text-top', this.config.noteColor, 1, this.config.fontFamily);
            // We don't advance noteStartX here, accidental sits to the left
            // We do need its width to potentially adjust overall block spacing later if needed.
            //let accWidth = acc.getBBox().width;

        }

        let noteWidth = 0;
        // 如果 augmentationDash 为 true 则画 '-'，否则画音符数字
        if (augmentationDash && this.measure) {   // fork
           noteWidth = this.drawDash(noteG, noteStartX);
           noteEndX = noteStartX + noteWidth;
        } else if (augmentationDash) {
           // Let's assume AUGMENTATION_DASH_FACTOR determines the width relative to noteHeight
           // Make sure AUGMENTATION_DASH_FACTOR is defined and provides a sensible width multiplier (e.g., 0.5, 1.0)
           const dashWidth = this.config.noteHeight * AUGMENTATION_DASH_FACTOR; // Desired visual length

           // 2. Calculate the horizontal scale needed for the base path ('h 50')
           const pathOriginalWidth = 50; // Width defined in augmentationDashPath
           const dashScaleX = dashWidth / pathOriginalWidth;

           // 3. Draw the path element. Set vertical scale to 1 (it's irrelevant for stroke thickness).
           const dash = drawSVGPath(noteG, augmentationDashPath, noteStartX, 0, dashScaleX, 1);

           // 4. Apply stroke for visibility and thickness
           //    Use the calculated dashThickness for stroke-width
           setStroke(dash, this.config.noteColor, LINE_STROKE_WIDTH);

           // 5. Use the calculated dashWidth for layout purposes
           noteWidth = dashWidth; // Use the intended width, not getBBox which might not account for stroke

           noteEndX = noteStartX + noteWidth; // Update right edge

        } else {

            const numText = `${note.jianpuNumber}`;
            const num = drawSVGText(noteG, numText, noteStartX, this.digitY(), FONT_SIZE, 'normal', 'start', this.digitAnchor(), this.config.noteColor, 1, this.config.digitFontFamily);
            noteWidth = measureSVGTextWidth(num, numText, FONT_SIZE);
            noteEndX = noteStartX + noteWidth; // Number defines the main body width for now
          
        }


        // --- Octave Dots ---

        if (note.octaveDot !== 0 && !augmentationDash && this.measure) {   // fork
            const dots = octaveDots(note.octaveDot, this.linesAbove(block));
            for (const y of dots.y) {
                this.drawDot(noteG, noteStartX + dots.x * this.staffSpace, y * this.staffSpace, dots.diameter);
            }
        } else if (note.octaveDot !== 0 && augmentationDash === false) {
            const dotSize = this.config.noteHeight * DOT_SIZE_FACTOR;
            const dotScale = dotSize / (PATH_SCALE * 0.15);
            const dotX = noteStartX + noteWidth / 2;
            // 修改点间距计算，增加垂直间距
            const dotSpacing = dotSize * 2.8; // 增加点之间的间距
            const baseOffset = this.config.noteHeight * OCTAVE_DOT_OFFSET_FACTOR;
            
            for (let i = 0; i < Math.abs(note.octaveDot); i++) {
                // 使用绝对坐标而非相对坐标
                const y = (note.octaveDot > 0 ? -baseOffset : baseOffset*0.6) - (i * dotSpacing * (note.octaveDot > 0 ? 1 : -1) ); // Adjusted y calculation
                drawSVGPath(noteG, dotPath, dotX, y, dotScale, dotScale);
            }
        }


        // --- Duration Underlines (or, if this block is beamed with its
        // neighbours, defer to a single merged bar drawn once the whole
        // group has been recorded -- see beam_grouping.ts / drawBeamGroup) ---
        const beamGroup = this.beamGroupByBlock.get(block);
        if (beamGroup) {
            this.recordBeamAnchorAndMaybeDraw(beamGroup, block, noteStartX, noteWidth);
        } else if (durationLines > 0) {
            const lineYOffset = this.underline().first;
            const lineSpacing = this.underline().pitch;
            const lineWidthScale = noteWidth / PATH_SCALE * this.loneUnderlineScale(durationLines);

            for (let lineIndex = 0; lineIndex < durationLines; lineIndex++) {
                const yPosition = lineYOffset + lineIndex * lineSpacing;
                const durationLine = drawSVGPath(noteG, underlinePath, noteStartX, yPosition, lineWidthScale, 1);
                setStroke(durationLine, this.config.noteColor, this.underline().width);
            }
        }


        // --- Augmentation Dots ---
         let augmentationX = noteEndX + noteSpacing; // Position after the number

         if (augmentationDots > 0 && this.measure) {   // fork
            noteEndX = this.drawAugmentationDots(noteG, noteStartX, augmentationDots);
         } else if (augmentationDots > 0) { // Dots only if no dash
            const dotSize = this.config.noteHeight * DOT_SIZE_FACTOR;
            const dotScale = dotSize / (PATH_SCALE * 0.15);
             for (let i = 0; i < augmentationDots; i++) {
                 // Draw relative to noteG origin
                 drawSVGPath(noteG, dotPath, augmentationX, 0, dotScale, dotScale);
                 augmentationX += dotSize + noteSpacing;
             }
             noteEndX = augmentationX + noteSpacing;
         }


        // --- Dynamic mark (fork addition) ---
        // Under the note, below the octave dots and the duration underlines,
        // in the bold italic dynamics are conventionally set in -- the same
        // place and the same look LilyPond gives them, so the editor and the
        // PDF it exports show the mark in the same relation to the note.
        // Drawn inside noteG so that selecting or highlighting the note takes
        // its mark with it, and so that a deleted note cannot leave one behind.
        let markEl: SVGTextElement | null = null;
        if (note.dynamic) {
            const dynamicFontSize = `${this.dynamicFontSize()}px`;
            const markX = noteStartX + noteWidth / 2;
            const mark = drawSVGText(
                noteG, note.dynamic, markX, this.config.noteHeight * DYNAMIC_Y_FACTOR,
                dynamicFontSize, 'bold', 'middle', 'hanging', this.config.noteColor, 1,
                this.measure ? this.config.textFontFamily : undefined);
            mark.setAttributeNS(null, 'font-style', 'italic');
            mark.setAttributeNS(null, 'data-dynamic', note.dynamic);
            // Widen the note's footprint by half the overhang on the right:
            // 'sfz' under a single digit is wider than the digit, and without
            // this the next note would be drawn over it in compact mode.
            const markWidth = measureSVGTextWidth(mark, note.dynamic, dynamicFontSize);
            noteEndX = Math.max(noteEndX, markX + markWidth / 2);
            markEl = mark;
        }

        // --- Hairpins (fork addition) ---
        // The wedge spans from the note it starts on to the note that closes
        // it, so it can only be drawn once that second note has a position --
        // the same bookkeeping ties do. It goes into musicG, not into either
        // note's group, because it belongs to neither of them alone.
        //
        // A `\!` closes one, and so does any dynamic, but only one begun on an
        // *earlier* note: written on the starting note itself, LilyPond draws
        // no wedge at all. Closing first and opening second is what gives a
        // note that both ends one hairpin and starts another the right shape.
        if (this.openHairpin && (note.hairpinEnd || note.dynamic)) {
            // Fork: while wrapping, a hairpin reaches over the notes at its ends, as LilyPond's does.
            const xTo = this.measure ? noteStartX + noteWidth : noteStartX - this.config.noteHeight * HAIRPIN_GAP_FACTOR;
            const open = this.openHairpin;
            if (this.measure && open.frame) {   // fork: wrapping -- drawn once its line is justified
                this.pendingHairpins.push({ direction: open.direction, xFrom: open.xFrom, fromAt: open.at,
                                            from: open.frame, xTo, toAt: this.blockAt, to: this.measure });
            } else {
                this.drawHairpin(open, xTo);
            }
            this.openHairpin = null;
        }
        if (note.hairpinStart) {
            this.openHairpin = {
                direction: note.hairpinStart,
                xFrom: this.measure ? noteStartX : noteEndX + this.config.noteHeight * HAIRPIN_GAP_FACTOR,
                markEl,
                frame: this.measure,
                at: this.blockAt,
            };
        }

        // --- Lyric ---
        // Drawn under the note number (in the gap below the duration
        // underlines). Continuation segments of augmentation dashes and other
        // tied continuations (note.tiedFrom set) carry no lyric: the syllable
        // stays on the first segment of the tie chain. Rest blocks never
        // reach this loop (drawRest has no lyric handling).
        if (this.measure) {
            // Fork: wrapping -- every verse, placed once the lines are settled. The widening
            // below is not for these: a syllable reaches under the notes beside it that have
            // none, and spaceSyllables() keeps it clear of the next one.
            if (note.lyrics) this.drawSyllables(note.lyrics, noteStartX, noteWidth);
            this.recordUnder(block, noteStartX, noteWidth, note.octaveDot < 0 && !augmentationDash
                ? -note.octaveDot : 0, markEl);
        } else if (note.lyric && !note.tiedFrom) {
            const lyricY = this.config.noteHeight * LYRIC_OFFSET_FACTOR;
            const lyricCenterX = noteStartX + noteWidth / 2;
            const lyricText = drawSVGText(noteG, note.lyric, lyricCenterX, lyricY, SMALL_FONT_SIZE, 'normal', 'middle', 'middle', this.config.noteColor, 1, this.config.textFontFamily);
            // A lyric can be wider than its note: widen the note's right edge
            // so the following note is spaced after the lyric instead of
            // overlapping it.
            const lyricWidth = lyricText.getBBox().width;
            const lyricRightX = lyricCenterX + lyricWidth / 2;
            if (lyricRightX > noteEndX) {
                noteEndX = lyricRightX;
            }
        }


        // --- Ties ---

        const noteLogicalEndPositionX = noteEndX;
        if (note.tiedTo && !augmentationDash) {
            // 存储当前note信息，等待后续绘制
            linkedNoteMap.set(note, { g: noteG, xNoteRight: noteLogicalEndPositionX, yNoteBaseline: 0 });
        } else if (note.tiedFrom) {
            // 递归查找链接的第一个note
            let firstNote = note.tiedFrom;
            while (firstNote.tiedFrom) {
                firstNote = firstNote.tiedFrom;
            }
            
            const prevLink = linkedNoteMap.get(firstNote);
            if (prevLink) {
                const tieStartX = prevLink.xNoteRight * 1.0;
                //const tieEndX = noteStartX - noteSpacing;
                const tieEndX = augmentationDash ? 
                (noteStartX - this.estimatedNoteWidth * 2.2) :
                (noteStartX - noteSpacing);


                const tieWidth = tieEndX - tieStartX;


                const tieY = - this.config.noteHeight * 1.2;
                const tieScaleX = tieWidth / PATH_SCALE * 1.3;
                const tieScaleY = (this.config.noteHeight / PATH_SCALE) * 1.6;

                if (this.measure) {
                    // Fork: wrapping -- drawn once its line is justified.
                    if (!augmentationDash) this.addTie(firstNote.start, block.start);
                } else if (tieWidth > 1) {
                    // 从第一个note到当前note绘制tie
                    drawSVGPath(prevLink.g, tiePath,
                                tieStartX - (prevLink.g.getCTM()?.e ?? 0),
                                tieY, tieScaleX, tieScaleY);
                }
                // 清除整个链接链的缓存
                let current = firstNote;
                while (current && current !== note) {
                    linkedNoteMap.delete(current);
                    const nextNote = current.tiedTo;
                    if (nextNote) {
                        current = nextNote;
                    }
                }
            } else {
                console.warn("Missing linked SVG details for first tied note:", firstNote);
            }
        }

        // --- Fork: a tie between two written digits (a note held across a
        // barline, printed again after it as jianpu-ly does). Each tie joins
        // one digit to the next, so a note held over two barlines gets two.
        if (note.writtenTieFrom) {
            const prevLink = linkedNoteMap.get(note.writtenTieFrom);
            if (prevLink) {
                const tieStartX = prevLink.xNoteRight;
                const tieWidth = (noteStartX - noteSpacing) - tieStartX;
                if (this.measure) {
                    this.addTie(note.writtenTieFrom.start, block.start);   // Fork: drawn once its line is justified
                } else if (tieWidth > 1) {
                    drawSVGPath(prevLink.g, tiePath,
                                tieStartX - (prevLink.g.getCTM()?.e ?? 0),
                                -this.config.noteHeight * 1.2,
                                tieWidth / PATH_SCALE * 1.3,
                                (this.config.noteHeight / PATH_SCALE) * 1.6);
                }
                linkedNoteMap.delete(note.writtenTieFrom);
            }
        }
        if (note.writtenTieTo) {
            linkedNoteMap.set(note, { g: noteG, xNoteRight: noteEndX, yNoteBaseline: 0 });
        }

         maxX = Math.max(maxX, noteEndX); // Update the overall rightmost edge relative to block start 'x'

    }); // End forEach note

    return maxX - x; // Return the width of the content drawn
}

/**
 * Fork: draws a note's syllables, one per verse, into the measure, and
 * records where they go: LilyPond centres one under the digit, or sets it
 * from the digit's left edge (see LyricInfo.align). Their size is LyricText's
 * `font-size 1`: 2^(1/6) of the digits'. Which row each goes on, and what is
 * drawn between them, is known only once the lines are (placeLyrics()).
 */
private drawSyllables(lyrics: LyricInfo[], digitX: number, digitWidth: number): void {
    const m = this.measure!;
    const measured = (text: string, size: number, weight: string) => {
        const el = drawSVGText(m.g, text, 0, 0, `${size}px`, weight, 'start', 'alphabetic',
                               this.config.noteColor, 1, this.config.textFontFamily);
        let width = 0;
        try {
            width = measureSVGTextWidth(el, text, `${size}px`, weight, true);
        } catch (e) {
            width = 0;   // not rendered
        }
        return { el, width };
    };
    for (const lyric of lyrics) {
        const text = lyric.text ? measured(lyric.text, this.lyricFontSize(), 'normal') : null;
        const stanza = lyric.stanza ? measured(lyric.stanza, this.numberFontSize, 'bold') : null;
        if (!text && !stanza) continue;
        const width = text ? text.width : 0;
        this.sung = true;
        m.syllables.push({
            verse: lyric.verse ?? 1, block: m.blocks.length - 1, at: this.blockAt,
            x: !text || lyric.align === 'left' ? digitX : digitX + (digitWidth - width) / 2,
            width, el: text && text.el, hyphen: !!lyric.hyphen, stanza,
        });
        if (text) {
            text.el.setAttribute('data-lyric', `${lyric.verse ?? 1}`);
            text.el.setAttribute('data-lyric-at', `${lyric.start}`);
        }
        if (stanza) stanza.el.setAttribute('data-stanza', `${lyric.verse ?? 1}`);
    }
}

/** Fork: the size lyrics are set in (LyricText's `font-size 1`). */
private lyricFontSize(): number {
    return this.numberFontSize * Math.pow(2, 1 / 6);
}

/** Fork: while wrapping, records what a block has below its digit, for the lyrics to clear (see placeLyrics()). */
private recordUnder(
    block: JianpuBlock, x: number, width: number, lowDots: number, mark: SVGTextElement | null
): void {
    const m = this.measure!;
    const lines = block.durationLines ?? 0;
    const ss = this.staffSpace;
    let bottom = DIGIT_BASELINE * ss;
    if (lines > 0) bottom = (underlineY(lines) + UNDERLINE_WIDTH / 2) * ss;
    if (lowDots > 0) {
        const dots = octaveDots(-lowDots, this.linesAbove(block));
        bottom = Math.max(bottom, (dots.y[dots.y.length - 1] + dots.diameter / 2) * ss);
    }
    m.under.push({ x0: x, x1: x + width, bottom, at: this.blockAt });
    if (mark) {
        const size = this.dynamicFontSize();
        const half = measureSVGTextWidth(mark, mark.textContent ?? '', `${size}px`) / 2;
        m.under.push({ x0: x + width / 2 - half, x1: x + width / 2 + half, bottom: 0,
                       at: this.blockAt, el: mark });   // how low it reaches: placeDynamics()
    }
}

/** Fork: whether line `k` has lyrics below it. */
private sings(k: number): boolean {
    return !!this.lines[k] && this.lines[k].measures.some((m) => m.syllables.length > 0);
}

/**
 * Fork: puts each line's dynamics and hairpins on one row, their middles
 * level, as close below the notes as what hangs there lets the closest of
 * them be. LilyPond does the same for each run of them that belongs together;
 * one row for the whole line keeps the marks as easy to read across. Where two
 * marks leave no room between them, the hairpin is left out, as in the PDF.
 */
private placeDynamics(): void {
    const ss = this.staffSpace;
    for (const line of this.lines) {
        const onLine = (m: MeasureFrame, x: number, at: number) => m.offset + x + line.shift!(m, at);
        const notes: Array<{ x0: number; x1: number; bottom: number }> = [];
        const marks: Array<{ el: SVGTextElement; x0: number; x1: number; u: { bottom: number } }> = [];
        for (const m of line.measures) {
            for (const u of m.under) {
                const x0 = onLine(m, u.x0, u.at);
                const x1 = onLine(m, u.x1, u.at);
                if (!u.el) notes.push({ x0, x1, bottom: u.bottom });
                else if (u.el.parentNode) marks.push({ el: u.el, x0, x1, u });
            }
        }
        if (!marks.length && !line.hairpins.length) continue;
        // A mark is wider than its digit: a hairpin that starts or ends at one stands clear of it.
        for (const h of line.hairpins) {
            const middle = (h.x0 + h.x1) / 2;
            const gap = HAIRPIN_MARK_GAP * ss;
            for (const mark of marks) {
                if (mark.x1 + gap <= h.x0 || mark.x0 - gap >= h.x1) continue;
                if (mark.x0 + mark.x1 < 2 * middle) h.x0 = mark.x1 + gap;
                else h.x1 = mark.x0 - gap;
            }
        }
        line.hairpins = line.hairpins.filter((h) => {
            const room = h.x1 - h.x0 > 0.3 * ss;
            if (!room) h.el.remove();
            return room;
        });
        // half open, `padding` below the lowest of what it passes at x0..x1
        const below = (h: { x0: number; x1: number; open: [number, number] }, bottom: number, padding: number,
                       x0: number, x1: number) => {
            const openAt = (x: number) => h.open[0]
                + (h.open[1] - h.open[0]) * Math.min(1, Math.max(0, (x - h.x0) / (h.x1 - h.x0)));
            return bottom + (padding + Math.max(openAt(x0), openAt(x1)) * HAIRPIN_HALF + HAIRPIN_STROKE / 2) * ss;
        };
        let y = 0;
        for (const m of line.measures) {
            for (const bar of m.bars) {
                const x = onLine(m, bar.x, bar.at ?? bar.x);
                for (const h of line.hairpins) {
                    if (h.x0 < x && x < h.x1) y = Math.max(y, below(h, BAR_HALF * ss, HAIRPIN_BAR_PADDING, x, x));
                }
            }
        }
        for (const n of notes) {
            for (const mark of marks) {
                if (mark.x0 >= n.x1 || mark.x1 <= n.x0) continue;
                const ascent = /f/.test(mark.el.textContent ?? '') ? DYNAMIC.tallAscent : DYNAMIC.ascent;
                y = Math.max(y, n.bottom + (DYNAMIC_PADDING + ascent - DYNAMIC.baseline) * ss);
            }
            for (const h of line.hairpins) {
                if (h.x0 >= n.x1 || h.x1 <= n.x0) continue;
                y = Math.max(y, below(h, n.bottom, DYNAMIC_PADDING, n.x0, n.x1));
            }
        }
        for (const mark of marks) {
            mark.el.setAttribute('dominant-baseline', 'alphabetic');
            mark.el.setAttribute('y', `${y + DYNAMIC.baseline * ss}`);
            mark.u.bottom = y + (DYNAMIC.baseline + DYNAMIC.descent) * ss;
        }
        for (const h of line.hairpins) {
            h.y = y;
            const [a, b] = h.open.map((o) => o * HAIRPIN_HALF * ss);
            const width = Math.max(0, h.x1 - h.x0);
            h.el.setAttribute('d', `M ${width},${-b} L 0,${-a} M 0,${a} L ${width},${b}`);
            h.el.setAttribute('transform', `translate(${h.x0}, ${y}) scale(1, 1)`);
        }
    }
}

/**
 * Fork: puts the lyrics below their lines, once every line is justified and
 * all that hangs from its digits is drawn. As LilyPond does it: one row per
 * verse with anything on the line (`remove-empty`), the rows 2.8 staff
 * spaces apart and the first as close under the notes as what is drawn there
 * lets it be, plus 0.5 (Lyrics' `nonstaff-relatedstaff-spacing` padding);
 * the same distance all along the line. A hyphen is centred between the two
 * syllables it joins, repeated every 10 staff spaces over a long gap, and
 * dropped where there is no room (lily/lyric-hyphen.cc); a line break
 * between them leaves one at the end of the line and, unless the next line
 * starts with the second syllable, one before that. Sizes from
 * scm/define-grobs.scm. Not copied: the PDF sets the last system's lyrics
 * further down (its `basic-distance` 5.5), an effect of filling the page.
 */
private placeLyrics(): void {
    this.placeDynamics();
    if (!this.wraps() || !this.lines.some((_, k) => this.sings(k))) return;
    const ss = this.staffSpace;
    const baselines: Array<Map<number, number>> = [];
    const groups: SVGGElement[] = [];
    const lanes = new Map<number, Array<{ k: number; x0: number; x1: number; hyphen: boolean; first: boolean }>>();
    this.lines.forEach((line, k) => {
        line.g.querySelectorAll(':scope > g[data-lyrics]').forEach((g) => g.remove());
        const rows = new Map<number, number>();
        baselines.push(rows);
        if (!this.sings(k)) return;
        const g = createSVGGroupChild(line.g);
        g.setAttribute('data-lyrics', `${k}`);
        groups[k] = g;
        const onLine = (m: MeasureFrame, x: number, at: number) => m.offset + x + line.shift!(m, at);
        const under: Array<{ x0: number; x1: number; bottom: number }> = [];
        for (const h of line.hairpins) under.push({ x0: h.x0, x1: h.x1, bottom: h.y + HAIRPIN_HALF * ss });
        for (const m of line.measures) {
            for (const u of m.under) {
                if (u.el && !u.el.parentNode) continue;   // a mark dropped with its open hairpin
                under.push({ x0: onLine(m, u.x0, u.at), x1: onLine(m, u.x1, u.at), bottom: u.bottom });
            }
            for (const bar of m.bars) {
                const x = onLine(m, bar.x, bar.at ?? bar.x);
                under.push({ x0: x - this.barWidth(), x1: x + this.barWidth(), bottom: BAR_HALF * ss });
            }
            for (const { anchors } of m.beams) {
                const last = anchors[anchors.length - 1];
                under.push({ x0: onLine(m, anchors[0].x, anchors[0].at), x1: onLine(m, last.x + last.width, last.at),
                             bottom: (underlineY(1) + UNDERLINE_WIDTH / 2) * ss });
            }
        }
        const placed: Array<{ s: DrawnSyllable; x: number }> = [];
        line.measures.forEach((m, i) => {
            for (const s of m.syllables) {
                const x = onLine(m, s.x, s.at);
                placed.push({ s, x });
                if (!s.el) continue;
                const lane = lanes.get(s.verse) ?? [];
                lanes.set(s.verse, lane);
                lane.push({ k, x0: x, x1: x + s.width, hyphen: s.hyphen, first: i === 0 && s.block === 0 });
            }
        });
        const verses = Array.from(new Set(placed.map(({ s }) => s.verse))).sort((a, b) => a - b);
        let top = 0;
        for (const { s, x } of placed) {
            const row = verses.indexOf(s.verse) * VERSE_PITCH * ss;
            const x0 = s.stanza ? x - STANZA_PADDING * ss - s.stanza.width : x;
            const hanzi = !!s.el && /[\u3400-\ua6ff]/.test(s.el.textContent ?? '');
            const ascent = this.lyricFontSize() * (hanzi ? HANZI_ASCENT : LYRIC_ASCENT);
            // A hyphen after it must not land on a hairpin either.
            const next = placed.find((o) => o.s.verse === s.verse && !!o.s.el && o.x > x);
            const dashEnd = s.hyphen ? (next ? next.x : line.end!) : x + s.width;
            under.forEach((u, n) => {
                const x1 = n < line.hairpins.length ? dashEnd : x + s.width;
                if (u.x0 < x1 && u.x1 > x0) top = Math.max(top, u.bottom + 0.5 * ss + ascent - row);
            });
        }
        // A verse with only its number here hangs before the line's first note, where nothing keeps it down.
        verses.forEach((verse, n) => {
            if (placed.some(({ s }) => s.verse === verse && s.el)) return;
            top = Math.max(top, (BAR_HALF + 0.5 - n * VERSE_PITCH) * ss + this.lyricFontSize() * LYRIC_ASCENT);
        });
        verses.forEach((verse, n) => rows.set(verse, top + n * VERSE_PITCH * ss));
        for (const { s, x } of placed) {
            const y = `${rows.get(s.verse)}`;
            if (s.el) {
                s.el.setAttribute('x', `${x}`);
                s.el.setAttribute('y', y);
                g.appendChild(s.el);
            }
            if (s.stanza) {
                s.stanza.el.setAttribute('x', `${x - STANZA_PADDING * ss - s.stanza.width}`);
                s.stanza.el.setAttribute('y', y);
                g.appendChild(s.stanza.el);
            }
        }
    });
    const drawHyphens = (k: number, verse: number, x0: number, x1: number, atLineEnd: boolean) => {
        const y = baselines[k].get(verse);
        if (y === undefined) return;   // this verse has no row on a line it only passes over
        const room = x1 - x0;
        const count = Math.max(1, Math.ceil(room / (10 * ss) - 0.5));
        const length = room < (0.66 + 2 * 0.07) * ss && !atLineEnd
            ? Math.max(room - 2 * 0.07 * ss, 0.3 * ss) : 0.66 * ss;
        const left = room - length - (count - 1) * 10 * ss;
        if (left < 0 && !atLineEnd) return;
        for (let n = 0; n < count; n++) {
            const x = x0 + n * 10 * ss + Math.max(0, left) / 2;
            // At a line's end LilyPond lets it run into the margin; a drawing without one ends there.
            const shown = this.config.paper ? length : Math.min(length, this.config.lineWidth - x);
            if (shown <= 0) continue;
            const dash = document.createElementNS(SVGNS, 'path');
            dash.setAttribute('d', `M ${x} ${y - (0.42 + 0.065) * ss} h ${shown}`);
            setStroke(dash, this.config.noteColor, 0.13 * ss);
            dash.setAttribute('data-lyric-hyphen', `${verse}`);
            groups[k].appendChild(dash);
        }
    };
    lanes.forEach((lane, verse) => {
        lane.forEach((a, n) => {
            const b = lane[n + 1];
            if (!a.hyphen || !b) return;
            if (a.k === b.k) {
                drawHyphens(a.k, verse, a.x1, b.x0, false);
                return;
            }
            drawHyphens(a.k, verse, a.x1, this.lines[a.k].end!, true);
            for (let j = a.k + 1; j < b.k; j++) drawHyphens(j, verse, this.staffStartX(), this.lines[j].end!, true);
            if (!b.first) drawHyphens(b.k, verse, this.staffStartX(), b.x0, false);
        });
    });
}

/**
 * Draws one hairpin wedge, on the same row as the dynamic marks so that a
 * `p` and the crescendo leaving it sit on one line, as they do in engraved
 * music (fork addition).
 * @param open The hairpin being closed: its direction and its left edge.
 * @param xTo Right edge of the wedge, just before the note that closes it.
 * @param container Where to draw it (fork; x is in its coordinates).
 * @param openings Fork: for one piece of a hairpin a line break cuts in two,
 *     how far open it is at its left and right ends, 0 (the point) to 1.
 */
private drawHairpin(
    open: { direction: string; xFrom: number },
    xTo: number,
    container: SVGGElement = this.target(),
    openings?: [number, number]
): SVGPathElement | null {
    const width = xTo - open.xFrom;
    if (width <= 1) {
        return null;   // the two notes are touching: there is no room for a wedge
    }
    const height = this.config.noteHeight * HAIRPIN_HEIGHT_FACTOR;
    const yMid = this.config.noteHeight
        * (DYNAMIC_Y_FACTOR + DYNAMIC_FONT_SIZE_MULTIPLIER / 2);
    const path = open.direction === '>' ? decrescendoPath : crescendoPath;
    if (openings) {
        // Fork: wrapping. placeDynamics() gives it its shape, in px so that nothing scales the lines' thickness.
        const el = drawSVGPath(container, '', open.xFrom, 0, 1, 1);
        setStroke(el, this.config.noteColor, HAIRPIN_STROKE * this.staffSpace);
        el.setAttribute('fill', 'none');
        el.setAttribute('data-hairpin', open.direction);
        return el;
    }
    const wedge = drawSVGPath(container, path, open.xFrom, yMid,
        width / PATH_SCALE, height / PATH_SCALE);
    setStroke(wedge, this.config.noteColor, LINE_STROKE_WIDTH);
    wedge.setAttributeNS(null, 'fill', 'none');   // two lines, not a triangle
    wedge.setAttributeNS(null, 'data-hairpin', open.direction);
    return wedge;
}

/**
 * Ends a drawing pass. A hairpin that nothing closed is not drawn at all,
 * and it takes the dynamic on its starting note down with it -- that is what
 * LilyPond does with an unterminated one, verified by rendering, and showing
 * it here is the only way the editor agrees with the PDF it exports. The
 * linter warns about this case in words; this is its picture.
 */
private finishOpenHairpin(): void {
    if (!this.openHairpin) {
        return;
    }
    if (this.openHairpin.markEl) {
        this.openHairpin.markEl.remove();
    }
    this.openHairpin = null;
}

/**
 * Records a beamed block's note anchor (x position + width) for its
 * BeamGroup, and once every block in the group has been recorded (i.e.
 * this was the last one drawn), draws the group's merged beam bar(s) and
 * discards the group's bookkeeping.
 */
private recordBeamAnchorAndMaybeDraw(
    group: BeamGroup, block: JianpuBlock, noteStartX: number, noteWidth: number
): void {
    const anchors = this.beamGroupAnchors.get(group) ?? [];
    anchors.push({ x: noteStartX, width: noteWidth, at: this.blockAt });
    this.beamGroupAnchors.set(group, anchors);
    if (anchors.length === group.blocks.length) {
        if (this.measure) {
            // Fork: wrapping -- drawn once the line is justified (a beam never crosses a barline).
            this.measure.beams.push({ group, anchors });
        } else {
            this.drawBeamGroup(group, anchors);
        }
        this.beamGroupAnchors.delete(group);
    }
}

/**
 * Draws a beamed group's merged underline bar(s), replacing what would
 * otherwise be each block's own independent underline (see the "Duration
 * Underlines" branch in drawNotes()). Mirrors the standard multi-level
 * ("secondary"/partial) beam convention: level 1 spans the whole group
 * (always true here -- every block in a BeamGroup has durationLines >= 1
 * by construction, see computeBeamGroups()), and each higher level spans
 * only the maximal runs of *adjacent* blocks that both need that many
 * beams, with a short "hook" stub for an isolated block that needs more
 * beams than its neighbour(s) at that level.
 *
 * Hook direction is a deliberate simplification (points toward whichever
 * neighbour exists in the group, preferring forward): the stage 3.4
 * acceptance test is a uniform run of same-duration notes, which never
 * produces a hook, so treat this specific branch as unverified until it's
 * checked against a real mixed-duration file.
 */
private drawBeamGroup(
    group: BeamGroup, anchors: Array<{ x: number; width: number }>, container: SVGGElement = this.target()
): void {
    const lineYOffset = this.underline().first;
    const lineSpacing = this.underline().pitch;
    const hookLength = this.wraps() ? DIGIT_WIDTH * this.staffSpace : this.estimatedNoteWidth * 0.6;

    const drawSegment = (level: number, xStart: number, xEnd: number) => {
        const yPosition = lineYOffset + (level - 1) * lineSpacing;
        const widthScale = (xEnd - xStart) / PATH_SCALE;
        const line = drawSVGPath(container, underlinePath, xStart, yPosition, widthScale, 1);
        setStroke(line, this.config.noteColor, this.underline().width);
    };

    const nBeams = group.blocks.map((b) => b.durationLines ?? 0);
    const maxLevel = Math.max(...nBeams);
    const connectLevels = beamLevelsBetweenConsecutiveBlocks(group); // length === blocks.length; last entry is always 0

    for (let level = 1; level <= maxLevel; level++) {
        let i = 0;
        while (i < nBeams.length) {
            if (nBeams[i] < level) { i++; continue; }
            let j = i;
            while (j < nBeams.length - 1 && connectLevels[j] >= level) j++;
            if (j > i) {
                drawSegment(level, anchors[i].x, anchors[j].x + anchors[j].width);
                i = j + 1;
            } else {
                const hasNext = i < anchors.length - 1;
                if (hasNext) drawSegment(level, anchors[i].x, anchors[i].x + hookLength);
                else drawSegment(level, anchors[i].x + anchors[i].width - hookLength, anchors[i].x + anchors[i].width);
                i++;
            }
        }
    }
}


/**
 * Draws a rest symbol for a JianpuBlock.
 * @param block The rest block.
 * @param x The starting x position.
 * @param blockGroup The parent SVG group.
 * @returns The horizontal space occupied by the rest (excluding final padding).
 */
private drawRest(block: JianpuBlock, x: number, blockGroup: SVGGElement): number {
    const FONT_SIZE = `${this.numberFontSize}px`;
    const noteSpacing = this.estimatedNoteWidth * 0.1;

    const { durationLines = 0, augmentationDots = 0} = block;
    let currentX = x; // Position relative to block start
    let noteEndX = currentX; // Track right edge

    // --- Rest Symbol ('0') ---
    // Fork: a block that is the `-` lengthening a rest (`0 - -` in a written
    // score) is drawn as that dash, the same dash a sustained note gets.
    let restWidth: number;
    if (block.augmentationDash && this.measure) {
        restWidth = this.drawDash(blockGroup, currentX);   // fork
    } else if (block.augmentationDash) {
        restWidth = this.config.noteHeight * AUGMENTATION_DASH_FACTOR;
        const dash = drawSVGPath(blockGroup, augmentationDashPath, currentX, 0, restWidth / 50, 1);
        setStroke(dash, this.config.noteColor, LINE_STROKE_WIDTH);
    } else {
        const restSymbol = '0';
        const restText = drawSVGText(blockGroup, restSymbol, currentX, this.digitY(), FONT_SIZE, 'normal', 'start', this.digitAnchor(), this.config.noteColor, 1, this.config.digitFontFamily);
        restWidth = measureSVGTextWidth(restText, restSymbol, FONT_SIZE);
    }
    if (this.measure) this.recordUnder(block, x, restWidth, 0, null);   // Fork: a syllable may reach under a rest
    noteEndX = currentX + restWidth;

     // --- Duration Underlines ---
    // Fork: a rest beamed with its neighbours (see computeBeamGroups) shares
    // the group's merged underline instead of drawing its own.
    const beamGroup = this.beamGroupByBlock.get(block);
    if (beamGroup) {
        this.recordBeamAnchorAndMaybeDraw(beamGroup, block, currentX, restWidth);
    } else if (durationLines > 0) {
        const lineYOffset = this.underline().first;
        const lineSpacing = this.underline().pitch;
        const lineWidthScale = restWidth / PATH_SCALE * this.loneUnderlineScale(durationLines);
        
        for (let lineIndex = 0; lineIndex < durationLines; lineIndex++) {
            const yPosition = lineYOffset + lineIndex * lineSpacing;
            const durationLine = drawSVGPath(blockGroup, underlinePath, currentX, yPosition, lineWidthScale, 1);
            setStroke(durationLine, this.config.noteColor, this.underline().width);
        }
    }

    // --- Augmentation Dots ---
    let augmentationX = noteEndX + noteSpacing; // Position after the number

    if (augmentationDots > 0 && this.measure) {   // fork
        noteEndX = this.drawAugmentationDots(blockGroup, currentX, augmentationDots);
    } else if (augmentationDots > 0) { // Dots only if no dash
        const dotSize = this.config.noteHeight * DOT_SIZE_FACTOR;
        const dotScale = dotSize / (PATH_SCALE * 0.15);
        for (let i = 0; i < augmentationDots; i++) {
            // Draw relative to noteG origin
            drawSVGPath(blockGroup, dotPath, augmentationX, 0, dotScale, dotScale);
            augmentationX += dotSize + noteSpacing;
        }
        noteEndX = augmentationX + noteSpacing;
    }

    return noteEndX - x; // Return the width of the content drawn
}


  /**
   * Draws Key and/or Time signatures.
   * @param container The SVG group to draw into (overlayG or signaturesG). **Must be SVGGElement.**
   * @param x The starting x position.
   * @param drawKey Draw the key signature (1=X).
   * @param drawTime Draw the time signature (X/Y).
   * @param drawTempo Draw the tempo marking (♩=qpm) after the time signature.
   * @returns The width of the drawn signatures.
   */
   private drawSignatures(
       container: SVGGElement,
       x: number,
       drawKey: boolean,
       drawTime: boolean,
       drawTempo = false
   ): number {
       let currentX = x;
       const spacing = this.estimatedNoteWidth * 0.3; // Spacing between elements
       const timeFontSize = `${this.smallFontSize}px`;
       const keyFontSize = `${this.numberFontSize}px`; // Key sig slightly larger

       // --- Key Signature (e.g., 1=C) ---
       if (drawKey) {
           const keySig = drawSVGText(container, this.keyCaption(), currentX, 0, keyFontSize, 'normal', 'start', 'middle', this.config.noteColor, 1, this.config.textFontFamily);
           // Fork: mark it so a host can hit-test the caption and edit in place.
           // Same idea as the stable `data-id` on note groups -- without a
           // handle these are anonymous <text> nodes and nothing can find them.
           keySig.setAttribute('data-signature', 'key');
           currentX += keySig.getBBox().width + spacing * 2; // More space after key sig
       }

       // --- Time Signature (e.g., 4/4) ---
       if (drawTime) {
            const timeStr = `${this.currentTimeSignature.numerator}/${this.currentTimeSignature.denominator}`;
            const timeSig = drawSVGText(
                container,
                timeStr,
                currentX,
                0,  // 保持与基线对齐
                timeFontSize,
                'normal',
                'start',
                'middle',  // 垂直居中
                this.config.noteColor,
                1,
                this.config.textFontFamily
            );
            timeSig.setAttribute('data-signature', 'time');   // Fork: see above
            currentX += timeSig.getBBox().width + spacing;
       }

       // --- Tempo Marking (e.g., ♩=96) ---
       // The quarter-note glyph (U+2669) is written as plain text and relies on
       // the browser's font fallback for display.
       if (drawTempo) {
            const tempoStr = `♩=${this.currentTempoQpm}`;
            const tempoSig = drawSVGText(
                container,
                tempoStr,
                currentX,
                0,  // 保持与基线对齐
                timeFontSize,
                'normal',
                'start',
                'middle',  // 垂直居中
                this.config.noteColor,
                1,
                this.config.textFontFamily
            );
            currentX += tempoSig.getBBox().width + spacing;
       }

       const totalWidth = currentX - x;

       // Update vertical bounds based on signature height
       // Use try-catch as getBBox can fail if element is not rendered
       try {
           const bounds = container.getBBox();
           const minY = bounds.y; // Relative to baseline
           const maxY = bounds.y + bounds.height;
           // Calculate required total height based on baseline and bounds
           const requiredHeight = Math.max(this.yBaseline + maxY, this.yBaseline - minY) + this.config.noteHeight * 0.5; // Add buffer
           this.height = Math.max(this.height, requiredHeight);
       } catch(e) {
           // Ignore error
       }


       // --- Blinking Logic (Overlay Only) ---
        if (container === this.overlayG && this.config.pixelsPerTimeStep > 0) {
             this.signaturesBlinking = true;
             setBlinkAnimation(this.overlayG, true);
        }


       return totalWidth;
   }

  /** Updates the current key if changed at the given time */
  private updateCurrentKey(timeQ: number): boolean {
      const newKey = this.jianpuModel.measuresInfo.keySignatureAtQ(timeQ, true); // Check for exact change
      const label = this.jianpuModel.measuresInfo.keySignatureLabelAtQ(timeQ);   // fork: 1=C to 6=A is a change too
      if (newKey !== -1 && (newKey !== this.currentKey || label !== this.currentKeyLabel)) {
          this.currentKey = newKey;
          this.currentKeyLabel = label;
          return true;
      }
      return false;
  }

  /** Updates the current time signature if changed at the given time */
  private updateCurrentTimeSignature(timeQ: number): boolean {
      const newTimeSig = this.jianpuModel.measuresInfo.timeSignatureAtQ(timeQ, true); // Check for exact change
      if (newTimeSig && (newTimeSig.numerator !== this.currentTimeSignature.numerator ||
                         newTimeSig.denominator !== this.currentTimeSignature.denominator))
      {
          this.currentTimeSignature = newTimeSig;
          return true;
      }
      return false;
  }

  /** Updates the current tempo if changed at the given time */
  private updateCurrentTempo(timeQ: number): boolean {
      const newTempo = this.jianpuModel.measuresInfo.tempoAtQ(timeQ, true); // Check for exact change
      if (newTempo !== -1) {   // fork: one that is written is printed, also when it is the playback default
          this.currentTempoQpm = newTempo;
          return true;
      }
      return false;
  }

  /**
   * Click handler using event delegation: instead of one listener per note
   * group, a single 'click' listener on mainSVG walks from the clicked
   * element up the parent chain and reports the first element whose data-id
   * is a known note id (a key of noteById, filled by drawNotes).
   *
   * Other elements also carry a data-id — block groups ("block-<start>"),
   * 'main-content', 'music', 'signatures', 'overlay' — but none of those ids
   * is ever a note id, so the same lookup filters them out. The walk stops
   * at mainSVG itself (the listener element, never a note). Clicks that hit
   * no note (bar lines, signatures, empty space) are silently ignored.
   */
  private handleNoteClick = (event: MouseEvent): void => {
    if (this.destroyed) return; // 已销毁：监听器本应已随 DOM 移除，防御外部复用 mainSVG 的极端情况
    if (!this.config.onNoteClick) return; // No callback configured: ignore clicks entirely
    let el = event.target as Element | null;
    while (el && el !== this.mainSVG) {
      const noteId = el.getAttribute('data-id');
      const note = noteId === null ? undefined : this.noteById.get(noteId);
      if (note) {
        this.config.onNoteClick(note, el as SVGGElement); // Note groups are always <g data-id>
        return;
      }
      el = el.parentElement;
    }
  };

  /** Handles scroll events to update the fixed signature overlay */
  private handleScrollEvent = (_event: Event) => {
    this.lastKnownScrollLeft = this.parentElement.scrollLeft;
    if (!this.isScrolling) {
      window.requestAnimationFrame(() => {
        this.updateOverlaySignaturesForScroll(this.lastKnownScrollLeft);
        this.isScrolling = false;
      });
    }
    this.isScrolling = true;
  };

  /** Scrolls the container to bring the active note into view */
  private scrollIntoViewIfNeeded(activeNotePosition: number) {
      const containerWidth = this.parentElement.getBoundingClientRect().width;
      const currentScroll = this.parentElement.scrollLeft;
      let targetScroll = currentScroll;

      if (this.config.scrollType === ScrollType.PAGE) {
          const scrollMargin = 20; // Margin from edge
          if (activeNotePosition < currentScroll + scrollMargin) {
              // Note is off the left edge
              targetScroll = activeNotePosition - scrollMargin;
          } else if (activeNotePosition > currentScroll + containerWidth - scrollMargin) {
              // Note is off the right edge
              targetScroll = activeNotePosition - containerWidth + scrollMargin;
          }
      } else { // NOTE or BAR scrolling (center the note/bar start)
          const centerOffset = containerWidth * 0.5;
          targetScroll = activeNotePosition - centerOffset;
      }

      // Clamp scroll position to valid range
      targetScroll = Math.max(0, Math.min(targetScroll, this.parentElement.scrollWidth - containerWidth));

      if (Math.abs(targetScroll - currentScroll) > 1) { // Only scroll if needed
          this.parentElement.scrollTo({
              left: targetScroll,
              behavior: 'smooth' // Use smooth scrolling
          });
           // Manually update overlay after scroll starts, as scroll event might lag
           this.updateOverlaySignaturesForScroll(targetScroll);
      }
  }

  /** Helper to update overlay based on a target scroll position */
   private updateOverlaySignaturesForScroll(scrollLeft: number) {
        const scrolledTimeQ = this.pixelsToTime(scrollLeft);
        const keyAtScroll = this.jianpuModel.measuresInfo.keySignatureAtQ(scrolledTimeQ);
        const timeSigAtScroll = this.jianpuModel.measuresInfo.timeSignatureAtQ(scrolledTimeQ) ?? this.currentTimeSignature;
        const tempoAtScroll = this.jianpuModel.measuresInfo.tempoAtQ(scrolledTimeQ);

        let needsRedraw = false;
        if (keyAtScroll !== this.currentKey) {
            this.currentKey = keyAtScroll;
            this.currentKeyLabel = this.jianpuModel.measuresInfo.keySignatureLabelAtQ(scrolledTimeQ);
            needsRedraw = true;
        }
         if (timeSigAtScroll.numerator !== this.currentTimeSignature.numerator ||
             timeSigAtScroll.denominator !== this.currentTimeSignature.denominator) {
             this.currentTimeSignature = timeSigAtScroll;
             needsRedraw = true;
         }
         if (tempoAtScroll !== this.currentTempoQpm) {
             this.currentTempoQpm = tempoAtScroll;
             needsRedraw = true;
         }

        if (needsRedraw) {
            while (this.overlayG.lastChild) this.overlayG.removeChild(this.overlayG.lastChild);
            if (!this.wraps()) this.drawSignatures(this.overlayG, 0, true, true, this.drawsTempo());
            // Blinking logic on scroll update
             if (scrollLeft < 10 && this.config.pixelsPerTimeStep > 0) {
                  setBlinkAnimation(this.overlayG, true); this.signaturesBlinking = true;
              } else if (this.config.pixelsPerTimeStep > 0) {
                  setBlinkAnimation(this.overlayG, false); this.signaturesBlinking = false;
              }
        }
   }


  /** Converts a pixel position to a time in quarter notes (proportional mode only) */
  private pixelsToTime(pixels: number): number {
      if (this.config.pixelsPerTimeStep <= 0) return 0; // Not applicable in compact mode
      // Use start time 0 for tempo context for general scroll position
      return this.jianpuModel.measuresInfo.timeToQuarters(pixels / this.config.pixelsPerTimeStep, 0);
  }

  /**
   * Exports the current score as a standalone, self-contained SVG string.
   *
   * The export is a deep clone of the live `mainSVG` (its width/height
   * attributes come along with the clone), plus:
   * - explicit xmlns / xmlns:xlink declarations so the file is valid
   *   standalone XML even when parsed outside the serializer;
   * - a white background `<rect>` inserted as the first child (an exported
   *   SVG is transparent by default, which is unreadable on dark pages);
   * - unless `includeOverlay` is false, the fixed signature overlay
   *   (`overlayG`) cloned into a plain `<g>` right after the background rect,
   *   so the key/time/tempo signatures currently shown by the overlay are
   *   part of the exported file.
   *
   * Overlay alignment (verified against clear()/updateLayout()): overlaySVG
   * is absolutely positioned at (0, 0) of the container div and mainSVG
   * starts at (0, 0) of the same div, and neither SVG declares a viewBox, so
   * both coordinate systems share a single origin with 1 unit = 1 px. The
   * overlay signatures are drawn starting at x = 0
   * (drawSignatures(this.overlayG, 0, ...)) — the same left edge the score
   * content starts at — so the overlayG clone needs no extra translation:
   * its own transform `translate(0, this.yBaseline)` already reproduces the
   * on-screen vertical offset (the score itself sits lower still, since
   * mainG carries `translate(0, yBaseline + verticalPadding)`). Signature
   * band and score content are therefore vertically disjoint by design,
   * which is also why placing the overlay clone below the score group in
   * paint order does not change the visible result.
   *
   * Note: the returned string is a snapshot of the *current* DOM. Playback
   * state — e.g. the active-note highlight color, or the signature blink
   * animation while it is running — is baked into the export as-is.
   *
   * @param includeOverlay Whether to include the fixed signature overlay in
   *     the export. Defaults to true.
   * @returns The standalone SVG markup, or an empty string if the renderer
   *     was already destroy()ed (the SVG structure is gone, nothing to
   *     serialize).
   */
  public toSVGString(includeOverlay = true): string {
    if (this.destroyed) return ''; // 已销毁：SVG 结构已释放，返回空字符串
    const exportSVG = this.mainSVG.cloneNode(true) as SVGSVGElement;

    // XMLSerializer normally emits namespace declarations on its own, but set
    // them explicitly as a safety net for standalone consumption.
    exportSVG.setAttribute('xmlns', SVGNS);
    exportSVG.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');

    // Defensive: updateLayout() always sets the width/height attributes on
    // mainSVG and cloneNode copies attributes, but fall back to the current
    // instance values should the attributes ever be missing.
    if (!exportSVG.getAttribute('width')) {
      exportSVG.setAttribute('width', `${this.width}`);
    }
    if (!exportSVG.getAttribute('height')) {
      exportSVG.setAttribute('height', `${this.height}`);
    }

    // White background first, so it paints below everything else.
    const background = document.createElementNS(SVGNS, 'rect');
    background.setAttribute('width', '100%');
    background.setAttribute('height', '100%');
    background.setAttribute('fill', 'white');
    exportSVG.insertBefore(background, exportSVG.firstChild);

    // Overlay clone goes after the background and before the score content
    // (background.nextSibling is the cloned mainG).
    if (includeOverlay) {
      const overlayWrapper = document.createElementNS(SVGNS, 'g');
      overlayWrapper.appendChild(this.overlayG.cloneNode(true));
      exportSVG.insertBefore(overlayWrapper, background.nextSibling);
    }

    return new XMLSerializer().serializeToString(exportSVG);
  }

  /**
   * Exports the current score via {@link toSVGString} and triggers a browser
   * download of it as an .svg file. Does nothing after destroy().
   * @param filename Suggested file name for the download. Defaults to
   *     'jianpu-score.svg'.
   */
  public downloadSVG(filename = 'jianpu-score.svg'): void {
    if (this.destroyed) return; // 已销毁：无内容可下载
    const svgString = this.toSVGString();
    if (!svgString) return; // Defensive: nothing to write
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none'; // 隐藏的 <a download>，仅用于触发下载
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

}