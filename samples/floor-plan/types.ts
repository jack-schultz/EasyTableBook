/** The parts of the app's row types that the floor plan uses. */

export type TableShape = 'rect' | 'round';

export interface RestaurantTable {
    id: string;
    name: string;
    pax_max: number | null;
    /** Set when a manager disabled the table: it's no longer offered for bookings. */
    disabled_at: string | null;
    /** The replacement table of a merged table, whose name its bookings show. */
    replaced_by: string | null;
    /** Its place on the plan. All null until a manager places the table. */
    area_id?: string | null;
    pos_x?: number | null;
    pos_y?: number | null;
    width?: number | null;
    height?: number | null;
    rotation?: number | null;
    shape?: TableShape | null;
}

/** An area of the venue with its own floor plan, such as Inside or Courtyard. */
export interface FloorArea {
    id: string;
    name: string;
    sort_order: number;
}

/** A wall or a text label on the floor plan. */
export interface FloorItem {
    id: string;
    area_id: string;
    kind: 'wall' | 'label';
    pos_x: number;
    pos_y: number;
    width: number;
    height: number;
    rotation: number;
    text: string | null;
}
