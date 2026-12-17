export interface Point {
  x: number;
  y: number;
}

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ToolId =
  | 'hand'
  | 'select'
  | 'rectangle'
  | 'diamond'
  | 'ellipse'
  | 'triangle'
  | 'cylinder'
  | 'parallelogram'
  | 'pill'
  | 'cloud'
  | 'callout'
  | 'table'
  | 'frame'
  | 'sticky'
  | 'card'
  | 'arrow'
  | 'line'
  | 'freedraw'
  | 'text'
  | 'eraser'
  | 'laser';

export type ElementType =
  | 'rectangle'
  | 'diamond'
  | 'ellipse'
  | 'triangle'
  | 'cylinder'
  | 'parallelogram'
  | 'pill'
  | 'cloud'
  | 'callout'
  | 'table'
  | 'frame'
  | 'sticky'
  | 'card'
  | 'arrow'
  | 'line'
  | 'freedraw'
  | 'text'
  | 'image';

export type StrokeStyle = 'solid' | 'dashed' | 'dotted';
export type FillStyle = 'hachure' | 'cross-hatch' | 'solid' | 'tint';
export type RoughnessLevel = 0 | 1 | 2;
export type RoundnessType = 'sharp' | 'round';
export type ArrowheadType = 'none' | 'arrow' | 'triangle' | 'dot';
export type FontFamilyType = 'hand' | 'sans' | 'mono';
export type TextAlignType = 'left' | 'center' | 'right';
export type GridStyleMode = 'dots' | 'lines';
export type ResearchCardKind = 'paper' | 'claim' | 'query' | 'metric' | 'code';

export type ArchitectureIconId =
  | 'database'
  | 'api'
  | 'cloud'
  | 'agent'
  | 'gpu'
  | 'vector'
  | 'queue'
  | 'browser'
  | 'auth'
  | 'cache'
  | 'user'
  | 'pipeline'
  | 'llm'
  | 'storage';

export type AlignMode =
  | 'left'
  | 'centerX'
  | 'right'
  | 'top'
  | 'centerY'
  | 'bottom'
  | 'distH'
  | 'distV'
  | 'packH'
  | 'packV'
  | 'matchWidth'
  | 'matchHeight';

export interface BindingRef {
  elementId: string;
  focus: number;
  gap: number;
}

export interface StyleConfig {
  strokeColor: string;
  backgroundColor: string;
  fillStyle: FillStyle;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  roughness: RoughnessLevel;
  roundness: RoundnessType;
  opacity: number;
  fontFamily: FontFamilyType;
  fontSize: number;
  textAlign: TextAlignType;
  startArrowhead: ArrowheadType;
  endArrowhead: ArrowheadType;
  elbowed: boolean;
  cardKind: ResearchCardKind;
}

export interface DrawElement {
  id: string;
  type: ElementType;
  /** Optional custom human-readable layer name (editable via F2, Layers panel, or Inspector). */
  name?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
  seed: number;
  strokeColor: string;
  backgroundColor: string;
  fillStyle: FillStyle;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  roughness: RoughnessLevel;
  roundness: RoundnessType;
  opacity: number;
  /** Relative points to (x, y) for line, arrow, and freedraw strokes. */
  points?: Point[];
  /** Optional custom user-placed intermediate bend points (relative to x, y) for arrows/lines. */
  waypoints?: Point[];
  /** Normalized pressure samples matching freedraw `points` (0..1). */
  pressures?: number[];
  /** Relative quadratic control point from (x, y) when arrow/line is curved. */
  curvePoint?: Point | null;
  /** Optional vector architecture icon rendered cleanly inside shapes. */
  iconName?: ArchitectureIconId;
  /** Embedded data URL for `type === 'image'`. */
  imageDataUrl?: string;
  naturalWidth?: number;
  naturalHeight?: number;
  /** Text content for standalone text, shape labels, sticky notes, frame titles, or card body. */
  text?: string;
  /** Lightweight grid properties for `type === 'table'`. */
  tableRows?: number;
  tableCols?: number;
  tableData?: string[][];
  tableHeader?: boolean;
  /** Structured header & source metadata for Lumina Research Cards (`type === 'card'`). */
  cardTitle?: string;
  cardKind?: ResearchCardKind;
  cardSource?: string;
  cardRefId?: string;
  cardPageNumber?: number;
  fontFamily: FontFamilyType;
  fontSize: number;
  textAlign: TextAlignType;
  startArrowhead?: ArrowheadType;
  endArrowhead?: ArrowheadType;
  elbowed?: boolean;
  startBinding?: BindingRef | null;
  endBinding?: BindingRef | null;
  groupIds?: string[];
  isLocked?: boolean;
  isHidden?: boolean;
  updatedAt: number;
}

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export type HandleId =
  | 'nw'
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w'
  | 'rotate'
  | 'start'
  | 'end'
  | 'curve'
  | `wp:${number}`
  | `addwp:${number}`;

export interface LaserPoint {
  x: number;
  y: number;
  createdAt: number;
}

export interface AlignmentGuide {
  orientation: 'vertical' | 'horizontal';
  pos: number;
  start: number;
  end: number;
  kind?: 'align' | 'spacing';
  label?: string;
}

export interface DrawBoard {
  id: string;
  name: string;
  elements: DrawElement[];
  groupNames?: Record<string, string>;
  gridEnabled: boolean;
  snapToGrid: boolean;
  gridStyle?: GridStyleMode;
  updatedAt: number;
}

export interface DrawScene {
  type: 'lumina-draw';
  version: 2;
  elements: DrawElement[];
  groupNames?: Record<string, string>;
  gridEnabled: boolean;
  snapToGrid: boolean;
  gridStyle?: GridStyleMode;
}

export interface EditingTextState {
  elementId: string;
  initialText: string;
  isNewTextElement: boolean;
  /** Present when editing a specific cell of a `table` element. */
  tableCell?: { row: number; col: number };
}

export type AskLuminaMode = 'analyze' | 'expand' | 'implement' | 'papers';
