/** Workflow steps form a directed acyclic graph: a step can start when everything it depends on is done. */

export interface DagNode {
  id: string;
  dependsOn: readonly string[];
  /** Optional map hint: preferred branch lane (ignored for the trunk). */
  lane?: number;
}

export class DagError extends Error {
  constructor(
    message: string,
    readonly cycle: string[] = [],
  ) {
    super(message);
    this.name = 'DagError';
  }
}

/** Structural problems: duplicate ids, unknown dependencies, self-dependencies. */
export function validateDag(nodes: readonly DagNode[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const n of nodes) {
    if (ids.has(n.id)) problems.push(`Duplicate step "${n.id}"`);
    ids.add(n.id);
  }
  for (const n of nodes) {
    for (const d of n.dependsOn) {
      if (d === n.id) problems.push(`Step "${n.id}" depends on itself`);
      else if (!ids.has(d)) problems.push(`Step "${n.id}" depends on unknown step "${d}"`);
    }
  }
  const cycle = findCycle(nodes);
  if (cycle && cycle.length > 2) problems.push(`Dependency cycle: ${cycle.join(' > ')}`);
  return problems;
}

/**
 * Returns one cycle as a path that starts and ends on the same step (e.g. a > b > c > a),
 * or null when the graph is acyclic. Unknown dependencies are ignored here.
 */
export function findCycle(nodes: readonly DagNode[]): string[] | null {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const state = new Map<string, 'visiting' | 'done'>();
  const stack: string[] = [];

  const visit = (id: string): string[] | null => {
    const s = state.get(id);
    if (s === 'done') return null;
    if (s === 'visiting') return [...stack.slice(stack.indexOf(id)), id];
    state.set(id, 'visiting');
    stack.push(id);
    for (const d of byId.get(id)?.dependsOn ?? []) {
      if (!byId.has(d)) continue;
      const found = visit(d);
      if (found) return found;
    }
    stack.pop();
    state.set(id, 'done');
    return null;
  };

  for (const n of nodes) {
    const found = visit(n.id);
    if (found) return found.reverse();
  }
  return null;
}

/**
 * Kahn's algorithm. Among steps that are ready at the same time, the one defined first goes first,
 * so the order is stable and matches how the workflow reads. Throws DagError on a cycle.
 */
export function topoSort(nodes: readonly DagNode[]): string[] {
  const problems = validateDag(nodes).filter((p) => !p.startsWith('Dependency cycle'));
  if (problems.length) throw new DagError(problems[0] ?? 'Invalid graph');
  const index = new Map(nodes.map((n, i) => [n.id, i]));
  const indegree = new Map(nodes.map((n) => [n.id, new Set(n.dependsOn).size]));
  const children = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  for (const n of nodes) for (const d of new Set(n.dependsOn)) children.get(d)?.push(n.id);

  const ready = nodes.filter((n) => indegree.get(n.id) === 0).map((n) => n.id);
  const order: string[] = [];
  while (ready.length) {
    ready.sort((a, b) => (index.get(a) ?? 0) - (index.get(b) ?? 0));
    const id = ready.shift() as string;
    order.push(id);
    for (const c of children.get(id) ?? []) {
      const left = (indegree.get(c) ?? 0) - 1;
      indegree.set(c, left);
      if (left === 0) ready.push(c);
    }
  }
  if (order.length !== nodes.length) {
    const cycle = findCycle(nodes) ?? [];
    throw new DagError(`Dependency cycle: ${cycle.join(' > ')}`, cycle);
  }
  return order;
}

/** Longest path from any root, in steps. Roots are depth 0. */
export function depths(nodes: readonly DagNode[]): Map<string, number> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out = new Map<string, number>();
  for (const id of topoSort(nodes)) {
    const deps = byId.get(id)?.dependsOn ?? [];
    out.set(id, deps.length ? Math.max(...deps.map((d) => (out.get(d) ?? 0) + 1)) : 0);
  }
  return out;
}

/**
 * The longest chain of dependencies (by step count). Ties go to the chain through the
 * earlier-defined step. This is the trunk of the line on the map.
 */
