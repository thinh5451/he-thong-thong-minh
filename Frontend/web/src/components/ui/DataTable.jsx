import React from 'react';

export function DataTable({ columns, rows, emptyText = 'Không có dữ liệu hiển thị' }) {
  if (!rows || rows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 py-10 text-center text-xs text-slate-500">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800/80">
      <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-left text-xs">
        <thead className="bg-slate-100 text-slate-600 dark:bg-slate-950/60 dark:text-slate-400">
          <tr>
            {columns.map((col) => (
              <th key={col.key} className="px-4 py-3 font-semibold uppercase tracking-wider">
                {col.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 bg-white dark:divide-slate-800/60 dark:bg-slate-900/40">
          {rows.map((row, idx) => (
            <tr
              key={row.id || idx}
              className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className="px-4 py-3 text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  {col.render ? col.render(row) : row[col.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
