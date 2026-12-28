import type { Changeset } from './changes';
import type { Side } from './paths';

export interface XY { x: number; y: number }
export type Extent = [[number, number], [number, number]];
export interface Viewport extends XY { zoom: number }

export interface FlowNode<D = any> {
  id: string;
  position: XY;
  data: D;
  type?: string;
  width?: number;
  height?: number;
  initialWidth?: number;
  initialHeight?: number;
  /** Set by the flow, through a `dimensions` change, when a node has no width and height. */
  measured?: { width?: number; height?: number };
  parentId?: string;
  extent?: 'parent' | Extent | null;
  expandParent?: boolean;
  origin?: [number, number];
  zIndex?: number;
  selected?: boolean;
  dragging?: boolean;
  resizing?: boolean;
  hidden?: boolean;
  draggable?: boolean;
  selectable?: boolean;
  connectable?: boolean;
  deletable?: boolean;
  focusable?: boolean;
  /** Only elements matching this selector start a drag. */
  dragHandle?: string;
  className?: string;
  style?: any;
  sourcePosition?: Side;
  targetPosition?: Side;
  ariaLabel?: string;
}

export interface FlowEdge<D = any> {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  /** `default` (bezier), `straight`, `step` or `smoothstep`. */
  type?: string;
  data?: D;
  selected?: boolean;
  selectable?: boolean;
  deletable?: boolean;
  hidden?: boolean;
  animated?: boolean;
  zIndex?: number;
  label?: string | number;
  className?: string;
  style?: any;
}

export interface Connection { source: string; sourceHandle: string | null; target: string; targetHandle: string | null }
export type HandleType = 'source' | 'target';
export interface HandleRef { nodeId: string; id: string | null; type: HandleType; position: Side; x: number; y: number }

/** A connection being dragged. Coordinates are flow coordinates. */
export interface ConnectionState {
  /** `null` while no handle is near. */
  isValid: boolean | null;
  from: XY;
  fromHandle: HandleRef;
  fromPosition: Side;
  fromNode: FlowNode;
  to: XY;
  toHandle: HandleRef | null;
  toPosition: Side;
  toNode: FlowNode | null;
  pointer: XY;
}

export type NodeChange<N = FlowNode> =
  | { id: string; type: 'position'; position?: XY; dragging?: boolean }
  | { id: string; type: 'dimensions'; dimensions?: { width: number; height: number }; resizing?: boolean; setAttributes?: boolean | 'width' | 'height' }
  | ElementChange<N>;
export type EdgeChange<E = FlowEdge> = ElementChange<E>;
export type ElementChange<T> =
  | { id: string; type: 'select'; selected: boolean }
  | { id: string; type: 'remove' }
  | { id: string; type: 'add'; item: T }
  | { id: string; type: 'replace'; item: T }
  | { id: string; type: 'update'; item: Partial<T> }
  | { id: string; type: 'data'; data: any; replace?: boolean };

export interface FitViewOptions { padding?: number; minZoom?: number; maxZoom?: number; duration?: number; nodes?: { id: string }[] }

type NodeEvent = (event: MouseEvent, node: FlowNode) => void;
type NodeDrag = (event: PointerEvent, node: FlowNode, nodes: FlowNode[]) => void;
type SelectionDrag = (event: PointerEvent, nodes: FlowNode[]) => void;
type Move = (event: Event | null, viewport: Viewport) => void;

/** Names, meanings and defaults are React Flow's. */
export interface FlowOptions {
  defaultViewport?: Viewport;
  minZoom?: number;
  maxZoom?: number;
  translateExtent?: Extent;
  nodeExtent?: Extent;
  nodeOrigin?: [number, number];
  fitView?: boolean;
  fitViewOptions?: FitViewOptions;

  nodesDraggable?: boolean;
  nodesConnectable?: boolean;
  nodesFocusable?: boolean;
  elementsSelectable?: boolean;
  selectNodesOnDrag?: boolean;
  nodeDragThreshold?: number;
  snapToGrid?: boolean;
  snapGrid?: [number, number];
  autoPanOnNodeDrag?: boolean;
  autoPanOnConnect?: boolean;
  autoPanOnSelection?: boolean;
  autoPanSpeed?: number;
  elevateNodesOnSelect?: boolean;
  elevateEdgesOnSelect?: boolean;

  /** `true`, or the mouse buttons that pan. */
  panOnDrag?: boolean | number[];
  panOnScroll?: boolean;
  panOnScrollSpeed?: number;
  zoomOnScroll?: boolean;
  zoomOnPinch?: boolean;
  zoomOnDoubleClick?: boolean;
  preventScrolling?: boolean;
  paneClickDistance?: number;
  selectionOnDrag?: boolean;
  selectionMode?: 'full' | 'partial';
  selectionKeyCode?: string | null;
  multiSelectionKeyCode?: string | null;
  deleteKeyCode?: string | null;
  disableKeyboardA11y?: boolean;

  connectionMode?: 'strict' | 'loose';
  connectionRadius?: number;
  connectionDragThreshold?: number;
  connectOnClick?: boolean;
  /** `default` (bezier), `straight`, `step` or `smoothstep`. */
  connectionLineType?: string;
  isValidConnection?: (connection: Connection) => boolean;

  /** Edge colours as CSS colours. */
  edgeColor?: string;
  selectedEdgeColor?: string;
  edgeWidth?: number;
  /** Set to `false` to draw edges as SVG even where WebGPU works. */
  webgpu?: boolean;

  onNodesChange?: (changes: Changeset<FlowNode, NodeChange>) => void;
  onEdgesChange?: (changes: Changeset<FlowEdge, EdgeChange>) => void;
  onNodeClick?: NodeEvent;
  onEdgeClick?: (event: MouseEvent, edge: FlowEdge) => void;
  onPaneClick?: (event: MouseEvent) => void;
  onNodeDragStart?: NodeDrag;
  onNodeDrag?: NodeDrag;
  onNodeDragStop?: NodeDrag;
  onSelectionDragStart?: SelectionDrag;
  onSelectionDrag?: SelectionDrag;
  onSelectionDragStop?: SelectionDrag;
  onSelectionStart?: (event: PointerEvent) => void;
  onSelectionEnd?: (event: PointerEvent) => void;
  onMoveStart?: Move;
  onMove?: Move;
  onMoveEnd?: Move;
  onConnectStart?: (event: Event, from: { nodeId: string; handleId: string | null; handleType: HandleType }) => void;
  onConnect?: (connection: Connection) => void;
  onConnectEnd?: (event: Event, state: ConnectionState) => void;
  onBeforeDelete?: (items: { nodes: FlowNode[]; edges: FlowEdge[] }) => Promise<boolean | { nodes: FlowNode[]; edges: FlowEdge[] }>;
  onDelete?: (items: { nodes: FlowNode[]; edges: FlowEdge[] }) => void;
  onNodesDelete?: (nodes: FlowNode[]) => void;
  onEdgesDelete?: (edges: FlowEdge[]) => void;
}
