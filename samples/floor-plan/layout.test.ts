import { allTablesTaken, areaOfTable, autoArrange, checkAssignClash, clashMessage, combinationBox, contentBounds, snap, tablesConnected, zoomBox } from './layout';
import type { RestaurantTable } from './types';

function table(id: number, extra: Partial<RestaurantTable> = {}): RestaurantTable {
    return { id: `t${id}`, name: `T${id}`, pax_max: 4, disabled_at: null, replaced_by: null, ...extra };
}

const AREAS = [{ id: 'a1', name: 'Inside', sort_order: 0 }, { id: 'a2', name: 'Courtyard', sort_order: 1 }];

describe('autoArrange', () => {
    test('a placed table keeps its place', () => {
        const [placed] = autoArrange([table(1, { area_id: 'a2', pos_x: 100, pos_y: 60, width: 80, height: 60, rotation: 90, shape: 'round' })], AREAS);
        expect(placed).toMatchObject({ area_id: 'a2', pos_x: 100, pos_y: 60, rotation: 90, shape: 'round', autoPlaced: false });
    });

    test('unplaced tables go in a grid below the placed ones of their area, so none overlap', () => {
        const tables = autoArrange([
            table(1, { area_id: 'a1', pos_x: 40, pos_y: 40, width: 80, height: 80 }),
            table(2),
            table(3),
        ], AREAS);
        const [second, third] = tables.filter((placed) => placed.autoPlaced);
        expect(second.area_id).toBe('a1');
        expect(second.pos_y).toBeGreaterThanOrEqual(120);
        expect(third.pos_x).toBeGreaterThan(second.pos_x);
    });

    test('with no areas, every table still gets a place', () => {
        const tables = autoArrange([table(1), table(2)], []);
        expect(tables.every((placed) => placed.area_id === null && placed.autoPlaced)).toBe(true);
    });

    test('a table in a deleted area shows in the first area', () => {
        expect(areaOfTable({ area_id: 'gone' }, AREAS)).toBe('a1');
        expect(areaOfTable({ area_id: null }, AREAS)).toBe('a1');
        expect(areaOfTable({ area_id: 'a2' }, AREAS)).toBe('a2');
    });
});

test('snap', () => {
    expect(snap(29)).toBe(20);
    expect(snap(31)).toBe(40);
});

test('contentBounds adds a margin around everything', () => {
    expect(contentBounds([{ x: 100, y: 100, width: 80, height: 80 }], [{ pos_x: 0, pos_y: 0, width: 500, height: 10 }]))
        .toEqual({ x: -40, y: -40, width: 580, height: 260 });
});

test('zoomBox zooms around a point and stays within limits', () => {
    const fit = { x: 0, y: 0, width: 1000, height: 500 };
    expect(zoomBox(fit, 2, { x: 500, y: 250 }, fit)).toEqual({ x: 250, y: 125, width: 500, height: 250 });
    expect(zoomBox(fit, 100, { x: 0, y: 0 }, fit).width).toBe(250);
});

describe('assign clashes', () => {
    test('a taken table or too few seats warn', () => {
        expect(checkAssignClash({ total_pax: 3 }, { id: 't7', pax_max: 2 }, new Set(['t7']))).toEqual({ taken: true, tooBig: true });
        expect(checkAssignClash({ total_pax: 2 }, { id: 't7', pax_max: null }, new Set())).toEqual({ taken: false, tooBig: false });
    });

    test('the message names the table and the party', () => {
        expect(clashMessage({ taken: false, tooBig: true }, 'Murphy', { total_pax: 3 }, { name: 'T7', pax_max: 2 }))
            .toBe('T7 seats 2. Murphy is 3 guests. Assign them anyway?');
        expect(clashMessage({ taken: false, tooBig: false }, 'Murphy', { total_pax: 3 }, { name: 'T7', pax_max: 4 })).toBe('');
    });
});

describe('several tables', () => {
    test('a set of tables is taken when any of them is, and too small by its seats', () => {
        const combination = { id: 't1+t2', pax_max: 8, table_ids: ['t1', 't2'] };
        expect(checkAssignClash({ total_pax: 6 }, combination, new Set(['t2']))).toEqual({ taken: true, tooBig: false });
        expect(checkAssignClash({ total_pax: 10 }, combination, new Set(['t9']))).toEqual({ taken: false, tooBig: true });
    });

    test('a set of tables shows taken only when every one of them is', () => {
        expect(allTablesTaken(['t1', 't2'], new Set(['t2']))).toBe(false);
        expect(allTablesTaken(['t1', 't2'], new Set(['t1', 't2', 't9']))).toBe(true);
        expect(allTablesTaken([], new Set(['t1']))).toBe(false);
    });

    test('tables side by side read as one group; one apart does not', () => {
        const box = (x: number, y = 0) => ({ x, y, width: 80, height: 80 });
        expect(tablesConnected([box(0), box(100)])).toBe(true);
        // A chain joins up through the middle table.
        expect(tablesConnected([box(0), box(200), box(100)])).toBe(true);
        expect(tablesConnected([box(0), box(400)])).toBe(false);
        expect(tablesConnected([box(0), box(0, 300)])).toBe(false);
        expect(tablesConnected([box(0)])).toBe(true);
    });

    test('the outline wraps its tables', () => {
        expect(combinationBox([{ pos_x: 40, pos_y: 40, width: 80, height: 80 }, { pos_x: 140, pos_y: 40, width: 80, height: 80 }]))
            .toEqual({ x: 28, y: 28, width: 204, height: 104 });
        expect(combinationBox([])).toBeNull();
    });
});
