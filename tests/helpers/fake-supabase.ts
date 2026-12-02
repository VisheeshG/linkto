import type { SupabaseClient } from "@supabase/supabase-js";

export type Row = Record<string, unknown>;
export type DbError = { code?: string; message: string };
export type RpcAnswer = { data?: unknown; error?: DbError | null };

/** What one request asked for. */
export type FakeCall = {
  table?: string;
  rpc?: string;
  args?: Record<string, unknown>;
  select?: string;
  head: boolean;
  filters: [op: string, column: string, value: unknown][];
  order: [column: string, ascending: boolean][];
  limit?: number;
  range?: [number, number];
  /** Rows sent back (after the max-rows cap). */
  returned: number;
};

type Options = {
  tables?: Record<string, Row[]>;
  /** One handler per function; a function without a handler "does not exist". */
  rpc?: Record<string, (args: Record<string, unknown>) => RpcAnswer>;
  /** PostgREST's max rows per response. */
  maxRows?: number;
  /** Answer every table request with this error. */
  tableError?: DbError;
};

const instants = new Map<string, number>();

function instant(value: unknown): number {
  const text = String(value);
  let ms = instants.get(text);
  if (ms === undefined) {
    ms = Date.parse(text);
    instants.set(text, ms);
  }
  return ms;
}

function compare(column: string, a: unknown, b: unknown): number {
  if (column.endsWith("_at")) return instant(a) - instant(b);
  return a === b ? 0 : String(a) < String(b) ? -1 : 1;
}

function matches(row: Row, [op, column, value]: FakeCall["filters"][number]): boolean {
  const cell = row[column];
  switch (op) {
    case "eq":
      return cell !== null && cell !== undefined && compare(column, cell, value) === 0;
    case "in":
      return (value as unknown[]).includes(cell);
    case "is":
      return value === null && (cell === null || cell === undefined);
    case "gte":
      return cell != null && compare(column, cell, value) >= 0;
    case "lte":
      return cell != null && compare(column, cell, value) <= 0;
    case "gt":
      return cell != null && compare(column, cell, value) > 0;
    case "lt":
      return cell != null && compare(column, cell, value) < 0;
    default:
      throw new Error(`fake supabase: unsupported filter ${op}`);
  }
}

/**
 * A stand-in for the supabase-js client that answers from rows held in memory
 * the way PostgREST would: filters, order, limit / range, exact counts, only
 * the selected columns, a max-rows cap, and PGRST202 for unknown functions.
 */
export function fakeSupabase(options: Options = {}) {
  const calls: FakeCall[] = [];
  const maxRows = options.maxRows ?? 1000;

  function builder(call: FakeCall, answer: () => Record<string, unknown>) {
    let signal: AbortSignal | undefined;
    let single = false;
    const self: Record<string, unknown> = {
      /** At most one row: data is that row or null. */
      maybeSingle() {
        single = true;
        return self;
      },
      abortSignal(value: AbortSignal) {
        signal = value;
        return self;
      },
      order(column: string, opts?: { ascending?: boolean }) {
        call.order.push([column, opts?.ascending ?? true]);
        return self;
      },
      limit(count: number) {
        call.limit = count;
        return self;
      },
      range(from: number, to: number) {
        call.range = [from, to];
        return self;
      },
      then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
        return Promise.resolve()
          .then(() => {
            calls.push(call);
            if (signal?.aborted) {
              return {
                data: null,
                count: null,
                error: { message: "AbortError: This operation was aborted", code: "" },
              };
            }
            const result = answer();
            if (single && Array.isArray(result.data)) {
              return { ...result, data: (result.data as unknown[])[0] ?? null };
            }
            return result;
          })
          .then(resolve, reject);
      },
    };
    for (const op of ["eq", "in", "is", "gte", "lte", "gt", "lt"]) {
      self[op] = (column: string, value: unknown) => {
        call.filters.push([op, column, value]);
        return self;
      };
    }
    return self;
  }

  const client = {
    from(table: string) {
      return {
        select(columns: string, selectOptions?: { count?: string; head?: boolean }) {
          const call: FakeCall = {
            table,
            select: columns,
            head: selectOptions?.head === true,
            filters: [],
            order: [],
            returned: 0,
          };
          return builder(call, () => {
            if (options.tableError) return { data: null, count: null, error: options.tableError };
            const wanted = columns.split(",").map((name) => name.trim());
            let rows = (options.tables?.[table] ?? []).filter((row) =>
              call.filters.every((filter) => matches(row, filter))
            );
            const count = rows.length;
            if (call.head) return { data: null, count, error: null };
            if (call.order.length > 0) {
              rows = [...rows].sort((a, b) => {
                for (const [column, ascending] of call.order) {
                  const order = compare(column, a[column], b[column]);
                  if (order !== 0) return ascending ? order : -order;
                }
                return 0;
              });
            }
            if (call.range) rows = rows.slice(call.range[0], call.range[1] + 1);
            if (call.limit !== undefined) rows = rows.slice(0, call.limit);
            rows = rows.slice(0, maxRows);
            call.returned = rows.length;
            const data = rows.map((row) =>
              columns === "*" ? { ...row } : Object.fromEntries(wanted.map((name) => [name, row[name]]))
            );
            return { data, count: selectOptions?.count ? count : null, error: null };
          });
        },
      };
    },
    rpc(name: string, args: Record<string, unknown>) {
      const call: FakeCall = { rpc: name, args, head: false, filters: [], order: [], returned: 0 };
      return builder(call, () => {
        const handler = options.rpc?.[name];
        if (!handler) {
          return {
            data: null,
            error: {
              code: "PGRST202",
              message: `Could not find the function public.${name} in the schema cache`,
            },
          };
        }
        const { data = null, error = null } = handler(args);
        return { data, error };
      });
    },
  };

  return {
    client: client as unknown as SupabaseClient,
    calls,
    rpcCalls: (name: string) => calls.filter((call) => call.rpc === name),
    tableCalls: (table: string) => calls.filter((call) => call.table === table),
  };
}
