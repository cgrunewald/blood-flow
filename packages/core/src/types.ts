import type { OnError } from './errors';
import type { Motion } from './motion';
import type { Route } from './route';
import type { Changeset } from './changes';
import type { KeyCode } from './keys';
import type { LayoutOptions } from './layout';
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
  ariaRole?: string;
  /** More attributes for its element, such as `data-…`, `title` or `onPointerDown`, under React's names. */
  domAttributes?: Record<string, any>;
  /** Where its handles are, for drawing edges on a server. In a browser they are measured. */
  handles?: (Pick<NodeHandle, 'type' | 'position' | 'x' | 'y'> & Partial<NodeHandle>)[];
}

export interface NodeHandle { id: string | null; type: HandleType; nodeId: string; position: Side; x: number; y: number; width: number; height: number }
/** A node with what the flow knows about it. */
export interface InternalNode<N extends FlowNode = FlowNode> extends FlowNode {
  measured: { width?: number; height?: number };
  internals: { positionAbsolute: XY; z: number; userNode: N; handleBounds?: { source: NodeHandle[] | null; target: NodeHandle[] | null } };
}

/** An arrowhead. `width` and `height` default to 12.5 stroke widths. */
export interface EdgeMarker {
  type: 'arrow' | 'arrowclosed';
  color?: string;
  width?: number;
  height?: number;
  markerUnits?: string;
  orient?: string;
  strokeWidth?: number;
}

export interface FlowEdge<D = any> {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  /** `default` (bezier), `straight`, `step`, `smoothstep`, `simplebezier`, or one of your own. */
  type?: string;
  data?: D;
  selected?: boolean;
  selectable?: boolean;
  deletable?: boolean;
  hidden?: boolean;
  animated?: boolean;
  focusable?: boolean;
  /** Whether its ends can be dragged to other handles: both, or only one. Needs `onReconnect`. */
  reconnectable?: boolean | HandleType;
  ariaLabel?: string | null;
  ariaRole?: string;
  /** More attributes for its element, such as `data-…`, `title` or `onPointerDown`, under React's names. */
  domAttributes?: Record<string, any>;
  /** Width of the invisible line that takes clicks. Defaults to 20; 0 for none. */
  interactionWidth?: number;
  /** `curvature` for curves; `borderRadius`, `offset` and `stepPosition` for stepped edges. */
  pathOptions?: { curvature?: number; borderRadius?: number; offset?: number; stepPosition?: number };
  zIndex?: number;
  label?: string | number;
  labelStyle?: Record<string, any>;
  /** Whether the label has a box behind it. Defaults to true. */
  labelShowBg?: boolean;
  labelBgStyle?: Record<string, any>;
  /** Room between the label and the edge of its box. Defaults to `[2, 4]`. */
  labelBgPadding?: [number, number];
  labelBgBorderRadius?: number;
  /** An arrowhead, or the id of your own SVG `<marker>`. */
  markerStart?: EdgeMarker | string;
  markerEnd?: EdgeMarker | string;
  className?: string;
  style?: any;
}

export interface Connection { source: string; sourceHandle: string | null; target: string; targetHandle: string | null }
export type HandleType = 'source' | 'target';
export interface HandleRef { nodeId: string; id: string | null; type: HandleType; position: Side; x: number; y: number }

/** A connection being dragged. Coordinates are flow coordinates. */
export interface ConnectionState {
  inProgress: true;
  /** `null` while no handle is near. */
  isValid: boolean | null;
  from: XY;
  fromHandle: HandleRef;
  fromPosition: Side;
  fromNode: InternalNode;
  to: XY;
  toHandle: HandleRef | null;
  toPosition: Side;
  toNode: InternalNode | null;
  pointer: XY;
}

export type NodeChange<N = FlowNode> =
  | { id: string; type: 'position'; position?: XY; positionAbsolute?: XY; dragging?: boolean }
  | { id: string; type: 'dimensions'; dimensions?: { width: number; height: number }; resizing?: boolean; setAttributes?: boolean | 'width' | 'height' }
  | ElementChange<N>;
