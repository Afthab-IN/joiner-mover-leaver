import { describe, expect, it } from 'vitest';
import {
  criticalPath,
  DagError,
  depths,
  downstream,
  findCycle,
  isUnlocked,
  layoutMetro,
  topoSort,
  validateDag,
  type DagNode,
} from './dag';
import { WORKFLOWS } from './workflows';

const n = (id: string, ...dependsOn: string[]): DagNode => ({ id, dependsOn });

/** Every edge goes from an earlier position to a later one. */
const respectsDeps = (nodes: DagNode[], order: string[]) =>
  nodes.every((x) => x.dependsOn.every((d) => order.indexOf(d) < order.indexOf(x.id)));

describe('topoSort', () => {
  it('orders a diamond so dependencies come first', () => {
    const g = [n('d', 'b', 'c'), n('b', 'a'), n('c', 'a'), n('a')];
    const order = topoSort(g);
    expect(order[0]).toBe('a');
    expect(order[3]).toBe('d');
    expect(respectsDeps(g, order)).toBe(true);
  });

  it('breaks ties by definition order, so the result is stable', () => {
    const g = [n('a'), n('z', 'a'), n('m', 'a'), n('b', 'a')];
    expect(topoSort(g)).toEqual(['a', 'z', 'm', 'b']);
  });

  it('handles disconnected parts', () => {
    expect(topoSort([n('x'), n('y'), n('z', 'y')])).toEqual(['x', 'y', 'z']);
  });

  it('tolerates a dependency listed twice', () => {
    expect(topoSort([n('a'), n('b', 'a', 'a')])).toEqual(['a', 'b']);
  });

  it('throws a DagError with the cycle when there is one', () => {
    const g = [n('a'), n('b', 'a', 'd'), n('c', 'b'), n('d', 'c')];
    try {
      topoSort(g);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(DagError);
      const cycle = (err as DagError).cycle;
      expect(cycle[0]).toBe(cycle[cycle.length - 1]);
      expect(new Set(cycle)).toEqual(new Set(['b', 'c', 'd']));
    }
  });

  it('rejects unknown dependencies and self-dependencies', () => {
    expect(() => topoSort([n('a', 'ghost')])).toThrow('unknown step "ghost"');
    expect(() => topoSort([n('a', 'a')])).toThrow('depends on itself');
  });

  it('sorts every shipped workflow without error and respects its edges', () => {
    for (const wf of Object.values(WORKFLOWS)) {
      const order = topoSort(wf.steps);
      expect(order).toHaveLength(wf.steps.length);
      expect(respectsDeps(wf.steps, order), wf.type).toBe(true);
    }
  });
});

describe('findCycle and validateDag', () => {
  it('returns null for an acyclic graph', () => {
    expect(findCycle([n('a'), n('b', 'a'), n('c', 'a', 'b')])).toBeNull();
  });

  it('finds a two-node cycle', () => {
    const c = findCycle([n('a', 'b'), n('b', 'a')]);
    expect(c).not.toBeNull();
    expect(c?.length).toBe(3);
    expect(c?.[0]).toBe(c?.[2]);
  });

  it('validates the shipped workflows as clean DAGs', () => {
    for (const wf of Object.values(WORKFLOWS)) expect(validateDag(wf.steps), wf.type).toEqual([]);
  });

  it('lists every problem it can find', () => {
    const problems = validateDag([n('a', 'b'), n('b', 'a'), n('d'), n('d'), n('c', 'zz')]);
    expect(problems).toContain('Duplicate step "d"');
    expect(problems).toContain('Step "c" depends on unknown step "zz"');
    expect(problems.some((p) => p.startsWith('Dependency cycle'))).toBe(true);
  });
});

