"""Custom DSA implementations for TripPlanner: Binary Min-Heap, A*, LRU Cache, and a sliding-window rate limiter."""

import math
import threading
import time
from collections import deque
from typing import Any, Callable


class MinHeap:
    """Array-backed binary min-heap storing (priority, seq, item) tuples."""

    def __init__(self) -> None:
        self._data: list[tuple[float, int, Any]] = []
        self._seq = 0

    def __len__(self) -> int:
        """Return number of items in O(1) time."""
        return len(self._data)

    def push(self, priority: float, item: Any) -> None:
        """Insert item with priority. Time complexity: O(log N)."""
        self._seq += 1
        self._data.append((priority, self._seq, item))
        self._sift_up(len(self._data) - 1)

    def pop(self) -> tuple[float, Any]:
        """Remove and return (priority, item) with smallest priority. Time complexity: O(log N)."""
        if not self._data:
            raise IndexError("pop from empty MinHeap")
        top_priority, _, top_item = self._data[0]
        last = self._data.pop()
        if self._data:
            self._data[0] = last
            self._sift_down(0)
        return top_priority, top_item

    def _sift_up(self, idx: int) -> None:
        while idx > 0:
            parent = (idx - 1) // 2
            if self._data[idx] < self._data[parent]:
                self._data[idx], self._data[parent] = self._data[parent], self._data[idx]
                idx = parent
            else:
                break

    def _sift_down(self, idx: int) -> None:
        n = len(self._data)
        while True:
            left = 2 * idx + 1
            right = left + 1
            smallest = idx
            if left < n and self._data[left] < self._data[smallest]:
                smallest = left
            if right < n and self._data[right] < self._data[smallest]:
                smallest = right
            if smallest == idx:
                break
            self._data[idx], self._data[smallest] = self._data[smallest], self._data[idx]
            idx = smallest


class _LRUNode:
    """Doubly-linked list node for O(1) LRU Cache promotion and eviction."""

    __slots__ = ("key", "value", "expires_at", "prev", "next")

    def __init__(self, key: Any, value: Any, expires_at: float | None) -> None:
        self.key = key
        self.value = value
        self.expires_at = expires_at
        self.prev: _LRUNode | None = None
        self.next: _LRUNode | None = None


class LRUCache:
    """Doubly-linked list + hash map LRU cache with optional per-entry TTL.

    Time complexity: O(1) for get() and put().
    Space complexity: O(capacity).
    """

    def __init__(self, capacity: int = 64) -> None:
        if capacity <= 0:
            raise ValueError("capacity must be positive")
        self.capacity = capacity
        self._map: dict[Any, _LRUNode] = {}
        self._head = _LRUNode(None, None, None)  # most recently used sentinel
        self._tail = _LRUNode(None, None, None)  # least recently used sentinel
        self._head.next = self._tail
        self._tail.prev = self._head

    def __len__(self) -> int:
        return len(self._map)

    def _unlink(self, node: _LRUNode) -> None:
        prev_node = node.prev
        next_node = node.next
        if prev_node is not None:
            prev_node.next = next_node
        if next_node is not None:
            next_node.prev = prev_node

    def _push_front(self, node: _LRUNode) -> None:
        first = self._head.next
        node.prev = self._head
        node.next = first
        self._head.next = node
        if first is not None:
            first.prev = node

    def get(self, key: Any) -> Any | None:
        """Fetch cached value in O(1) time; returns None on miss or expiry."""
        node = self._map.get(key)
        if node is None:
            return None
        if node.expires_at is not None and time.time() >= node.expires_at:
            self._unlink(node)
            del self._map[key]
            return None
        self._unlink(node)
        self._push_front(node)
        return node.value

    def put(self, key: Any, value: Any, ttl_seconds: float | None = None) -> None:
        """Insert or update cached value in O(1) time, evicting LRU if full."""
        expires_at = time.time() + ttl_seconds if ttl_seconds is not None else None
        existing = self._map.get(key)
        if existing is not None:
            existing.value = value
            existing.expires_at = expires_at
            self._unlink(existing)
            self._push_front(existing)
            return

        if len(self._map) >= self.capacity:
            lru = self._tail.prev
            if lru is not None and lru is not self._head:
                self._unlink(lru)
                self._map.pop(lru.key, None)

        node = _LRUNode(key, value, expires_at)
        self._map[key] = node
        self._push_front(node)

    def values(self) -> list[Any]:
        """Return live (non-expired) values, most recently used first.

        Does not change recency order. Time complexity: O(capacity).
        """
        now = time.time()
        out = []
        node = self._head.next
        while node is not None and node is not self._tail:
            if node.expires_at is None or now < node.expires_at:
                out.append(node.value)
            node = node.next
        return out