export type EdgeChange<E = FlowEdge> = ElementChange<E>;
export type ElementChange<T> =
  | { id: string; type: 'select'; selected: boolean }
  | { id: string; type: 'remove' }
  /** React Flow declares `index` as well, and like here never reads it. */
  | { id: string; type: 'add'; item: T; index?: number }
  | { id: string; type: 'replace'; item: T }
  | { id: string; type: 'update'; item: Partial<T> }
  | { id: string; type: 'data'; data: any; replace?: boolean };

/** A number of pixels, or text such as `20px` or `5%` of the pane. */
export type PaddingValue = number | `${number}px` | `${number}%`;
export type Padding = PaddingValue | { x?: PaddingValue; y?: PaddingValue; top?: PaddingValue; right?: PaddingValue; bottom?: PaddingValue; left?: PaddingValue };
export interface FitViewOptions extends Motion { /** Defaults to `5%`. */ padding?: Padding; minZoom?: number; maxZoom?: number; nodes?: { id: string }[]; includeHiddenNodes?: boolean }

/** An edge that the host draws, with where it runs. A new object whenever any of it changes. */
export interface DrawnEdge {
  edge: FlowEdge;
  sourceX: number; sourceY: number; sourcePosition: Side;
  targetX: number; targetY: number; targetPosition: Side;
  z: number;
  /** The way that automatic layout found around other nodes, for `getRoutedPath`. Gone once an end has moved by itself. */
  route?: Route;
  /** References to use as `marker-start` and `marker-end`. */
  markerStart?: string;
  markerEnd?: string;
  /** Its end is being dragged elsewhere, so nothing but its anchors should show. */
  reconnecting: boolean;
}

export interface NodeConnection extends Connection { edgeId: string }
export interface Selection { nodes: FlowNode[]; edges: FlowEdge[] }

type NodeEvent = (event: MouseEvent, node: FlowNode) => void;
type EdgeEvent = (event: MouseEvent, edge: FlowEdge) => void;
type ConnectStart = (event: Event, from: { nodeId: string; handleId: string | null; handleType: HandleType }) => void;
type NodeDrag = (event: PointerEvent, node: FlowNode, nodes: FlowNode[]) => void;
type SelectionDrag = (event: PointerEvent, nodes: FlowNode[]) => void;
type Move = (event: Event | null, viewport: Viewport) => void;

export const LABELS = {
  'node.a11yDescription.default': 'Press enter or space to select a node. You can then use the arrow keys to move the node around. Press delete to remove it and escape to cancel.',
  'node.a11yDescription.keyboardDisabled': 'Press enter or space to select a node. Press delete to remove it and escape to cancel.',
  'node.a11yDescription.ariaLiveMessage': ({ direction, x, y }: { direction: string; x: number; y: number }) => `Moved selected node ${direction}. New position, x: ${x}, y: ${y}`,
  'edge.a11yDescription.default': 'Press enter or space to select an edge. You can then press delete to remove it or escape to cancel.',
  'controls.ariaLabel': 'Control Panel',
  'controls.zoomIn.ariaLabel': 'Zoom In',
  'controls.zoomOut.ariaLabel': 'Zoom Out',
  'controls.fitView.ariaLabel': 'Fit View',
  'controls.interactive.ariaLabel': 'Toggle Interactivity',
  'minimap.ariaLabel': 'Mini Map',
  'handle.ariaLabel': 'Handle',
};
export type Labels = typeof LABELS;

/** What the user is doing with the pane. A new object whenever any of it changes. */
export interface Interaction {
  paneDragging: boolean;
  userSelectionActive: boolean;
  nodesSelectionActive: boolean;
  multiSelectionActive: boolean;
  /** In pixels of the pane, except for the corner it started from, which is in flow coordinates. */
  userSelectionRect: { x: number; y: number; width: number; height: number; startX: number; startY: number } | null;
  /** The first of two handles that are connected by clicking them. */
  connectionClickStartHandle: { nodeId: string; id: string | null; type: HandleType } | null;
}
export type ChangeMiddleware<C> = (changes: C[]) => C[];

/** How nodes look from far away. The names are those of the minimap. */
export interface FarView {
  /** Nodes are boxes while the zoom is below this. */
  zoom: number;
  /** A CSS colour. By default the background in a node's `style`, or else grey. */
  nodeColor?: string | ((node: FlowNode) => string);
  /** In the units of the flow. Defaults to 3. */
  nodeBorderRadius?: number;
}

