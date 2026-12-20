/**
 * OOXML Exact-Position Slide Scene Types
 * Represents a PowerPoint (.pptx) slide faithfully with percentage coordinates
 * converted from EMU (off/ext), theme-resolved colors, shapes, text runs,
 * tables, and embedded images.
 *
 * Module guideline: Keep this file focused and strictly under 700 lines of code.
 */

export interface OoxmlTextRun {
  text: string;
  color?: string;
  fontSizePt?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  fontFamily?: string;
}

export interface OoxmlParagraph {
  runs: OoxmlTextRun[];
  align?: 'left' | 'center' | 'right' | 'justify';
  bullet?: boolean;
  bulletChar?: string;
  lineHeight?: number;
  spaceAfterPt?: number;
}

export interface OoxmlBaseElement {
  x: number; // % of slide width (0..100)
  y: number; // % of slide height (0..100)
  w: number; // % of slide width (0..100)
  h: number; // % of slide height (0..100)
  rotationDeg?: number;
}

export interface OoxmlShapeElement extends OoxmlBaseElement {
  kind: 'shape';
  geom: 'rect' | 'roundRect' | 'ellipse' | 'line';
  fill?: string;
  borderColor?: string;
  borderWidthPx?: number;
  borderRadiusPct?: number;
  shadowCss?: string;
  paragraphs?: OoxmlParagraph[];
  valign?: 'top' | 'middle' | 'bottom';
  padLeftPt?: number;
  padRightPt?: number;
  padTopPt?: number;
  padBottomPt?: number;
}

export interface OoxmlImageElement extends OoxmlBaseElement {
  kind: 'image';
  src: string;
  alt?: string;
  fit?: 'cover' | 'contain';
}

export interface OoxmlTableElement extends OoxmlBaseElement {
  kind: 'table';
  rows: Array<Array<{ text: string; fill?: string; color?: string; bold?: boolean }>>;
}

export type OoxmlElement = OoxmlShapeElement | OoxmlImageElement | OoxmlTableElement;

export interface OoxmlSlideScene {
  widthEmu: number;
  heightEmu: number;
  backgroundColor?: string;
  backgroundImage?: string;
  elements: OoxmlElement[];
}
