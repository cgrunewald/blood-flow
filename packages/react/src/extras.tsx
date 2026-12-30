import {
  type Align, type BackgroundOptions, boundsOf, controlLabel, createBackground, createMiniMap, type Flow, type FlowNode, getEdgeToolbarTransform, getNodeToolbarTransform, ICONS, isInteractive,
  type ControlsOptions, type MiniMapOptions, panelClass, type PanelPosition, RESIZE_CORNERS, RESIZE_LINES, type ResizeControlVariant, type ResizeOptions, setInteractive, type Side, type XY,
} from '@grunewaldlabs/blood-flow-core';
import { type ButtonHTMLAttributes, type ComponentType, type CSSProperties, type HTMLAttributes, memo, type MouseEvent, type ReactNode, type Ref, type RefObject, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { asReact, createDragEvents, type ResizeDragEvent } from './events';
import { NodeContext, useFlow, isStill } from './context';
import { EdgeLabelRenderer } from './edges';
import { useEdge, useInternalNodes, useNodes, useReactFlow, useViewport } from './hooks';

export interface PanelProps extends HTMLAttributes<HTMLDivElement> { position?: PanelPosition; ref?: Ref<HTMLDivElement> }
/** Something that stays in a corner of the flow. */
export function Panel({ position, className, ...rest }: PanelProps) { return <div className={panelClass(position, className)} {...rest} />; }

/** Keeps a part of the core in the page for as long as the component is there. */
function useExtra<O, T extends { el: HTMLElement; update(o: O): void; destroy(): void }>(create: (flow: Flow, o: O, el?: HTMLElement) => T, options: O, style?: CSSProperties, host?: RefObject<HTMLElement | null>): T | null {
  const flow = useFlow();
  const [made, setMade] = useState<T | null>(null);
  const latest = useRef(options);
  latest.current = options;
  useLayoutEffect(() => {
    if (!flow) return;
    const x = create(flow, latest.current, host?.current ?? undefined);
    if (!host) flow.container.append(x.el);
    setMade(x);
    return () => { x.destroy(); setMade(null); };
  }, [flow, create, host]);
  const applied = useRef<{ made: T; key: O; style?: CSSProperties } | null>(null);
  useLayoutEffect(() => {
    if (!made) return;
    const was = applied.current;
    const keys = Object.keys(options as object) as (keyof O)[];
    if (was?.made !== made || keys.some((k) => String(was.key[k]) !== String(options[k]))) made.update(options);
    // Handlers and functions are often new each time without being different.
    else Object.assign(was.key as object, options);
    if (style && was?.style !== style) for (const [k, v] of Object.entries(style)) {
      if (k.startsWith('--')) made.el.style.setProperty(k, String(v));
      else (made.el.style as any)[k] = typeof v === 'number' && !/^(opacity|zIndex|flex|order)$/.test(k) ? `${v}px` : v;
    }
    applied.current = { made, key: options, style };
  });
  return made;
}

export interface BackgroundProps extends BackgroundOptions { style?: CSSProperties }
export const Background = memo(function Background({ style, ...options }: BackgroundProps) {
  useExtra(createBackground, options, style);
  return null;
});

export interface MiniMapNodeProps { id: string; x: number; y: number; width: number; height: number; color?: string; strokeColor?: string; strokeWidth?: number; className: string; borderRadius: number; shapeRendering: string; selected: boolean; style?: CSSProperties; onClick?: (event: MouseEvent, id: string) => void }
export interface MiniMapProps extends Omit<MiniMapOptions, 'ownNodes' | 'onClick' | 'onNodeClick'>, Omit<HTMLAttributes<HTMLDivElement>, 'onClick'> {
  nodeComponent?: ComponentType<MiniMapNodeProps>;
  onClick?: (event: MouseEvent, at: XY) => void;
  onNodeClick?: (event: MouseEvent, node: FlowNode) => void;
}
const MAP_OPTIONS = new Set(['position', 'width', 'height', 'className', 'nodeColor', 'nodeStrokeColor', 'nodeClassName', 'nodeBorderRadius', 'nodeStrokeWidth', 'bgColor', 'maskColor', 'maskStrokeColor', 'maskStrokeWidth',
  'offsetScale', 'pannable', 'zoomable', 'inversePan', 'zoomStep', 'ariaLabel']);
const pixels = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && /^[\d.]+(px)?$/.test(v) ? parseFloat(v) : undefined);
export const MiniMap = memo(function MiniMap({ style, nodeComponent, onClick, onNodeClick, children, ...given }: MiniMapProps) {
  const flow = useFlow();
  const el = useRef<HTMLDivElement>(null);
  const options = Object.fromEntries(Object.entries(given).filter(([k]) => MAP_OPTIONS.has(k))) as MiniMapOptions;
  const rest = Object.fromEntries(Object.entries(given).filter(([k]) => !MAP_OPTIONS.has(k)));
  const svg = () => el.current?.querySelector('.react-flow__minimap-svg') ?? null;
  const o: MiniMapOptions = { ...options, onClick: onClick && ((ev, at) => onClick(asReact(ev, svg), at)), onNodeClick: onNodeClick && ((ev, n) => onNodeClick(asReact(ev, svg), n)), width: options.width ?? pixels(style?.width), height: options.height ?? pixels(style?.height), ownNodes: !!nodeComponent };
  const map = useExtra(createMiniMap, o, undefined, el);
  return flow && !isStill(flow) && (
    <div data-testid="rf__minimap" {...rest} ref={el} className={panelClass(o.position ?? 'bottom-right', 'react-flow__minimap', o.className)} style={style}>
      {map && nodeComponent && createPortal(<OwnMiniMapNodes Node={nodeComponent} o={o} onNodeClick={onNodeClick} />, map.nodesEl)}
      {children}
    </div>
  );
});
/** The node that a minimap would show, to build your own `nodeComponent` on. */
export const MiniMapNode = memo(function MiniMapNode({ id, x, y, width, height, style, color, strokeColor, strokeWidth, className, borderRadius, shapeRendering, selected, onClick }: MiniMapNodeProps) {
  return <rect className={['react-flow__minimap-node', selected && 'selected', className].filter(Boolean).join(' ')} {...{ x, y, width, height, shapeRendering }} rx={borderRadius} ry={borderRadius}
    style={{ fill: color || (style?.background as string) || style?.backgroundColor, stroke: strokeColor, strokeWidth }} onClick={onClick && ((ev) => onClick(ev, id))} />;
});
function OwnMiniMapNodes({ Node, o, onNodeClick }: { Node: ComponentType<MiniMapNodeProps>; o: MiniMapOptions; onNodeClick: MiniMapProps['onNodeClick'] }) {
  const flow = useFlow();
  useNodes();
  const of = (v: string | ((n: FlowNode) => string) | undefined, n: FlowNode) => (typeof v === 'function' ? v(n) : v);
  const all: ReactNode[] = [];
  flow?.eachNode((n, x, y, width, height) => all.push(
    <Node key={n.id} id={n.id} {...{ x, y, width, height }} color={of(o.nodeColor, n)} strokeColor={of(o.nodeStrokeColor, n)} strokeWidth={o.nodeStrokeWidth} className={of(o.nodeClassName, n) ?? ''}
      borderRadius={o.nodeBorderRadius ?? 5} shapeRendering="geometricPrecision" selected={!!n.selected} style={n.style} onClick={onNodeClick && ((ev) => { ev.stopPropagation(); onNodeClick(ev, n); })} />));
  return all;
}