/** Names, meanings and defaults are React Flow's. */
export interface FlowOptions {
  defaultViewport?: Viewport;
  /** Shows exactly this view. Take changes from `onViewportChange` and pass them back in. */
  viewport?: Viewport;
  minZoom?: number;
  maxZoom?: number;
  translateExtent?: Extent;
  nodeExtent?: Extent;
  nodeOrigin?: [number, number];
  fitView?: boolean;
  fitViewOptions?: FitViewOptions;
  /**
   * `true` removes nodes that are off screen, so that huge diagrams stay fast. `false` keeps every node mounted, along
   * with what its elements remember, such as typed text and scroll positions. Without it, diagrams of up to 500 nodes
   * stay mounted.
   */
  onlyRenderVisibleElements?: boolean;
  /**
   * Arranges the nodes when the flow opens, and again whenever nodes, edges or sizes change. In between, nodes can be
   * dragged as usual. Takes `true` or the options of `layout`.
   */
  autoLayout?: boolean | LayoutOptions;
  /** Edge types that the host draws, through `getDrawnEdges`. In React this comes from `edgeTypes`. */
  ownEdgeTypes?: string[];
  /** Given to every edge that doesn't say otherwise. */
  defaultEdgeOptions?: Partial<FlowEdge>;

  nodesDraggable?: boolean;
  nodesConnectable?: boolean;
  nodesFocusable?: boolean;
  edgesFocusable?: boolean;
  edgesReconnectable?: boolean;
  /** Size of the area at an edge's end that can be dragged. Defaults to 10. */
  reconnectRadius?: number;
  /** Brings a node into view when the Tab key reaches it. Defaults to true. */
  autoPanOnNodeFocus?: boolean;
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
  /** `basic` raises what is selected, `auto` also keeps each group with its nodes above the group before, `manual` leaves it all to `zIndex`. */
  zIndexMode?: 'basic' | 'auto' | 'manual';

  /** `true`, or the mouse buttons that pan. */
  panOnDrag?: boolean | number[];
  panOnScroll?: boolean;
  panOnScrollSpeed?: number;
  panOnScrollMode?: 'free' | 'vertical' | 'horizontal';
  /** Held down, the pane pans by dragging and scrolling, whatever else is set. Defaults to `Space`. */
  panActivationKeyCode?: KeyCode | null;
  /** Held down, the wheel zooms. Defaults to Meta on macOS and Control elsewhere. */
  zoomActivationKeyCode?: KeyCode | null;
  zoomOnScroll?: boolean;
  zoomOnPinch?: boolean;
  zoomOnDoubleClick?: boolean;
  preventScrolling?: boolean;
  /** How far the pointer must move before the pane pans, or selects with `selectionOnDrag`. Less is a click. Defaults to 1. */
  paneDragThreshold?: number;
  /** The former name of `paneDragThreshold`. */
  paneClickDistance?: number;
  selectionOnDrag?: boolean;
  selectionMode?: 'full' | 'partial';
  selectionKeyCode?: KeyCode | null;
  multiSelectionKeyCode?: KeyCode | null;
  deleteKeyCode?: KeyCode | null;
  disableKeyboardA11y?: boolean;
  noDragClassName?: string;
  noPanClassName?: string;
  noWheelClassName?: string;

  connectionMode?: 'strict' | 'loose';
  connectionRadius?: number;
  connectionDragThreshold?: number;
  connectOnClick?: boolean;
  /** `default` (bezier), `straight`, `step` or `smoothstep`. */
  connectionLineType?: string;
  connectionLineStyle?: Record<string, any>;
  /** Style of the `svg` around that line. */
  connectionLineContainerStyle?: Record<string, any>;
  /** Draws no line for a connection being made, because the host does. */
  ownConnectionLine?: boolean;
  isValidConnection?: (connection: Connection) => boolean;

  /** Size of the pane where it can't be measured: on a server, or while it isn't shown. */
  width?: number;
  height?: number;
  /** Shows the flow in light or dark, whatever the page does. */
  forceColorMode?: 'light' | 'dark' | 'system';
  /** What screen readers and tooltips say. What is left out stays in English. */
  ariaLabelConfig?: Partial<Labels>;
  /** Logs every change that is reported. */
  debug?: boolean;

