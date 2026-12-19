/**
 * Diagrama de arquitectura de una tarjeta de estudio, calculado al compilar.
 *
 * El flujo es una lista de etapas de arriba abajo. Cada etapa es un componente
 * (`"CloudFront"`) o varios en paralelo (`["Route 53", "CloudFront"]`); todas
 * las piezas de una etapa se conectan con todas las de la siguiente. El
 * resultado son coordenadas listas para pintar en un SVG: no hay librería de
 * diagramas ni JavaScript en el navegador.
 */

/** Una etapa del flujo: un componente o varios en paralelo. */
export type FlowStage = string | string[];

export interface DiagramLine {
  text: string;
  kind: 'title' | 'detail';
  /** Línea base del texto. */
  y: number;
}

export interface DiagramNode {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Centro horizontal: ancla del texto. */
  cx: number;
  lines: DiagramLine[];
}

export interface Diagram {
  width: number;
  height: number;
  nodes: DiagramNode[];
  /** Trazo de todos los conectores (atributo `d`). */
  edges: string;
  /** Puntas de flecha, rellenas (atributo `d`). */
  heads: string;
  /** Descripción en texto para lectores de pantalla. */
  label: string;
}

const WIDTH = 340;
const GAP_X = 10;
const GAP_Y = 30;
const PAD_X = 12;
const PAD_Y = 9;
const MIN_NODE = 104;
const HEAD = 7;
/** Tamaño de letra, alto de línea y ancho medio estimado de un carácter. */
const FONT = {
  title: { size: 13, line: 17, char: 7.3 },
  detail: { size: 11.5, line: 15, char: 6.1 },
} as const;

/** Nº máximo de componentes en paralelo que caben con texto legible. */
export const MAX_PARALLEL = 3;

/** Normaliza el flujo: cada etapa pasa a ser una lista de componentes. */
export function flowStages(flow: FlowStage[]): string[][] {
  return flow.map((stage) => (Array.isArray(stage) ? stage : [stage]));
}

/** "CloudFront (control de acceso)" → título "CloudFront", detalle "control de acceso". */
function splitLabel(label: string): { title: string; detail?: string } {
  const text = label.trim();
  if (!text.endsWith(')')) return { title: text };
  let depth = 0;
  for (let i = text.length - 1; i >= 0; i -= 1) {
    if (text[i] === ')') depth += 1;
    else if (text[i] === '(') depth -= 1;
    if (depth === 0) {
      const title = text.slice(0, i).trim();
      const detail = text.slice(i + 1, -1).trim();
      return title && detail ? { title, detail } : { title: text };
    }
  }
  return { title: text };
}

function wrap(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of text.split(/\s+/)) {
    if (current && current.length + 1 + word.length > maxChars) {
      lines.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

interface Measured {
  lines: { text: string; kind: 'title' | 'detail' }[];
  width: number;
  height: number;
}

function measure(label: string, maxWidth: number): Measured {
  const { title, detail } = splitLabel(label);
  const inner = maxWidth - PAD_X * 2;
  const lines: Measured['lines'] = [
    ...wrap(title, Math.floor(inner / FONT.title.char)).map((text) => ({ text, kind: 'title' as const })),
    ...(detail
      ? wrap(detail, Math.floor(inner / FONT.detail.char)).map((text) => ({ text, kind: 'detail' as const }))
      : []),
  ];
  const textWidth = Math.max(...lines.map((line) => line.text.length * FONT[line.kind].char));
  const textHeight = lines.reduce((sum, line) => sum + FONT[line.kind].line, 0);
  return {
    lines,
    width: Math.min(maxWidth, Math.max(MIN_NODE, Math.ceil(textWidth) + PAD_X * 2)),
    height: textHeight + PAD_Y * 2,
  };
}

const round = (value: number) => Math.round(value * 10) / 10;

export function layoutDiagram(flow: FlowStage[]): Diagram {
  const stages = flowStages(flow);
  const nodes: DiagramNode[] = [];
  const edges: string[] = [];
  const heads: string[] = [];
  let y = 1;
  let previous: DiagramNode[] = [];

  for (const stage of stages) {
    const slot = (WIDTH - GAP_X * (stage.length - 1)) / stage.length;
    const measured = stage.map((label) => measure(label, slot));
    // Las piezas en paralelo comparten ancho y alto para que la fila quede alineada.
    const width = Math.max(...measured.map((item) => item.width));
    const height = Math.max(...measured.map((item) => item.height));
    const rowWidth = width * stage.length + GAP_X * (stage.length - 1);
    let x = (WIDTH - rowWidth) / 2;

    const row = measured.map((item) => {
      const textHeight = item.height - PAD_Y * 2;
      let top = y + (height - textHeight) / 2;
      const lines = item.lines.map((line) => {
        const font = FONT[line.kind];
        const baseline = top + font.line / 2 + font.size * 0.35;
        top += font.line;
        return { ...line, y: round(baseline) };
      });
      const node: DiagramNode = { x: round(x), y, width: round(width), height, cx: round(x + width / 2), lines };
      x += width + GAP_X;
      return node;
    });

    if (previous.length > 0) {
      const from = previous[0]!.y + previous[0]!.height;
      const to = y;
      if (previous.length === 1 && row.length === 1) {
        edges.push(`M${row[0]!.cx} ${from}V${to - HEAD + 1}`);
      } else {
        // Varias piezas: bajan a una barra común y de ella sale una flecha a cada destino.
        const mid = round((from + to) / 2);
        const xs = [...previous, ...row].map((node) => node.cx);
        for (const node of previous) edges.push(`M${node.cx} ${from}V${mid}`);
        edges.push(`M${Math.min(...xs)} ${mid}H${Math.max(...xs)}`);
        for (const node of row) edges.push(`M${node.cx} ${mid}V${to - HEAD + 1}`);
      }
      for (const node of row) heads.push(`M${node.cx} ${to}l-4.5 -${HEAD}h9z`);
    }

    nodes.push(...row);
    previous = row;
    y += height + GAP_Y;
  }

  return {
    width: WIDTH,
    height: y - GAP_Y + 1,
    nodes,
    edges: edges.join(''),
    heads: heads.join(''),
    label: `Diagrama de la arquitectura: ${stages.map((stage) => stage.join(' y ')).join(' → ')}`,
  };
}