class SlidingWindowLimiter:
    """Allow at most `limit` events per `window` seconds for each key (e.g. an IP).

    Each key maps to a deque (queue) of event timestamps, oldest on the left.
    hit(): pop timestamps older than the window, then check the queue length.
    Time complexity: O(1) amortized per hit (each timestamp is pushed once and
    popped once). Space complexity: O(keys * limit).
    Thread-safe, because FastAPI runs normal `def` endpoints in a thread pool.
    """

    def __init__(self, limit: int, window_seconds: float, max_keys: int = 10_000) -> None:
        if limit <= 0 or window_seconds <= 0:
            raise ValueError("limit and window_seconds must be positive")
        self.limit = limit
        self.window = window_seconds
        self.max_keys = max_keys
        self._events: dict[Any, deque[float]] = {}
        self._lock = threading.Lock()

    def hit(self, key: Any) -> float:
        """Record one event. Returns 0 if allowed, else seconds to wait.

        A refused event is not recorded, so waiting always works.
        """
        now = time.time()
        with self._lock:
            q = self._events.get(key)
            if q is None:
                if len(self._events) >= self.max_keys:
                    self._prune(now)
                q = self._events[key] = deque()
            while q and q[0] <= now - self.window:
                q.popleft()
            if len(q) >= self.limit:
                return q[0] + self.window - now
            q.append(now)
            return 0.0

    def _prune(self, now: float) -> None:
        """Drop keys with no recent events. O(keys); runs only when the map is full."""
        for k in [k for k, q in self._events.items() if not q or q[-1] <= now - self.window]:
            del self._events[k]


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in meters between two WGS84 points. Time: O(1)."""
    r = 6_371_000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return r * 2 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def nearest_node(graph: Any, lat: float, lon: float) -> Any:
    """Find the closest graph vertex by Haversine distance. Time complexity: O(V)."""
    if len(graph.nodes) == 0:
        raise ValueError("Road graph has no nodes")
    return min(
        graph.nodes,
        key=lambda node_id: haversine_m(lat, lon, graph.nodes[node_id]["y"], graph.nodes[node_id]["x"]),
    )


def astar_route(
    graph: Any,
    start: Any,
    goal: Any,
    edge_weight: Callable[[Any, Any, dict[str, Any]], float],
    heuristic_scale: float = 1.0,
) -> tuple[list[Any], float, int]:
    """Find minimum-cost path using A* backed by our own MinHeap.

    Heuristic: straight-line Haversine distance to goal, multiplied by
    heuristic_scale. It stays admissible (never overestimates, so the path is
    still optimal) as long as every edge_weight >= length * heuristic_scale.
    A tighter (larger) scale makes A* explore far fewer nodes.
    Time complexity: O((V + E) log V) where V = nodes, E = directed edges.
    Space complexity: O(V).
    The heuristic of each node is computed once and kept in a dict (a node can be
    pushed several times), which saves many Haversine calls on big city graphs.
    Returns: (node_path, total_cost, nodes_explored).
    """
    if start == goal:
        return [start], 0.0, 1

    goal_data = graph.nodes[goal]
    goal_lat = goal_data["y"]
    goal_lon = goal_data["x"]

    h_cache: dict[Any, float] = {}

    def heuristic(node_id: Any) -> float:
        h = h_cache.get(node_id)
        if h is None:
            nd = graph.nodes[node_id]
            h = haversine_m(nd["y"], nd["x"], goal_lat, goal_lon) * heuristic_scale
            h_cache[node_id] = h
        return h

    open_heap = MinHeap()
    open_heap.push(heuristic(start), start)
    g_score: dict[Any, float] = {start: 0.0}
    came_from: dict[Any, Any] = {}
    closed: set[Any] = set()
    explored = 0

    while len(open_heap) > 0:
        _, current = open_heap.pop()
        if current in closed:
            continue
        closed.add(current)
        explored += 1

        if current == goal:
            path = [current]
            while current in came_from:
                current = came_from[current]
                path.append(current)
            path.reverse()
            return path, g_score[goal], explored

        current_g = g_score[current]
        # NetworkX MultiDiGraph stores graph[u][v][key] -> attr dict
        for neighbor, edge_dict in graph[current].items():
            if neighbor in closed:
                continue
            best_w = min(edge_weight(current, neighbor, attrs) for attrs in edge_dict.values())
            tentative_g = current_g + best_w
            if tentative_g < g_score.get(neighbor, float("inf")):
                came_from[neighbor] = current
                g_score[neighbor] = tentative_g
                open_heap.push(tentative_g + heuristic(neighbor), neighbor)

    raise ValueError("No path found between start and destination on road graph")


class SpatialGrid:
    """Uniform grid (spatial hash) for fast "what is near this point?" queries.

    The map is cut into square cells of `cell_deg` degrees. Each cell key
    (row, col) maps to a list of the items inside it (a hash map of buckets).
    A radius query only looks at the cells the search circle can touch,
    instead of checking every item.

    Time complexity:
      insert: O(1)
      query_radius: O(c + k) where c = cells touched (9 when radius <= cell size)
                    and k = items in those cells. A plain list would be O(N).
    Space complexity: O(N) for N items.
    """

    def __init__(self, cell_deg: float = 0.0025) -> None:  # ~280 m north-south
        if cell_deg <= 0:
            raise ValueError("cell_deg must be positive")
        self.cell_deg = cell_deg
        self._cells: dict[tuple[int, int], list[tuple[float, float, Any]]] = {}
        self._count = 0

    def __len__(self) -> int:
        return self._count

    def _cell(self, lat: float, lon: float) -> tuple[int, int]:
        return math.floor(lat / self.cell_deg), math.floor(lon / self.cell_deg)

    def insert(self, lat: float, lon: float, item: Any) -> None:
        """Add an item at (lat, lon). Time: O(1)."""
        self._cells.setdefault(self._cell(lat, lon), []).append((lat, lon, item))
        self._count += 1

    def query_radius(self, lat: float, lon: float, radius_m: float) -> list[tuple[float, Any]]:
        """Return [(distance_m, item), ...] for items within radius_m, nearest first.

        Time: O(c + k + m log m) where m = matches (usually very small).
        """
        if self._count == 0:
            return []
        dlat = radius_m / 111_320.0  # metres per degree of latitude
        # One degree of longitude gets shorter towards the poles.
        dlon = radius_m / (111_320.0 * max(0.01, math.cos(math.radians(lat))))
        r0, c0 = self._cell(lat - dlat, lon - dlon)
        r1, c1 = self._cell(lat + dlat, lon + dlon)
        out = []
        for r in range(r0, r1 + 1):
            for c in range(c0, c1 + 1):
                for ilat, ilon, item in self._cells.get((r, c), ()):
                    d = haversine_m(lat, lon, ilat, ilon)
                    if d <= radius_m:
                        out.append((d, item))
        out.sort(key=lambda pair: pair[0])
        return out


def node_grid(graph: Any) -> SpatialGrid:
    """SpatialGrid of all road nodes, built once per graph and kept in graph.graph.

    Build: O(V), once. After that, nearest_node_fast is about O(c + k) per lookup
    instead of O(V)."""
    grid = graph.graph.get("_node_grid")
    if grid is None:
        grid = SpatialGrid()
        for node_id, data in graph.nodes(data=True):
            grid.insert(data["y"], data["x"], node_id)
        graph.graph["_node_grid"] = grid
    return grid


def nearest_node_fast(graph: Any, lat: float, lon: float) -> Any:
    """Closest road node using node_grid: search 250 m, then 1 km, then 4 km around the point.

    query_radius returns ALL nodes within the radius sorted by distance, so the first hit
    is the true nearest node. Falls back to the O(V) scan only if nothing is within 4 km.
    Time: O(c + k + m log m) for c cells, k nodes in them, m matches."""
    grid = node_grid(graph)
    for radius in (250.0, 1000.0, 4000.0):
        hits = grid.query_radius(lat, lon, radius)
        if hits:
            return hits[0][1]
    return nearest_node(graph, lat, lon)
