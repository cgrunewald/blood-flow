/** React Flow's names for types that are called something else here, or have no name of their own. */
import type {
  Connection, ConnectionState, EdgeChange, EdgeMarker, Extent, FitViewOptions, Flow, FlowEdge, FlowInstance, FlowNode, FlowOptions, HandleType, InternalNode, Labels, Motion, NodeChange, NodeHandle,
  ResizeOptions, ResizeParams, Selection, Side, SmoothStepParams, Viewport, XY,
} from '@grunewaldlabs/blood-flow-core';
import type { ComponentProps, ComponentType, HTMLAttributes, MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import type { ConnectionLineProps, EdgeProps } from './edges';
import type { ControlsProps, NodeResizeControlProps, ResizeHandlers } from './extras';
import type { NoConnection } from './hooks';
import type { ReactFlowState } from './stores';

type Option<K extends keyof FlowOptions> = NonNullable<FlowOptions[K]>;
type Resize<K extends keyof ResizeHandlers> = NonNullable<ResizeHandlers[K]>;
type Change<C, T> = Extract<C, { type: T }>;

export type XYPosition = XY;
export type XYZPosition = XY & { z: number };
export type Dimensions = { width: number; height: number };
export type Box = XY & { x2: number; y2: number };
export type Transform = [number, number, number];
export type CoordinateExtent = Extent;
export type NodeOrigin = [number, number];
export type SnapGrid = [number, number];
export type ColorMode = 'light' | 'dark' | 'system';
export type ZIndexMode = Option<'zIndexMode'>;
export type AriaLabelConfig = Labels;
export type ProOptions = { account?: string; hideAttribution: boolean };

export type OnNodesChange<N extends FlowNode = FlowNode> = (changes: { applyTo(nodes: N[]): N[]; toArray(): NodeChange<N>[] }) => void;
export type OnEdgesChange<E extends FlowEdge = FlowEdge> = (changes: { applyTo(edges: E[]): E[]; toArray(): EdgeChange<E>[] }) => void;
export type AddChange<T = FlowNode> = { id?: string; type: 'add'; item: T; index?: number };
export type ReplaceChange<T = FlowNode> = { id: string; type: 'replace'; item: T };
export type RemoveChange = Change<NodeChange, 'remove'>;
export type SelectionChange = Change<NodeChange, 'select'>;
export type PositionChange = Change<NodeChange, 'position'>;
export type DimensionChange = Change<NodeChange, 'dimensions'>;

export type OnInit<N extends FlowNode = FlowNode, E extends FlowEdge = FlowEdge> = (instance: FlowInstance<N, E>) => void;
export type OnNodesDelete<N extends FlowNode = FlowNode> = (nodes: N[]) => void;
export type OnEdgesDelete<E extends FlowEdge = FlowEdge> = (edges: E[]) => void;
export type OnDelete<N extends FlowNode = FlowNode, E extends FlowEdge = FlowEdge> = (items: { nodes: N[]; edges: E[] }) => void;
export type OnBeforeDelete<N extends FlowNode = FlowNode, E extends FlowEdge = FlowEdge> = (items: { nodes: N[]; edges: E[] }) => Promise<boolean | { nodes: N[]; edges: E[] }>;
export type NodeMouseHandler<N extends FlowNode = FlowNode> = (event: ReactMouseEvent, node: N) => void;
export type EdgeMouseHandler<E extends FlowEdge = FlowEdge> = (event: ReactMouseEvent, edge: E) => void;
export type OnNodeDrag<N extends FlowNode = FlowNode> = (event: PointerEvent, node: N, nodes: N[]) => void;
export type SelectionDragHandler<N extends FlowNode = FlowNode> = (event: PointerEvent, nodes: N[]) => void;
export type OnSelectionDrag = Option<'onSelectionDrag'>;
export type OnSelectionChangeParams<N extends FlowNode = FlowNode, E extends FlowEdge = FlowEdge> = { nodes: N[]; edges: E[] };
export type OnSelectionChangeFunc = (selection: Selection) => void;
export type UnselectNodesAndEdgesParams<N extends FlowNode = FlowNode, E extends FlowEdge = FlowEdge> = { nodes?: N[]; edges?: E[] };
export type UseOnSelectionChangeOptions = { onChange: OnSelectionChangeFunc };
export type UseOnViewportChangeOptions = { onStart?: (v: Viewport) => void; onChange?: (v: Viewport) => void; onEnd?: (v: Viewport) => void };
export type UseNodesInitializedOptions = { includeHiddenNodes?: boolean };
export type SelectionRect = Dimensions & XY & { startX: number; startY: number };
export type OnMove = Option<'onMove'>;
export type OnMoveStart = OnMove;
export type OnMoveEnd = OnMove;

export type OnConnect = (connection: Connection) => void;
export type OnConnectStart = Option<'onConnectStart'>;
export type OnConnectStartParams = { nodeId: string; handleId: string | null; handleType: HandleType };
export type OnConnectEnd = Option<'onConnectEnd'>;
export type OnReconnect<E extends FlowEdge = FlowEdge> = (edge: E, connection: Connection) => void;
export type IsValidConnection = Option<'isValidConnection'>;
export type ConnectionInProgress = ConnectionState;
export type FinalConnectionState = Omit<ConnectionState, 'inProgress'> | Omit<NoConnection, 'inProgress'>;
export type ConnectionLineComponentProps = ConnectionLineProps;
export type HandleBounds = NodeHandle;

export type ReactFlowInstance<N extends FlowNode = FlowNode, E extends FlowEdge = FlowEdge> = FlowInstance<N, E>;
export type ReactFlowJsonObject<N extends FlowNode = FlowNode, E extends FlowEdge = FlowEdge> = { nodes: N[]; edges: E[]; viewport: Viewport };
export type ReactFlowStore = ReactFlowState;
export type DeleteElementsOptions = { nodes?: { id: string }[]; edges?: { id: string }[] };
export type FitView = FlowInstance['fitView'];
export type FitViewParams = FitViewOptions;
export type FitBounds = FlowInstance['fitBounds'];
export type FitBoundsOptions = NonNullable<Parameters<FitBounds>[1]>;
export type SetCenter = FlowInstance['setCenter'];
export type SetCenterOptions = NonNullable<Parameters<SetCenter>[2]>;
export type SetViewport = FlowInstance['setViewport'];
export type ViewportHelperFunctionOptions = Motion;
export type ViewportHelperFunctions = Pick<FlowInstance, 'zoomIn' | 'zoomOut' | 'zoomTo' | 'getZoom' | 'setViewport' | 'getViewport' | 'setCenter' | 'fitBounds' | 'screenToFlowPosition' | 'flowToScreenPosition'>;
export type GeneralHelpers<N extends FlowNode = FlowNode, E extends FlowEdge = FlowEdge> = Omit<FlowInstance<N, E>, keyof ViewportHelperFunctions | 'flow' | 'layout' | 'viewportInitialized'>;

export type BuiltInNode = FlowNode<{ label: string }> & { type?: 'input' | 'output' | 'default' } | FlowNode<Record<string, never>> & { type: 'group' };
export type BuiltInEdge = FlowEdge & { type?: 'default' | 'straight' | 'step' | 'smoothstep' | 'simplebezier' };
export type NodeWrapperProps<N extends FlowNode = FlowNode> = { id: string; node?: InternalNode<N>; flow?: Flow };
export type EdgeWrapperProps<E extends FlowEdge = FlowEdge> = { id: string; edge?: E; flow?: Flow };
export type EdgeMarkerType = string | EdgeMarker;
export type DefaultEdgeOptions = Option<'defaultEdgeOptions'>;
export type EdgeLabelOptions = Pick<EdgeProps, 'label' | 'labelStyle' | 'labelShowBg' | 'labelBgStyle' | 'labelBgPadding' | 'labelBgBorderRadius'>;
export type EdgeLabelRendererProps = { children?: ReactNode };
export type EdgeComponentProps = EdgeLabelOptions & Partial<EdgeProps> & Pick<EdgeProps, 'sourceX' | 'sourceY' | 'targetX' | 'targetY'>;
export type EdgeComponentWithPathOptions<O> = EdgeComponentProps & { pathOptions?: O };
export type BezierPathOptions = { curvature?: number };
export type SmoothStepPathOptions = { offset?: number; borderRadius?: number; stepPosition?: number };
export type BezierEdgeProps = EdgeComponentWithPathOptions<BezierPathOptions>;
export type SmoothStepEdgeProps = EdgeComponentWithPathOptions<SmoothStepPathOptions>;
export type StepEdgeProps = EdgeComponentWithPathOptions<{ offset?: number }>;
export type StraightEdgeProps = Omit<EdgeComponentProps, 'sourcePosition' | 'targetPosition'>;
export type SimpleBezierEdgeProps = EdgeComponentProps;
type Ends = { sourceX: number; sourceY: number; sourcePosition?: Side; targetX: number; targetY: number; targetPosition?: Side };
export type GetBezierPathParams = Ends & { curvature?: number };
export type GetSmoothStepPathParams = SmoothStepParams;
export type GetStraightPathParams = Omit<Ends, 'sourcePosition' | 'targetPosition'>;

export type ControlProps = ControlsProps;
export type ResizeControlProps = NodeResizeControlProps;
export type ResizeControlLineProps = NodeResizeControlProps & { position?: ControlLinePosition };
export type ControlLinePosition = Side;
export type ControlPosition = NonNullable<ResizeOptions['position']>;
export type ControlButtonProps = ComponentProps<'button'>;
export type ShouldResize = Resize<'shouldResize'>;
export type OnResizeStart = Resize<'onResizeStart'>;
export type OnResize = Resize<'onResize'>;
export type OnResizeEnd = Resize<'onResizeEnd'>;
export type ResizeParamsWithDirection = ResizeParams & { direction: number[] };
export type GetMiniMapNodeAttribute<N extends FlowNode = FlowNode> = (node: N) => string;
export type MiniMapNodes = { nodeColor?: string | GetMiniMapNodeAttribute; nodeStrokeColor?: string | GetMiniMapNodeAttribute; nodeClassName?: string | GetMiniMapNodeAttribute; nodeBorderRadius?: number; nodeStrokeWidth?: number; nodeComponent?: ComponentType<any>; onClick?: (event: ReactMouseEvent, nodeId: string) => void };
/** More attributes and handlers for the element of a node or an edge. */
export type DomAttributes = HTMLAttributes<HTMLElement>;
