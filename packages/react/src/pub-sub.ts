/** Tells listeners about single nodes, edges and handles. Under React Flow's names; the hooks here don't need it. */
import type { ConnectionState, Flow, HandleType } from '@grunewaldlabs/blood-flow-core';
import type { Holder } from './context';
import type { NoConnection } from './hooks';

type Listener = () => void;
export interface HandleArgs { nodeId: string; id?: string | null; type: HandleType }
type Connecting = ConnectionState | NoConnection | null;
const keyOf = (h: HandleArgs | null | undefined) => (h ? `${h.nodeId}-${h.id ?? null}-${h.type}` : '');

class Topic {
  private all = new Map<string, { fns: Set<Listener>; was: unknown }>();
  constructor(private read: (id: string) => unknown = () => undefined) {}
  add(id: string, fn: Listener) {
    const one = this.all.get(id) ?? { fns: new Set(), was: this.read(id) };
    this.all.set(id, one);
    one.fns.add(fn);
    return () => { one.fns.delete(fn); if (!one.fns.size && this.all.get(id) === one) this.all.delete(id); };
  }
  tell(ids: Iterable<string> = [...this.all.keys()]) { for (const id of ids) for (const fn of [...this.all.get(id)?.fns ?? []]) fn(); }
  /** Tells those whose thing is another one than before. */
  check() {
    const changed: string[] = [];
    for (const [id, one] of this.all) { const is = this.read(id); if (is !== one.was) { one.was = is; changed.push(id); } }
    this.tell(changed);
  }
}

export class PubSub {
  private nodes: Topic;
  private edges: Topic;
  private handles = new Topic();
  private users = 0;
  private stop?: () => void;
  constructor(private holder: Holder) {
    this.nodes = new Topic((id) => holder.flow?.getInternalNode(id));
    this.edges = new Topic((id) => holder.flow?.getEdge(id));
  }

  subscribeToNode(id: string, fn: Listener) { return this.use(this.nodes.add(id, fn)); }
  subscribeToNodes(ids: Iterable<string>, fn: Listener) { return all([...new Set(ids)].map((id) => this.subscribeToNode(id, fn))); }
  subscribeToEdge(id: string, fn: Listener) { return this.use(this.edges.add(id, fn)); }
  subscribeToEdges(ids: Iterable<string>, fn: Listener) { return all([...new Set(ids)].map((id) => this.subscribeToEdge(id, fn))); }
  subscribeToConnectionForHandle(handle: HandleArgs, fn: Listener) { return this.use(this.handles.add(keyOf(handle), fn)); }

  publishNodes(ids: Iterable<string>) { this.nodes.tell(ids); }
  publishEdges(ids: Iterable<string>) { this.edges.tell(ids); }
  publishConnectionClickStart() { this.handles.tell(); }
  /** Tells every handle when a connection starts or ends, and otherwise the ones that it touches. */
  publishConnection(was: Connecting, is: Connecting) {
    if (keyOf(was?.fromHandle) !== keyOf(is?.fromHandle)) return this.handles.tell();
    const ids = new Set([was?.fromHandle, was?.toHandle, is?.fromHandle, is?.toHandle].map(keyOf));
    ids.delete('');
    this.handles.tell(ids);
  }
  reset() { for (const t of [this.nodes, this.edges, this.handles]) t.tell(); }

  /** Listens to the flow for as long as somebody listens here. */
  private use(off: () => void) {
    if (!this.users++) this.stop = this.follow();
    let done = false;
    return () => { if (done) return; done = true; off(); if (!--this.users) this.stop?.(); };
  }
  private follow() {
    let stops: (() => void)[] = [];
    const listen = (f: Flow) => {
      let connection = f.getConnection(), click = f.getInteraction().connectionClickStartHandle;
      return [
        f.subscribeNodes(() => this.nodes.check()), f.subscribeEdges(() => this.edges.check()),
        f.subscribeConnection(() => { const was = connection; connection = f.getConnection(); this.publishConnection(was, connection); }),
        f.subscribeInteraction(() => { const now = f.getInteraction().connectionClickStartHandle; if (now !== click) { click = now; this.publishConnectionClickStart(); } }),
      ];
    };
    const again = () => { for (const s of stops) s(); const f = this.holder.flow; stops = f ? listen(f) : []; };
    again();
    const off = this.holder.subscribe(() => { again(); this.nodes.check(); this.edges.check(); });
    return () => { off(); for (const s of stops) s(); };
  }
}
const all = (stops: (() => void)[]) => () => { for (const s of stops) s(); };