export function criticalPath(nodes: readonly DagNode[]): string[] {
  if (nodes.length === 0) return [];
  const d = depths(nodes);
  const index = new Map(nodes.map((n, i) => [n.id, i]));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  let end = nodes[0]?.id as string;
  for (const n of nodes) if ((d.get(n.id) ?? 0) > (d.get(end) ?? 0)) end = n.id;
  // Prefer the last-defined among the deepest, so the line ends at the closing step.
  for (const n of nodes) if ((d.get(n.id) ?? 0) === (d.get(end) ?? 0)) end = n.id;
  const path = [end];
  let cur = byId.get(end);
  while (cur && cur.dependsOn.length) {
    const want = (d.get(cur.id) ?? 0) - 1;
    const prev = [...cur.dependsOn]
      .filter((p) => d.get(p) === want)
      .sort((a, b) => (index.get(a) ?? 0) - (index.get(b) ?? 0))[0];
    if (!prev) break;
    path.unshift(prev);
    cur = byId.get(prev);
  }
  return path;
}

/** Steps that cannot start: at least one dependency is not finished. */
export function isUnlocked(node: DagNode, finished: ReadonlySet<string>): boolean {
  return node.dependsOn.every((d) => finished.has(d));
}

/** Every step downstream of `id` (what a blocker on `id` holds up). */
export function downstream(nodes: readonly DagNode[], id: string): string[] {
  const children = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  for (const n of nodes) for (const d of n.dependsOn) children.get(d)?.push(n.id);
  const seen = new Set<string>();
  const queue = [...(children.get(id) ?? [])];
  while (queue.length) {
    const c = queue.shift() as string;
    if (seen.has(c)) continue;
    seen.add(c);
    queue.push(...(children.get(c) ?? []));
  }
  const order = topoSort(nodes);
  return order.filter((x) => seen.has(x));
}

export interface MapNode {
  id: string;
  /** Column: dependency depth. */
  col: number;
  /** Row: 0 is the trunk, then +1, -1, +2, -2 for branches. */
  lane: number;
}

export interface MapEdge {
  from: string;
  to: string;
  trunk: boolean;
  /**
   * Where the 45 degree bend sits. Branching away from the trunk bends at the start, merging
   * back bends at the end, so the straight part runs along the outer lane.
   */
  bend: 'start' | 'end';
  /** Lane of the straight part of the track. */
  runLane: number;
}

/**
 * Metro-map layout. The critical path is the trunk on lane 0; every other step sits in its
 * dependency column on the nearest free branch lane, alternating below and above the trunk.
 * No two stations share a column and lane.
 */
export function layoutMetro(nodes: readonly DagNode[]): { nodes: MapNode[]; edges: MapEdge[]; cols: number } {
  const d = depths(nodes);
  const trunk = criticalPath(nodes);
  const trunkSet = new Set(trunk);
  const taken = new Set<string>();
  const out = new Map<string, MapNode>();
  for (const id of trunk) {
    const col = d.get(id) ?? 0;
    out.set(id, { id, col, lane: 0 });
    taken.add(`${col}:0`);
  }
  const lanes = [1, -1, 2, -2, 3, -3, 4, -4];
  for (const id of topoSort(nodes)) {
    if (out.has(id)) continue;
    const col = d.get(id) ?? 0;
    // Prefer the lane of the parent branch so a branch stays on one row.
    const node = nodes.find((n) => n.id === id);
    const parentLanes = (node?.dependsOn ?? [])
      .map((p) => out.get(p)?.lane)
      .filter((l): l is number => l !== undefined && l !== 0);
    const preferred = [...(node?.lane !== undefined ? [node.lane] : []), ...parentLanes, ...lanes];
    const lane = preferred.find((l) => !taken.has(`${col}:${l}`)) ?? lanes.length + col;
    taken.add(`${col}:${lane}`);
    out.set(id, { id, col, lane });
  }
  const edges: MapEdge[] = [];
  for (const n of nodes) {
    for (const dep of n.dependsOn) {
      const trunkEdge =
        trunkSet.has(dep) && trunkSet.has(n.id) && trunk.indexOf(n.id) === trunk.indexOf(dep) + 1;
      const la = out.get(dep)?.lane ?? 0;
      const lb = out.get(n.id)?.lane ?? 0;
      const bend = la === 0 || Math.abs(la) < Math.abs(lb) ? 'start' : 'end';
      edges.push({ from: dep, to: n.id, trunk: trunkEdge, bend, runLane: bend === 'start' ? lb : la });
    }
  }
  const cols = Math.max(0, ...[...d.values()]) + 1;
  return { nodes: nodes.map((n) => out.get(n.id) as MapNode), edges, cols };
}
