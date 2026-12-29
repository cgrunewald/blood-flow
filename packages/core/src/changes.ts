import type { EdgeChange, FlowEdge, FlowNode, NodeChange } from './types';

/** The changes from one interaction. Same interface as React Flow's `NodeChangeset` and `EdgeChangeset`. */
export class Changeset<T extends { id: string }, C extends { id: string; type: string }> {
  private list: C[];
  private byId?: Map<string, C[]>;

  constructor(changes: C[] = []) { this.list = [...changes]; }

  add(change: C | C[]) { this.list = this.list.concat(change); this.byId = undefined; }
  remove(change: C) { this.list = this.list.filter((c) => c !== change); this.byId = undefined; }
  removeForElement(id: string) { this.list = this.list.filter((c) => c.id !== id); this.byId = undefined; }
  clear() { this.list = []; this.byId = undefined; }
  isEmpty() { return this.list.length === 0; }
  getByType<K extends C['type']>(type: K) { return this.list.filter((c) => c.type === type) as Extract<C, { type: K }>[]; }
  getNewElements(): T[] { return this.getByType('add').map((c) => (c as unknown as { item: T }).item); }

  /** Every change of one element except `add`. */
  getForElement(id: string): C[] { return this.grouped().get(id) ?? []; }

  /** All changes: `add` first, then grouped by element. */
  toArray(): C[] { return [...this.getByType('add'), ...[...this.grouped().values()].flat()]; }
  [Symbol.iterator]() { return this.toArray().values(); }

  private grouped() {
    if (!this.byId) {
      this.byId = new Map();
      for (const c of this.list) {
        if (c.type === 'add') continue;
        const known = this.byId.get(c.id);
        if (known) known.push(c);
        else this.byId.set(c.id, [c]);
      }
    }
    return this.byId;
  }

  /** Returns a new list. Elements without changes keep their reference. */
  applyTo<E extends T>(elements: E[]): E[] {
    const out: E[] = [];
    const apply = (element: E) => {
      const changes = this.getForElement(element.id);
      if (!changes.length) return void out.push(element);
      let next: any = { ...element };
      for (const c of changes as any[]) {
        if (c.type === 'remove') return;
        if (c.type === 'replace') next = { ...c.item };
        else applyChange(next, c);
      }
      out.push(next);
    };
    for (const element of elements) apply(element);
    const added = new Map(this.getNewElements().map((e) => [e.id, e as E]));
    if (added.size) {
      for (const element of elements) added.delete(element.id);
      for (const element of added.values()) apply(element);
    }
    return out;
  }
}

function applyChange(e: any, c: any) {
  switch (c.type) {
    case 'select': e.selected = c.selected; break;
    case 'position':
      if (c.position !== undefined) e.position = c.position;
      if (c.dragging !== undefined) e.dragging = c.dragging;
      break;
    case 'dimensions':
      if (c.dimensions) {
        e.measured = { ...c.dimensions };
        if (c.setAttributes === true || c.setAttributes === 'width') e.width = c.dimensions.width;
        if (c.setAttributes === true || c.setAttributes === 'height') e.height = c.dimensions.height;
      }
      if (typeof c.resizing === 'boolean') e.resizing = c.resizing;
      break;
    case 'update': Object.assign(e, c.item); break;
    case 'data': e.data = c.replace ? c.data : { ...e.data, ...c.data }; break;
  }
}

export class NodeChangeset<N extends FlowNode = FlowNode> extends Changeset<N, NodeChange<N>> {
  getForNode(id: string) { return this.getForElement(id); }
  removeForNode(id: string) { this.removeForElement(id); }
  getNewNodes() { return this.getNewElements(); }
}
export class EdgeChangeset<E extends FlowEdge = FlowEdge> extends Changeset<E, EdgeChange<E>> {
  getForEdge(id: string) { return this.getForElement(id); }
  removeForEdge(id: string) { this.removeForElement(id); }
  getNewEdges() { return this.getNewElements(); }
}

/** Applies changes to a list of nodes, given as a set of changes or as a plain list. */
export const applyNodeChanges = <N extends FlowNode>(changes: Iterable<NodeChange>, nodes: N[]): N[] => new NodeChangeset([...changes]).applyTo(nodes) as N[];
export const applyEdgeChanges = <E extends FlowEdge>(changes: Iterable<EdgeChange>, edges: E[]): E[] => new EdgeChangeset([...changes]).applyTo(edges) as E[];