/** A button for `<Controls>`. */
export function ControlButton({ className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) { return <button type="button" className={`react-flow__controls-button ${className ?? ''}`} {...rest} />; }
const Icon = ({ name }: { name: keyof typeof ICONS }) => <svg viewBox={ICONS[name][0]}><path d={ICONS[name][1]} /></svg>;
export interface ControlsProps extends ControlsOptions {
  style?: CSSProperties;
  children?: ReactNode;
  'aria-label'?: string;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onFitView?: () => void;
  onInteractiveChange?: (interactive: boolean) => void;
}
export const Controls = memo(function Controls({
  position = 'bottom-left', orientation = 'vertical', showZoom = true, showFitView = true, showInteractive = true, fitViewOptions, className, style, children, onZoomIn, onZoomOut, onFitView, onInteractiveChange, 'aria-label': label,
}: ControlsProps) {
  const flow = useFlow();
  const it = useReactFlow();
  useSyncExternalStore(flow?.subscribeOptions ?? (() => () => {}), () => flow?.options.ariaLabelConfig, () => undefined);
  const interactive = useSyncExternalStore(flow?.subscribeOptions ?? (() => () => {}), () => !flow || isInteractive(flow), () => true);
  const [most, least] = useViewport((v) => [v.zoom >= (flow?.options.maxZoom ?? 2), v.zoom <= (flow?.options.minZoom ?? 0.5)]);
  const button = (name: 'zoomIn' | 'zoomOut' | 'fitView' | 'interactive', icon: keyof typeof ICONS, run: () => void, disabled?: boolean) => (
    <ControlButton className={`react-flow__controls-${name.toLowerCase()}`} title={controlLabel(flow, name)} aria-label={controlLabel(flow, name)} onClick={run} disabled={disabled}><Icon name={icon} /></ControlButton>
  );
  return (
    <Panel data-testid="rf__controls" className={['react-flow__controls', orientation, className].filter(Boolean).join(' ')} position={position} style={style} aria-label={label ?? flow?.labels['controls.ariaLabel'] ?? 'Control Panel'}>
      {showZoom && button('zoomIn', 'zoomIn', () => { void it.zoomIn(); onZoomIn?.(); }, most)}
      {showZoom && button('zoomOut', 'zoomOut', () => { void it.zoomOut(); onZoomOut?.(); }, least)}
      {showFitView && button('fitView', 'fitView', () => { void it.fitView(fitViewOptions); onFitView?.(); })}
      {showInteractive && button('interactive', interactive ? 'unlocked' : 'locked', () => { if (flow) setInteractive(flow, !interactive); onInteractiveChange?.(!interactive); })}
      {children}
    </Panel>
  );
});

export interface NodeToolbarProps extends HTMLAttributes<HTMLDivElement> { nodeId?: string | string[]; isVisible?: boolean; position?: Side; offset?: number; align?: Align }
/** Shows something beside a node, at its own size whatever the zoom. By default while that node alone is selected. */
export function NodeToolbar({ nodeId, isVisible, position = 'top', offset = 10, align = 'center', className, style, children, ...rest }: NodeToolbarProps) {
  const own = useContext(NodeContext)?.id;
  const nodes = useInternalNodes([nodeId ?? own ?? ''].flat());
  const one = nodes.length === 1 && !!nodes[0].selected;
  // Everyone's selection matters only to the toolbar of a selected node.
  return (isVisible ?? one) && nodes.length ? <OpenToolbar always={isVisible === true} {...{ nodes, position, offset, align, className, style }} rest={rest}>{children}</OpenToolbar> : null;
}
function OpenToolbar({ nodes, always, position, offset, align, className, style, rest, children }: {
  nodes: ReturnType<typeof useInternalNodes>; always: boolean; position: Side; offset: number; align: Align; className?: string; style?: CSSProperties; rest: HTMLAttributes<HTMLDivElement>; children: ReactNode;
}) {
  const flow = useFlow();
  const view = useViewport();
  const all = useNodes();
  if (!flow || isStill(flow) || (!always && all.filter((n) => n.selected).length !== 1)) return null;
  const r = boundsOf(nodes.map((n) => ({ ...n.internals.positionAbsolute, width: n.measured.width ?? 0, height: n.measured.height ?? 0 })));
  return createPortal(
    <div className={`react-flow__node-toolbar ${className ?? ''}`} data-id={nodes.map((n) => n.id).join(' ')} {...rest}
      style={{ position: 'absolute', top: 0, left: 0, transform: getNodeToolbarTransform(r, view, position, offset, align), zIndex: Math.max(...nodes.map((n) => n.internals.z + 1)), ...style }}>
      {children}
    </div>, flow.surface);
}

export interface EdgeToolbarProps extends HTMLAttributes<HTMLDivElement> { edgeId: string; x: number; y: number; isVisible?: boolean; alignX?: 'left' | 'center' | 'right'; alignY?: 'top' | 'center' | 'bottom' }
/** The same for a point of an edge. By default while the edge is selected. */
export function EdgeToolbar({ edgeId, isVisible, ...rest }: EdgeToolbarProps) {
  const edge = useEdge(edgeId);
  return edge && (isVisible ?? edge.selected) ? <OpenEdgeToolbar edgeId={edgeId} {...rest} /> : null;
}
function OpenEdgeToolbar({ edgeId, x, y, alignX, alignY, className, style, ...rest }: Omit<EdgeToolbarProps, 'isVisible'>) {
  const zoom = useViewport((v) => v.zoom);
  const flow = useFlow();
  const z = flow?.getDrawnEdges().find((d) => d.edge.id === edgeId)?.z ?? 0;
  return (
    <EdgeLabelRenderer>
      <div className={`react-flow__edge-toolbar ${className ?? ''}`} data-id={edgeId} {...rest}
        style={{ position: 'absolute', transform: getEdgeToolbarTransform(x, y, zoom, alignX, alignY), transformOrigin: '0 0', zIndex: z, pointerEvents: 'all', ...style }} />
    </EdgeLabelRenderer>
  );
}

/** The handlers of a resizer. */
export interface ResizeHandlers {
  shouldResize?: (event: ResizeDragEvent, params: Parameters<NonNullable<ResizeOptions['shouldResize']>>[1]) => boolean;
  onResizeStart?: (event: ResizeDragEvent, params: Parameters<NonNullable<ResizeOptions['onResizeStart']>>[1]) => void;
  onResize?: (event: ResizeDragEvent, params: Parameters<NonNullable<ResizeOptions['onResize']>>[1]) => void;
  onResizeEnd?: (event: ResizeDragEvent, params: Parameters<NonNullable<ResizeOptions['onResizeEnd']>>[1]) => void;
}
export interface NodeResizeControlProps extends Omit<ResizeOptions, keyof ResizeHandlers>, ResizeHandlers { nodeId?: string; variant?: ResizeControlVariant; className?: string; style?: CSSProperties; color?: string; autoScale?: boolean; children?: ReactNode }
/** One line or corner inside a node that resizes it, with your own look. */
export const NodeResizeControl = memo(function NodeResizeControl({ nodeId, variant = 'handle', className, style, color, autoScale = true, children, position = variant === 'line' ? 'right' : 'bottom-right', ...options }: NodeResizeControlProps) {
  const flow = useFlow();
  const ref = useRef<HTMLDivElement>(null);
  const handle = variant === 'handle';
  const scale = useViewport((v) => (handle && autoScale ? Math.max(1 / v.zoom, 1) : undefined));
  const [event] = useState(() => createDragEvents(() => ref.current));
  useLayoutEffect(() => {
    if (!ref.current) return;
    const { shouldResize, onResizeStart, onResize, onResizeEnd } = options;
    flow?.resizers.set(ref.current, {
      ...options, position, nodeId,
      onResizeStart: (ev, p) => { const e = event('start', ev); onResizeStart?.(e, p); },
      onResize: (ev, p) => onResize?.(event('drag', ev), p),
      onResizeEnd: (ev, p) => onResizeEnd?.(event('end', ev), p),
      shouldResize: shouldResize && ((ev, p) => shouldResize(event('drag', ev), p)),
    });
  });
  return (
    <div ref={ref} className={['react-flow__resize-control nodrag', ...position.split('-'), variant, className].filter(Boolean).join(' ')}
      style={{ ...style, scale, ...(color && { [handle ? 'backgroundColor' : 'borderColor']: color }) }}>{children}</div>
  );
});

export interface NodeResizerProps extends Omit<ResizeOptions, 'position' | 'resizeDirection' | keyof ResizeHandlers>, ResizeHandlers { nodeId?: string; isVisible?: boolean; color?: string; handleClassName?: string; handleStyle?: CSSProperties; lineClassName?: string; lineStyle?: CSSProperties; autoScale?: boolean }
/** Lines and corners around a node that resize it. */
export function NodeResizer({ isVisible = true, handleClassName, handleStyle, lineClassName, lineStyle, ...rest }: NodeResizerProps) {
  if (!isVisible) return null;
  return (
    <>
      {RESIZE_LINES.map((p) => <NodeResizeControl key={p} position={p} variant="line" className={lineClassName} style={lineStyle} {...rest} />)}
      {RESIZE_CORNERS.map((p) => <NodeResizeControl key={p} position={p} className={handleClassName} style={handleStyle} {...rest} />)}
    </>
  );
}
