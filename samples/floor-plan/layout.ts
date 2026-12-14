/**
 * Geometry for the floor plan: placing tables a manager hasn't placed yet,
 * snapping, the box that fits everything, and the clash checks when assigning a table.
 * Positions are layout units (about a centimetre each); the plan scales them to fit.
 */
import type { FloorArea, FloorItem, RestaurantTable, TableShape } from './types';

export const GRID = 20;
/** The canvas a new area starts with, in layout units. */
export const DEFAULT_CANVAS = { width: 1000, height: 700 };

export interface Box {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** A table with a place on the plan. */
export interface PlacedTable extends RestaurantTable {
    area_id: string | null;
    pos_x: number;
    pos_y: number;
    width: number;
    height: number;
    rotation: number;
    shape: TableShape;
    /** True while the table sits in its automatic grid place, until a manager moves it. */
    autoPlaced: boolean;
}

export function snap(value: number, grid = GRID): number {
    return Math.round(value / grid) * grid;
}

/** The size a new table starts at: wider for more seats. */
export function defaultTableSize(shape: TableShape, seats: number | null): { width: number, height: number } {
    const n = seats ?? 4;
    if (shape === 'round') {
        const size = n <= 2 ? 60 : n <= 4 ? 80 : 100;
        return { width: n > 6 ? 140 : size, height: size };
    }
    if (n <= 2) return { width: 60, height: 60 };
    if (n <= 4) return { width: 80, height: 80 };
    return { width: Math.min(80 + (n - 4) * 20, 200), height: 80 };
}

/** The area tables without a valid area show in: the first by tab order, or null with no areas. */
export function firstAreaId(areas: readonly FloorArea[]): string | null {
    return areas.length ? String(areas[0].id) : null;
}

/** The area a table shows in: its own when that area exists, otherwise the first. */
export function areaOfTable(table: Pick<RestaurantTable, 'area_id'>, areas: readonly FloorArea[]): string | null {
    const id = table.area_id ?? null;
    return id != null && areas.some((area) => area.id === id) ? id : firstAreaId(areas);
}

/**
 * Every table with a place. Placed tables keep theirs; the rest go in a grid below the placed
 * tables of their area, so the plan is never empty for a new restaurant.
 */
export function autoArrange(tables: readonly RestaurantTable[], areas: readonly FloorArea[]): PlacedTable[] {
    const bottoms = new Map<string | null, number>();
    const placed: PlacedTable[] = [];
    const waiting: RestaurantTable[] = [];
    for (const table of tables) {
        const area = areaOfTable(table, areas);
        if (table.pos_x == null || table.pos_y == null) {
            waiting.push(table);
            continue;
        }
        const shape = table.shape === 'round' ? 'round' : 'rect';
        const size = defaultTableSize(shape, table.pax_max);
        const next: PlacedTable = {
            ...table,
            area_id: area,
            pos_x: Number(table.pos_x),
            pos_y: Number(table.pos_y),
            width: Number(table.width ?? size.width),
            height: Number(table.height ?? size.height),
            rotation: Number(table.rotation ?? 0),
            shape,
            autoPlaced: false,
        };
        placed.push(next);
        bottoms.set(area, Math.max(bottoms.get(area) ?? 0, next.pos_y + next.height));
    }

    const cell = { width: 120, height: 120 };
    const perRow = Math.max(1, Math.floor((DEFAULT_CANVAS.width - GRID * 2) / cell.width));
    const counts = new Map<string | null, number>();
    for (const table of waiting) {
        const area = areaOfTable(table, areas);
        const index = counts.get(area) ?? 0;
        counts.set(area, index + 1);
        const top = bottoms.has(area) ? snap((bottoms.get(area) ?? 0) + GRID * 2) : GRID * 2;
        const shape = table.shape === 'round' ? 'round' : 'rect';
        const size = defaultTableSize(shape, table.pax_max);
        placed.push({
            ...table,
            area_id: area,
            pos_x: GRID * 2 + (index % perRow) * cell.width,
            pos_y: top + Math.floor(index / perRow) * cell.height,
            width: size.width,
            height: size.height,
            rotation: 0,
            shape,
            autoPlaced: true,
        });
    }
    return placed;
}

/** The box around everything in an area, with a margin, and never smaller than a little room. */
export function contentBounds(tables: readonly Box[], items: readonly Pick<FloorItem, 'pos_x' | 'pos_y' | 'width' | 'height'>[]): Box {
    const boxes: Box[] = [
        ...tables,
        ...items.map((item) => ({ x: Number(item.pos_x), y: Number(item.pos_y), width: Number(item.width), height: Number(item.height) })),
    ];
    if (!boxes.length) return { x: 0, y: 0, width: DEFAULT_CANVAS.width, height: DEFAULT_CANVAS.height };
    const margin = GRID * 2;
    const left = Math.min(...boxes.map((box) => box.x)) - margin;
    const top = Math.min(...boxes.map((box) => box.y)) - margin;
    const right = Math.max(...boxes.map((box) => box.x + box.width)) + margin;
    const bottom = Math.max(...boxes.map((box) => box.y + box.height)) + margin;
    return { x: left, y: top, width: Math.max(right - left, 300), height: Math.max(bottom - top, 200) };
}

export function tableBox(table: Pick<PlacedTable, 'pos_x' | 'pos_y' | 'width' | 'height'>): Box {
    return { x: table.pos_x, y: table.pos_y, width: table.width, height: table.height };
}

/**
 * Whether tables touch as one group: each is within `gap` layout units of another, all joined
 * up. A booking on tables like that is drawn inside one dashed outline; otherwise its tables
 * share a colour and a tag. Rotation is ignored (the boxes are compared as placed).
 */
export function tablesConnected(boxes: readonly Box[], gap = GRID * 2): boolean {
    if (boxes.length < 2) return true;
    const near = (a: Box, b: Box) => a.x <= b.x + b.width + gap && b.x <= a.x + a.width + gap
        && a.y <= b.y + b.height + gap && b.y <= a.y + a.height + gap;
    const reached = new Set([0]);
    const queue = [0];
    while (queue.length) {
        const current = queue.shift() as number;
        boxes.forEach((box, index) => {
            if (!reached.has(index) && near(boxes[current], box)) {
                reached.add(index);
                queue.push(index);
            }
        });
    }
    return reached.size === boxes.length;
}

/** The box around a combination's tables, with room for its outline. Null when none are on the plan. */
export function combinationBox(tables: readonly Pick<PlacedTable, 'pos_x' | 'pos_y' | 'width' | 'height'>[], margin = 12): Box | null {
    if (!tables.length) return null;
    const left = Math.min(...tables.map((table) => table.pos_x)) - margin;
    const top = Math.min(...tables.map((table) => table.pos_y)) - margin;
    const right = Math.max(...tables.map((table) => table.pos_x + table.width)) + margin;
    const bottom = Math.max(...tables.map((table) => table.pos_y + table.height)) + margin;
    return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Zooms a view box by `factor` (above 1 zooms in) around a point, within sensible limits. */
export function zoomBox(view: Box, factor: number, around: { x: number, y: number }, fit: Box): Box {
    const minWidth = fit.width / 4;
    const maxWidth = fit.width * 2;
    const width = Math.min(maxWidth, Math.max(minWidth, view.width / factor));
    const scale = width / view.width;
    return {
        x: around.x - (around.x - view.x) * scale,
        y: around.y - (around.y - view.y) * scale,
        width,
        height: view.height * scale,
    };
}

export interface AssignClash {
    taken: boolean;
    tooBig: boolean;
}

/**
 * Whether giving the booking `table` (or a set of tables, with `table_ids`) clashes: another
 * booking holds one of them, or they have too few seats.
 */
export function checkAssignClash(
    booking: { total_pax: number | null },
    table: { id: string, pax_max: number | null, table_ids?: readonly string[] },
    takenIds: ReadonlySet<string>,
): AssignClash {
    // A set of tables is taken when any of them is.
    const taken = table.table_ids
        ? table.table_ids.some((id) => takenIds.has(String(id)))
        : takenIds.has(String(table.id));
    return {
        taken,
        tooBig: table.pax_max != null && (booking.total_pax ?? 0) > Number(table.pax_max),
    };
}

/**
 * Whether other bookings hold every one of a set of tables: a saved combination's outline is only
 * shown taken then, since its free tables can still seat the booking. Assigning it still warns
 * when any is taken (`checkAssignClash`).
 */
export function allTablesTaken(tableIds: readonly string[], takenIds: ReadonlySet<string>): boolean {
    return tableIds.length > 0 && tableIds.every((id) => takenIds.has(String(id)));
}

/** The warning shown before assigning anyway, or '' when there's no clash. */
export function clashMessage(clash: AssignClash, guest: string, booking: { total_pax: number | null }, table: { name: string, pax_max: number | null }): string {
    const parts: string[] = [];
    if (clash.taken) parts.push(`${table.name} is already booked at that time.`);
    if (clash.tooBig) parts.push(`${table.name} seats ${table.pax_max}. ${guest} is ${booking.total_pax} guests.`);
    return parts.length ? `${parts.join(' ')} Assign them anyway?` : '';
}
