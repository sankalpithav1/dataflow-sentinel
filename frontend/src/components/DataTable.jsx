import React, { useMemo, useState } from "react";
import { Input } from "./ui/input";
import { Button } from "./ui/button";
import { ChevronUp, ChevronDown, ChevronsUpDown, Search, ChevronLeft, ChevronRight } from "lucide-react";

export function DataTable({
  columns,
  data,
  searchKeys,
  searchPlaceholder = "Search...",
  pageSize = 10,
  initialSort,
  toolbar,
  onRowClick,
  rowTestId,
  emptyMessage = "No records found.",
  testid = "data-table",
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState(initialSort || null);
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    let rows = data || [];
    if (query && searchKeys) {
      const q = query.toLowerCase();
      rows = rows.filter((r) =>
        searchKeys.some((k) => String(r[k] ?? "").toLowerCase().includes(q))
      );
    }
    if (sort) {
      const { key, dir } = sort;
      rows = [...rows].sort((a, b) => {
        const av = a[key], bv = b[key];
        const an = Number(av), bn = Number(bv);
        let cmp;
        if (!Number.isNaN(an) && !Number.isNaN(bn) && av !== "" && bv !== "") cmp = an - bn;
        else cmp = String(av ?? "").localeCompare(String(bv ?? ""));
        return dir === "asc" ? cmp : -cmp;
      });
    }
    return rows;
  }, [data, query, sort, searchKeys]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(current * pageSize, current * pageSize + pageSize);

  const toggleSort = (key) => {
    setSort((s) => {
      if (!s || s.key !== key) return { key, dir: "asc" };
      if (s.dir === "asc") return { key, dir: "desc" };
      return null;
    });
  };

  return (
    <div data-testid={testid} className="w-full">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-3">
        {searchKeys && (
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              data-testid={`${testid}-search`}
              value={query}
              onChange={(e) => { setQuery(e.target.value); setPage(0); }}
              placeholder={searchPlaceholder}
              className="pl-9 bg-white border-slate-200"
            />
          </div>
        )}
        {toolbar}
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200">
              {columns.map((c) => (
                <th
                  key={c.key}
                  className="px-4 py-3 font-semibold text-slate-600 whitespace-nowrap select-none"
                  style={c.width ? { width: c.width } : undefined}
                >
                  {c.sortable ? (
                    <button
                      className="inline-flex items-center gap-1 hover:text-slate-900 transition-colors"
                      onClick={() => toggleSort(c.key)}
                      data-testid={`${testid}-sort-${c.key}`}
                    >
                      {c.label}
                      {sort?.key === c.key ? (
                        sort.dir === "asc" ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />
                      ) : <ChevronsUpDown className="h-3.5 w-3.5 text-slate-300" />}
                    </button>
                  ) : c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr><td colSpan={columns.length} className="px-4 py-10 text-center text-slate-400">{emptyMessage}</td></tr>
            ) : pageRows.map((row, i) => (
              <tr
                key={i}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                data-testid={rowTestId ? rowTestId(row) : undefined}
                className={`border-b border-slate-100 last:border-0 ${onRowClick ? "cursor-pointer hover:bg-blue-50/40" : "hover:bg-slate-50/80"} transition-colors`}
              >
                {columns.map((c) => (
                  <td key={c.key} className="px-4 py-3 text-slate-700 whitespace-nowrap">
                    {c.render ? c.render(row) : (row[c.key] ?? "—")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between mt-3 text-sm text-slate-500">
        <span data-testid={`${testid}-count`}>{filtered.length} record{filtered.length !== 1 ? "s" : ""}</span>
        {pageCount > 1 && (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)} data-testid={`${testid}-prev`}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span>Page {current + 1} of {pageCount}</span>
            <Button variant="outline" size="sm" disabled={current >= pageCount - 1} onClick={() => setPage(current + 1)} data-testid={`${testid}-next`}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
