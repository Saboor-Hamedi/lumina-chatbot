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
  | 'arrow'
  | 'line'
  | 'freedraw'
  | 'text'
  | 'image';

export type StrokeStyle = 'solid' | 'dashed' | 'dotted';
export type FillStyle = 'hachure' | 'cross-hatch' | 'solid';
export type RoughnessLevel = 0 | 1 | 2;
export type RoundnessType = 'sharp' | 'round';
export type ArrowheadType = 'none' | 'arrow' | 'triangle' | 'dot';
export type FontFamilyType = 'hand' | 'sans' | 'mono';
export type TextAlignType = 'left' | 'center' | 'right';
export type AlignMode =
  | 'left'
  | 'centerX'
  | 'right'
  | 'top'
  | 'centerY'
  | 'bottom'
  | 'distH'
  | 'distV';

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
}

export interface DrawElement {
  id: string;
  type: ElementType;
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
  /** Normalized pressure samples matching freedraw `points` (0..1). */
  pressures?: number[];
  /** Relative quadratic control point from (x, y) when arrow/line is curved. */
  curvePoint?: Point | null;
  /** Embedded data URL for `type === 'image'`. */
  imageDataUrl?: string;
  naturalWidth?: number;
  naturalHeight?: number;
  /** Text content for standalone text or centered label inside shapes. */
  text?: string;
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
  | 'curve';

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
}

export interface DrawBoard {
  id: string;
  name: string;
  elements: DrawElement[];
  gridEnabled: boolean;
  snapToGrid: boolean;
  updatedAt: number;
}

export interface DrawScene {
  type: 'lumina-draw';
  version: 1;
  elements: DrawElement[];
  gridEnabled: boolean;
  snapToGrid: boolean;
}

export interface EditingTextState {
  elementId: string;
  initialText: string;
  isNewTextElement: boolean;
}
