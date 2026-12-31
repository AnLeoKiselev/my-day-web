// Shortest walking path over the footpath graph (bus-walk.json). Runs on the phone.
(function (root) {
  'use strict';
  const R = Math.PI / 180, REACH = 150;
  const meters = (a, b) => 6371000 * Math.hypot((a[1] - b[1]) * R * Math.cos((a[0] + b[0]) * R / 2), (a[0] - b[0]) * R);
  // Nearest point of any path to p.
  function snap(graph, p) {
    const c = Math.cos(p[0] * R);
    let best = null;
    for (const edge of graph.edges) {
      const a = graph.nodes[edge[0]], b = graph.nodes[edge[1]];
      const dx = (b[1] - a[1]) * c, dy = b[0] - a[0];
      const f = Math.max(0, Math.min(1, ((p[1] - a[1]) * c * dx + (p[0] - a[0]) * dy) / (dx * dx + dy * dy || 1)));
      const point = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], d = meters(p, point);
      if (d <= REACH && (!best || d < best.d)) best = { edge, point, d };
    }
    return best;
  }
  // from, to: [lat, lon]. Returns { points, meters } or null when either end is away from the known paths.
  function walkRoute(graph, from, to) {
    if (!graph?.edges?.length) return null;
    const start = snap(graph, from), end = snap(graph, to);
    if (!start || !end) return null;
    if (!graph.next) {
      graph.next = graph.nodes.map(() => []);
      for (const [a, b] of graph.edges) {
        const d = meters(graph.nodes[a], graph.nodes[b]);
        graph.next[a].push([b, d]); graph.next[b].push([a, d]);
      }
    }
    const cost = new Map(), back = new Map(), heap = [];
    const push = (node, d, prev) => {
      if (cost.has(node) && cost.get(node) <= d) return;
      cost.set(node, d); back.set(node, prev);
      let i = heap.push([d, node]) - 1;
      for (let up; i && heap[up = (i - 1) >> 1][0] > d; i = up) { [heap[i], heap[up]] = [heap[up], heap[i]]; }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ;) {
          let j = 2 * i + 1;
          if (j >= heap.length) break;
          if (j + 1 < heap.length && heap[j + 1][0] < heap[j][0]) j++;
          if (heap[j][0] >= heap[i][0]) break;
          [heap[i], heap[j]] = [heap[j], heap[i]]; i = j;
        }
      }
      return top;
    };
    for (const n of start.edge) push(n, meters(start.point, graph.nodes[n]), null);
    const same = start.edge === end.edge ? meters(start.point, end.point) : Infinity;
    let best = same, via = null;
    while (heap.length) {
      const [d, node] = pop();
      if (d >= best) break;
      if (d > cost.get(node)) continue;
      if (end.edge.includes(node)) {
        const total = d + meters(graph.nodes[node], end.point);
        if (total < best) { best = total; via = node; }
      }
      for (const [next, length] of graph.next[node]) push(next, d + length, node);
    }
    if (!Number.isFinite(best)) return null;
    const middle = [];
    for (let n = via; n !== null && n !== undefined; n = back.get(n)) middle.unshift(graph.nodes[n]);
    return { points: [from, start.point, ...middle, end.point, to], meters: start.d + best + end.d };
  }
  root.walkRoute = walkRoute;
  if (typeof module === 'object') module.exports = { walkRoute };
})(typeof window === 'object' ? window : globalThis);
