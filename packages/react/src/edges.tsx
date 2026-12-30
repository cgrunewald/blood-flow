import { anchorAt, type ConnectionState, type DrawnEdge, edgeClass, edgeLabel, type Flow, type FlowEdge, getBezierPath, getRoutedPath, getSimpleBezierPath, getSmoothStepPath, getStraightPath, type HandleRef, type InternalNode, type PathResult, type Route, type Side, type XY } from '@grunewaldlabs/blood-flow-core';
import { type ComponentType, type CSSProperties, memo, type ReactNode, type SVGAttributes, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { isStill, useFlow } from './context';
import { remember } from './events';
import { useConnection } from './hooks';

interface LabelProps {
  label?: ReactNode;
  labelStyle?: CSSProperties;
  labelShowBg?: boolean;
  labelBgStyle?: CSSProperties;
  labelBgPadding?: [number, number];
  labelBgBorderRadius?: number;
}
/** Props of an edge component. Takes the type of the edge. */
export interface EdgeProps<E extends { data?: any } = FlowEdge> extends LabelProps {
  id: string;
  type?: string;
  source: string;
  target: string;
  sourceHandleId?: string | null;
  targetHandleId?: string | null;
  data?: E['data'];
  sourceX: number;
  sourceY: number;
  sourcePosition: Side;
  targetX: number;
  targetY: number;
  targetPosition: Side;
  selected?: boolean;
  animated?: boolean;
  selectable?: boolean;
  deletable?: boolean;
  style?: CSSProperties;
  markerStart?: string;
  markerEnd?: string;
  interactionWidth?: number;
  pathOptions?: FlowEdge['pathOptions'];
  /** The way that automatic layout found around other nodes. `getRoutedPath(type, props, route)` draws it. */
  route?: Route;
}
export type EdgeTypes = Record<string, ComponentType<any>>;

export interface BaseEdgeProps extends Omit<SVGAttributes<SVGPathElement>, 'path'>, LabelProps {
  path: string;
  labelX?: number;
  labelY?: number;
  interactionWidth?: number;
}
/** The line of an edge, a wide invisible one that takes clicks, and the label. */
export function BaseEdge({ path, labelX, labelY, label, labelStyle, labelShowBg, labelBgStyle, labelBgPadding, labelBgBorderRadius, interactionWidth = 20, className, ...rest }: BaseEdgeProps) {
  return (
    <>
      <path {...rest} d={path} fill="none" className={`react-flow__edge-path ${className ?? ''}`} />
      {interactionWidth ? <path d={path} fill="none" className="react-flow__edge-interaction" style={{ strokeWidth: interactionWidth }} /> : null}
      {label && labelX !== undefined && labelY !== undefined && (
        <EdgeText x={labelX} y={labelY} {...{ label, labelStyle, labelShowBg, labelBgStyle, labelBgPadding, labelBgBorderRadius }} />
      )}
    </>
  );
}

export interface EdgeTextProps extends Omit<SVGAttributes<SVGGElement>, 'x' | 'y'>, LabelProps { x: number; y: number }
export const EdgeText = memo(function EdgeText({ x, y, label, labelStyle, labelShowBg = true, labelBgStyle, labelBgPadding: [px, py] = [2, 4], labelBgBorderRadius = 2, children, className, ...rest }: EdgeTextProps) {
  const ref = useRef<SVGTextElement>(null);
  // A server can only guess how large the text is.
  const [{ width, height }, setBox] = useState(() => (typeof window === 'undefined' ? { width: String(label).length * 6, height: 12 } : { width: 0, height: 0 }));
  useLayoutEffect(() => { if (ref.current) { const b = ref.current.getBBox(); setBox({ width: b.width, height: b.height }); } }, [label]);
  if (!label) return null;
  return (
    <g transform={`translate(${x - width / 2} ${y - height / 2})`} className={`react-flow__edge-textwrapper ${className ?? ''}`} visibility={width ? 'visible' : 'hidden'} {...rest}>
      {labelShowBg && <rect className="react-flow__edge-textbg" x={-px} y={-py} width={width + 2 * px} height={height + 2 * py} rx={labelBgBorderRadius} ry={labelBgBorderRadius} style={labelBgStyle} />}
      <text ref={ref} className="react-flow__edge-text" y={height / 2} dy="0.3em" style={labelStyle}>{label}</text>
      {children}
    </g>
  );
});

type BuiltinProps = Partial<EdgeProps> & Pick<EdgeProps, 'sourceX' | 'sourceY' | 'targetX' | 'targetY'>;
const builtin = (name: string, type: string, path: (p: BuiltinProps) => PathResult) => {
  const Edge = memo(function Edge(p: BuiltinProps) {
    const [d, labelX, labelY] = p.route ? getRoutedPath(type, p, p.route, p.pathOptions?.borderRadius) : path(p);
    const { id, label, labelStyle, labelShowBg, labelBgStyle, labelBgPadding, labelBgBorderRadius, style, markerStart, markerEnd, interactionWidth } = p;
    return <BaseEdge path={d} {...{ id, labelX, labelY, label, labelStyle, labelShowBg, labelBgStyle, labelBgPadding, labelBgBorderRadius, style, markerStart, markerEnd, interactionWidth }} />;
  });
  Edge.displayName = name;
  return Edge;
};
export const BezierEdge = builtin('BezierEdge', 'default', (p) => getBezierPath({ ...p, curvature: p.pathOptions?.curvature }));
export const SimpleBezierEdge = builtin('SimpleBezierEdge', 'simplebezier', getSimpleBezierPath);
export const StraightEdge = builtin('StraightEdge', 'straight', getStraightPath);
export const SmoothStepEdge = builtin('SmoothStepEdge', 'smoothstep', (p) => getSmoothStepPath({ ...p, ...p.pathOptions }));
export const StepEdge = builtin('StepEdge', 'step', (p) => getSmoothStepPath({ ...p, ...p.pathOptions, borderRadius: 0 }));

export const EdgeView = memo(function EdgeView({ flow, drawn, types }: { flow: Flow; drawn: DrawnEdge; types: EdgeTypes }) {
  const { edge, z, reconnecting, sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition } = drawn;
  const { rules } = flow;
  const Type = types[rules.type(edge)] ?? BezierEdge;
  const [selectable, focusable, ends] = [rules.selectable(edge), rules.focusable(edge), rules.reconnectable(edge)];
  return (
    <svg style={{ zIndex: z }}>
      <g className={edgeClass(edge, rules)} data-id={edge.id} data-testid={`rf__edge-${edge.id}`} tabIndex={focusable ? 0 : undefined} role={edge.ariaRole ?? (focusable ? 'group' : 'img')}
        aria-roledescription="edge" aria-label={edgeLabel(edge)} aria-describedby={focusable ? rules.description : undefined}
        // React passes on clicks from labels and toolbars, which are elsewhere in the page.
        onClick={(ev) => { if (!ev.currentTarget.contains(ev.target as Node)) flow.edgeClick(remember(ev), edge.id); }} {...edge.domAttributes}>
        {!reconnecting && (
          <Type id={edge.id} type={edge.type && rules.type(edge)} source={edge.source} target={edge.target} sourceHandleId={edge.sourceHandle} targetHandleId={edge.targetHandle} data={edge.data}
            {...{ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, selectable, route: drawn.route }} selected={edge.selected} animated={edge.animated} deletable={edge.deletable ?? true}
            label={edge.label} labelStyle={edge.labelStyle} labelShowBg={edge.labelShowBg} labelBgStyle={edge.labelBgStyle} labelBgPadding={edge.labelBgPadding}
            labelBgBorderRadius={edge.labelBgBorderRadius} style={edge.style} markerStart={drawn.markerStart} markerEnd={drawn.markerEnd} interactionWidth={edge.interactionWidth} pathOptions={edge.pathOptions} />
        )}
        {ends && (['source', 'target'] as const).filter((end) => ends === true || ends === end).map((end) => {
          const { x, y } = anchorAt(drawn, end, rules.radius);
          return <circle key={end} className={`react-flow__edgeupdater react-flow__edgeupdater-${end}`} cx={x} cy={y} r={rules.radius} />;
        })}
      </g>
    </svg>
  );
});

export const Edges = memo(function Edges({ flow, types }: { flow: Flow; types: EdgeTypes }) {
  const drawn = useSyncExternalStore(flow.subscribeDrawnEdges, flow.getDrawnEdges);
  return createPortal(drawn.map((d) => <EdgeView key={d.edge.id} flow={flow} drawn={d} types={types} />), flow.ownEdgesEl);
});

export interface ConnectionLineProps {
  connectionLineType: string;
  connectionLineStyle?: CSSProperties;
  fromNode: InternalNode;
  fromHandle: HandleRef;
  fromX: number;
  fromY: number;
  fromPosition: Side;
  toX: number;
  toY: number;
  toPosition: Side;
  connectionStatus: 'valid' | 'invalid' | null;
  toNode: InternalNode | null;
  toHandle: HandleRef | null;
  pointer: XY;
}
export type ConnectionLineComponent = ComponentType<ConnectionLineProps>;
export function OwnConnectionLine({ flow, Line, style }: { flow: Flow; Line: ConnectionLineComponent; style?: CSSProperties }) {
  const state = useConnection();
  if (!state.inProgress) return null;
  const { from, to, fromNode, fromHandle, fromPosition, toNode, toHandle, toPosition, pointer, isValid } = state as ConnectionState;
  const connectionStatus = isValid === null ? null : isValid ? 'valid' : 'invalid';
  return createPortal(
    <g className={`react-flow__connection ${connectionStatus ?? ''}`}>
      <Line connectionLineType={flow.options.connectionLineType ?? 'default'} connectionLineStyle={style} fromX={from.x} fromY={from.y} toX={to.x} toY={to.y}
        {...{ fromNode, fromHandle, fromPosition, toNode, toHandle, toPosition, connectionStatus, pointer }} />
    </g>, flow.overlay);
}

/** Shows HTML in the coordinates of the flow, above the edges and below the nodes. Meant for labels of your own edges. */
export function EdgeLabelRenderer({ children }: { children?: ReactNode }) {
  const flow = useFlow();
  // A server can't put them elsewhere in the page. In a foreign object they lie at the same coordinates.
  if (isStill(flow)) return <foreignObject width={10000} height={10000} style={{ overflow: 'visible' }}><div className="react-flow__edgelabel-renderer">{children}</div></foreignObject>;
  return flow && createPortal(children, flow.labelsEl);
}
