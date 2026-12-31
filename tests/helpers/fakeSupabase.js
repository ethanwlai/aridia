// Minimal in-memory stand-in for the Supabase query builder used by src/lib/items.js.

export function createFakeSupabase() {
  const state = { rows: [], fail: null, calls: [] };

  function builder(table) {
    const q = { table, op: 'select', filters: [], payload: null, single: false, range: null };
    const api = {
      select() { return api; },
      insert(payload) { q.op = 'insert'; q.payload = payload; return api; },
      upsert(payload) { q.op = 'upsert'; q.payload = payload; return api; },
      update(payload) { q.op = 'update'; q.payload = payload; return api; },
      delete() { q.op = 'delete'; return api; },
      eq(col, val) { q.filters.push((r) => r[col] === val); return api; },
      in(col, vals) { q.filters.push((r) => vals.includes(r[col])); return api; },
      order() { return api; },
      range(from, to) { q.range = [from, to]; return api; },
      single() { q.single = true; return api; },
      maybeSingle() { q.single = true; q.maybe = true; return api; },
      then(resolve, reject) { return Promise.resolve(run(q)).then(resolve, reject); },
    };
    return api;
  }

  function run(q) {
    state.calls.push(q.op);
    if (state.fail) return { data: null, error: state.fail, status: state.fail.status ?? 0 };
    const match = (r) => q.filters.every((f) => f(r));
    const list = Array.isArray(q.payload) ? q.payload : [q.payload];
    let data = [];
    if (q.op === 'select') {
      data = state.rows.filter(match);
      if (q.range) data = data.slice(q.range[0], q.range[1] + 1);
    } else if (q.op === 'insert') {
      for (const row of list) {
        if (state.rows.some((r) => r.id === row.id)) {
          return { data: null, error: { code: '23505', message: 'duplicate key' }, status: 409 };
        }
        state.rows.push({ ...row });
      }
      data = list;
    } else if (q.op === 'upsert') {
      for (const row of list) {
        const i = state.rows.findIndex((r) => r.id === row.id);
        if (i >= 0) state.rows[i] = { ...state.rows[i], ...row };
        else state.rows.push({ ...row });
      }
      data = list;
    } else if (q.op === 'update') {
      data = state.rows.filter(match).map((r) => Object.assign(r, q.payload));
    } else if (q.op === 'delete') {
      data = state.rows.filter(match);
      state.rows = state.rows.filter((r) => !match(r));
    }
    if (q.single) {
      if (!data[0] && !q.maybe) return { data: null, error: { code: 'PGRST116', message: 'no rows' }, status: 406 };
      return { data: data[0] ? { ...data[0] } : null, error: null, status: 200 };
    }
    return { data: data.map((r) => ({ ...r })), error: null, status: 200 };
  }

  state.userId = 'user-1';
  const auth = {
    getSession: async () => ({ data: { session: state.userId ? { user: { id: state.userId } } : null }, error: null }),
  };
  return { state, from: builder, auth };
}
