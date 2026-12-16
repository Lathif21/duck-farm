import type { Direction } from '#lib/money.js';
import type { CashRow, CashSortKey } from './cash';
import type { SortDir } from './table-query';

/** All entries of one Kelompok Keperluan, per direction (R-T7). */
export type CashGroup = {
	key: string;
	direction: Direction;
	label: string;
	total: number;
	lastDate: string;
	rows: CashRow[];
};

/**
 * Groups already-sorted rows by direction + label, the same way the PDF report totals them.
 * Groups are ordered by what their own row shows: the latest date for Tanggal, the total for
 * Masuk/Keluar. Other columns keep the order of each group's first row.
 */
export function groupCashRows(rows: CashRow[], sort: CashSortKey, dir: SortDir): CashGroup[] {
	const groups = new Map<string, CashGroup>();
	for (const r of rows) {
		const key = `${r.direction}:${r.categoryLabel}`;
		let g = groups.get(key);
		if (!g) {
			g = {
				key,
				direction: r.direction,
				label: r.categoryLabel,
				total: 0,
				lastDate: r.date,
				rows: []
			};
			groups.set(key, g);
		}
		g.total += r.total;
		if (r.date > g.lastDate) g.lastDate = r.date;
		g.rows.push(r);
	}

	const list = [...groups.values()];
	const sign = dir === 'asc' ? 1 : -1;
	if (sort === 'date') return list.sort((a, b) => sign * a.lastDate.localeCompare(b.lastDate));
	if (sort !== 'in' && sort !== 'out') return list;
	const shown = sort === 'in' ? 'IN' : 'OUT';
	return list.sort((a, b) => {
		// Groups with nothing in the sorted column go last, as NULLS LAST does for rows.
		if (a.direction !== b.direction) return a.direction === shown ? -1 : 1;
		return sign * (a.total - b.total);
	});
}
