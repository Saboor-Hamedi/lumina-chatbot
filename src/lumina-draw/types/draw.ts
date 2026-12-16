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
  | 'text';

export type StrokeStyle = 'solid' | 'dashed' | 'dotted';
export type FillStyle = 'hachure' | 'cross-hatch' | 'solid';
export type RoughnessLevel = 0 | 1 | 2;
export type RoundnessType = 'sharp' | 'round';
export type ArrowheadType = 'none' | 'arrow' | 'triangle' | 'dot';
export type FontFamilyType = 'hand' | 'sans' | 'mono';
export type TextAlignType = 'left' | 'center' | 'right';

export interface BindingRef {
  elementId: string;
  /** Offset along target perimeter/center so connectors follow cleanly. */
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
  /** Optional text content for standalone text or inside rectangle/diamond/ellipse shapes. */
  text?: string;
  fontFamily: FontFamilyType;
  fontSize: number;
  textAlign: TextAlignType;
  startArrowhead?: ArrowheadType;
  endArrowhead?: ArrowheadType;
  elbowed?: boolean;
  startBinding?: BindingRef | null;
  endBinding?: BindingRef | null;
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
  | 'end';

export interface LaserPoint {
  x: number;
  y: number;
  createdAt: number;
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