  /** Edge colours as CSS colours. */
  edgeColor?: string;
  selectedEdgeColor?: string;
  edgeWidth?: number;
  /** The colour of arrowheads that have none of their own. Defaults to `#b1b1b7`. */
  defaultMarkerColor?: string;
  /** Set to `false` to draw edges as SVG, even where WebGPU or WebGL works. */
  webgpu?: boolean;
  /**
   * Below a zoom, draws nodes as plain boxes on the canvas of the edges, and none of their components. That keeps very
   * large diagrams smooth while all of them is in view. Nodes can't be clicked, dragged or focused then. Has no effect
   * where edges are SVG.
   */
  farView?: FarView;

  /**
   * Told what is wrong with what you pass, such as an edge to a handle that isn't there, once for each problem. Without
   * it, development builds show a warning.
   */
  onError?: OnError;
  onNodesChange?: (changes: Changeset<FlowNode, NodeChange>) => void;
  onEdgesChange?: (changes: Changeset<FlowEdge, EdgeChange>) => void;
  onNodeClick?: NodeEvent;
  onNodeDoubleClick?: NodeEvent;
  onNodeMouseEnter?: NodeEvent;
  onNodeMouseMove?: NodeEvent;
  onNodeMouseLeave?: NodeEvent;
  onNodeContextMenu?: NodeEvent;
  onEdgeClick?: EdgeEvent;
  onEdgeDoubleClick?: EdgeEvent;
  onEdgeMouseEnter?: EdgeEvent;
  onEdgeMouseMove?: EdgeEvent;
  onEdgeMouseLeave?: EdgeEvent;
  onEdgeContextMenu?: EdgeEvent;
  /** An edge's end was dropped on another handle. `reconnectEdge` makes the new list. Without this, ends can't be dragged. */
  onReconnect?: (edge: FlowEdge, connection: Connection) => void;
  /** `handleType` is the end that stays. */
  onReconnectStart?: (event: MouseEvent, edge: FlowEdge, handleType: HandleType) => void;
  onReconnectEnd?: (event: MouseEvent, edge: FlowEdge, handleType: HandleType, state: ConnectionState) => void;
  onPaneClick?: (event: MouseEvent) => void;
  onPaneContextMenu?: (event: MouseEvent) => void;
  onPaneMouseEnter?: (event: MouseEvent) => void;
  onPaneMouseMove?: (event: MouseEvent) => void;
  onPaneMouseLeave?: (event: MouseEvent) => void;
  onPaneScroll?: (event: WheelEvent) => void;
  onSelectionChange?: (selection: Selection) => void;
  onSelectionContextMenu?: (event: MouseEvent, nodes: FlowNode[]) => void;
  onNodeDragStart?: NodeDrag;
  onNodeDrag?: NodeDrag;
  onNodeDragStop?: NodeDrag;
  onSelectionDragStart?: SelectionDrag;
  onSelectionDrag?: SelectionDrag;
  onSelectionDragStop?: SelectionDrag;
  onSelectionStart?: (event: PointerEvent) => void;
  onSelectionEnd?: (event: PointerEvent) => void;
  onViewportChange?: (viewport: Viewport) => void;
  onMoveStart?: Move;
  onMove?: Move;
  onMoveEnd?: Move;
  onConnectStart?: ConnectStart;
  onClickConnectStart?: ConnectStart;
  onClickConnectEnd?: (event: Event, state: ConnectionState) => void;
  onConnect?: (connection: Connection) => void;
  onConnectEnd?: (event: Event, state: ConnectionState) => void;
  onBeforeDelete?: (items: { nodes: FlowNode[]; edges: FlowEdge[] }) => Promise<boolean | { nodes: FlowNode[]; edges: FlowEdge[] }>;
  onDelete?: (items: { nodes: FlowNode[]; edges: FlowEdge[] }) => void;
  onNodesDelete?: (nodes: FlowNode[]) => void;
  onEdgesDelete?: (edges: FlowEdge[]) => void;
}