describe('depths and critical path', () => {
  const g = [n('a'), n('b', 'a'), n('c', 'a'), n('d', 'b'), n('e', 'c', 'd')];

  it('uses the longest path, not the shortest', () => {
    const d = depths(g);
    expect(d.get('e')).toBe(3);
    expect(d.get('c')).toBe(1);
  });

  it('follows the longest chain', () => {
    expect(criticalPath(g)).toEqual(['a', 'b', 'd', 'e']);
  });

  it('runs the leaver trunk from HR notice to the final checklist', () => {
    const path = criticalPath(WORKFLOWS.leaver.steps);
    expect(path[0]).toBe('hr-notice');
    expect(path[path.length - 1]).toBe('final-check');
  });

  it('wipes a leaver device only after the data handover', () => {
    const order = topoSort(WORKFLOWS.leaver.steps);
    expect(order.indexOf('data-handover')).toBeLessThan(order.indexOf('device-wipe'));
    expect(order.indexOf('access-cut')).toBeLessThan(order.indexOf('revoke-apps'));
  });

  it('is empty for an empty graph', () => {
    expect(criticalPath([])).toEqual([]);
  });
});

describe('isUnlocked and downstream', () => {
  it('unlocks a step only when all dependencies are finished', () => {
    const step = n('day-one', 'licences', 'device-prep');
    expect(isUnlocked(step, new Set(['licences']))).toBe(false);
    expect(isUnlocked(step, new Set(['licences', 'device-prep']))).toBe(true);
    expect(isUnlocked(n('root'), new Set())).toBe(true);
  });

  it('lists everything a blocker holds up, in run order', () => {
    expect(downstream(WORKFLOWS.joiner.steps, 'device-prep')).toEqual(['day-one', 'manager-confirm']);
    expect(downstream(WORKFLOWS.joiner.steps, 'manager-confirm')).toEqual([]);
  });
});

describe('layoutMetro', () => {
  for (const wf of Object.values(WORKFLOWS)) {
    it(`lays out the ${wf.type} line without two stations on one spot`, () => {
      const layout = layoutMetro(wf.steps);
      const spots = layout.nodes.map((x) => `${x.col}:${x.lane}`);
      expect(new Set(spots).size).toBe(spots.length);
      const d = depths(wf.steps);
      for (const node of layout.nodes) expect(node.col).toBe(d.get(node.id));
      const trunk = criticalPath(wf.steps);
      for (const id of trunk) expect(layout.nodes.find((x) => x.id === id)?.lane).toBe(0);
      expect(layout.edges.filter((e) => e.trunk)).toHaveLength(trunk.length - 1);
      expect(layout.edges).toHaveLength(wf.steps.reduce((s, x) => s + x.dependsOn.length, 0));
    });
  }

  it('alternates branches below and above the trunk', () => {
    const g = [n('a'), n('b', 'a'), n('c', 'a'), n('d', 'a'), n('e', 'b')];
    const lanes = Object.fromEntries(layoutMetro(g).nodes.map((x) => [x.id, x.lane]));
    expect(lanes).toEqual({ a: 0, b: 0, e: 0, c: 1, d: -1 });
  });
});

describe('layoutMetro routing on the shipped lines', () => {
  for (const wf of Object.values(WORKFLOWS)) {
    it(`never runs ${wf.type} track straight through a station it does not serve`, () => {
      const layout = layoutMetro(wf.steps);
      const at = new Map(layout.nodes.map((x) => [x.id, x]));
      for (const e of layout.edges) {
        const a = at.get(e.from)!;
        const b = at.get(e.to)!;
        const through = layout.nodes.filter(
          (x) => x.id !== a.id && x.id !== b.id && x.lane === e.runLane && x.col > a.col && x.col < b.col,
        );
        expect(
          through.map((x) => x.id),
          `${e.from} > ${e.to}`,
        ).toEqual([]);
      }
    });

    it(`honours the ${wf.type} lane hints`, () => {
      const layout = layoutMetro(wf.steps);
      for (const s of wf.steps.filter((x) => x.lane !== undefined)) {
        expect(layout.nodes.find((n) => n.id === s.id)?.lane, s.id).toBe(s.lane);
      }
    });
  }

  it('bends at the start when branching out and at the end when merging', () => {
    const g = [n('a'), n('b', 'a'), n('c', 'a'), n('d', 'b', 'c')];
    const edges = layoutMetro(g).edges;
    expect(edges.find((e) => e.from === 'a' && e.to === 'c')).toMatchObject({ bend: 'start', runLane: 1 });
    expect(edges.find((e) => e.from === 'c' && e.to === 'd')).toMatchObject({ bend: 'end', runLane: 1 });
  });
});
