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
 * Groups keep the order of their first row, except Masuk/Keluar: those columns show the group
 * total, so the groups are ordered by it.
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
	if (sort !== 'in' && sort !== 'out') return list;
	const shown = sort === 'in' ? 'IN' : 'OUT';
	const sign = dir === 'asc' ? 1 : -1;
	return list.sort((a, b) => {
		// Groups with nothing in the sorted column go last, as NULLS LAST does for rows.
		if (a.direction !== b.direction) return a.direction === shown ? -1 : 1;
		return sign * (a.total - b.total);
	});
}
