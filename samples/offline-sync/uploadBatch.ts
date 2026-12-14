/**
 * Turns the upload queue into as few server writes as it can. Cycling a
 * booking's status queues one change per tap; sent one by one, each waited for the last. Back-to-
 * back changes to the same row by the same account are merged into one write with the final
 * values, so four taps upload as one. Pure, so the rules are tested apart from the connector.
 */
import { UpdateType, type CrudEntry } from '@powersync/web';

/** One server write: a queued change, or several back-to-back changes to one row merged. */
export interface UploadWrite {
    table: string;
    id: string;
    op: UpdateType;
    /** The values to send: each merged change's on top of the one before. */
    opData: Record<string, unknown>;
    /** The queued changes it stands for, in order: the first one picks the uploader. */
    entries: CrudEntry[];
}

/**
 * Merges each change into the write before it when both are to the same row of the same table,
 * by the same account (`makerOf`), and the change is an update (PATCH) of a new or updated row.
 * Only neighbours merge, so writes to different rows keep their order. A delete, a table the app
 * only inserts into (`insertOnly`), or another account's change starts a new write.
 */
export function mergeUploads(
    crud: readonly CrudEntry[],
    makerOf: (entry: CrudEntry) => string | null,
    insertOnly: ReadonlySet<string> = new Set(),
): UploadWrite[] {
    const writes: UploadWrite[] = [];
    for (const entry of crud) {
        const last = writes.at(-1);
        const merges = last
            && entry.op === UpdateType.PATCH
            && last.op !== UpdateType.DELETE
            && last.table === entry.table
            && last.id === entry.id
            && !insertOnly.has(entry.table)
            && makerOf(last.entries[0]) === makerOf(entry);
        if (merges) {
            last.opData = { ...last.opData, ...entry.opData };
            last.entries.push(entry);
        } else {
            writes.push({ table: entry.table, id: entry.id, op: entry.op, opData: { ...entry.opData }, entries: [entry] });
        }
    }
    return writes;
}

/**
 * Whether a write failed because the request never got a reply (dropped connection, the
 * browser's "TypeError: NetworkError when attempting to fetch resource"), so sending it again
 * at once is worth a try. PostgREST reports those with an empty code and the fetch error's name.
 */
export function isDroppedRequest(error: unknown): boolean {
    const { code, message } = (error ?? {}) as { code?: unknown, message?: unknown };
    return code === '' && typeof message === 'string' && /^(TypeError|FetchError)\b/.test(message);
}

/**
 * The write's queued changes that still count, merged again, or null when none do. A merged
 * write can span transactions; when an earlier change in one of them was refused, the rest of
 * that transaction is lost with it, so its values must not ride along in
 * a write that also carries a later transaction's change.
 */
export function withoutDiscarded(
    write: UploadWrite,
    isLost: (entry: CrudEntry) => boolean,
    makerOf: (entry: CrudEntry) => string | null,
    insertOnly: ReadonlySet<string> = new Set(),
): UploadWrite | null {
    const live = write.entries.filter((entry) => !isLost(entry));
    if (live.length === write.entries.length) return write;
    // The live changes are still back-to-back changes to one row by one account, so they merge into one write.
    return mergeUploads(live, makerOf, insertOnly)[0] ?? null;
}

/**
 * The code the connector gives an update the server applied to no row: the row was deleted on
 * another device, or RLS hides it from this account now (removed from the restaurant, or the
 * restaurant is read-only). Supabase reports neither as an error.
 */
export const ROW_NOT_FOUND = 'ROW_NOT_FOUND';

/**
 * PostgREST codes for a request the server can't understand yet: a column or table this build
 * sends that the server doesn't have (its migration isn't pushed). Retrying is right, since the
 * change will apply once the server catches up, but staff should see why.
 */
const SERVER_OUTDATED_CODES = new Set(['PGRST204', 'PGRST205']);

/**
 * Postgres errors that can never succeed on a retry: 22xxx bad data, 23xxx constraint
 * violations, 42501 permission denied (including RLS). Retried, they'd block the queue forever.
 */
const REFUSED_CODES = [/^22...$/, /^23...$/, /^42501$/];

/** Whether the server refused a write for its data (22xxx, 23xxx), which may be one merged change's fault. */
export function isRefusedForData(error: unknown): boolean {
    const code = (error as { code?: unknown } | null)?.code;
    return typeof code === 'string' && /^2[23]...$/.test(code);
}

/**
 * What to do about a failed write:
 * - `resend`: the request got no reply, so send it again at once.
 * - `discard`: the server refused it for good. Drop it, with the rest of its transaction, and tell staff.
 * - `server-outdated`: the server is behind this build. Keep it queued and say so.
 * - `retry`: anything else (offline, server errors, expired sessions). Keep it queued for PowerSync to retry.
 */
export type UploadFailure = 'resend' | 'discard' | 'server-outdated' | 'retry';

export function classifyUploadError(error: unknown): UploadFailure {
    if (isDroppedRequest(error)) return 'resend';
    const code = (error as { code?: unknown } | null)?.code;
    if (typeof code !== 'string') return 'retry';
    if (code === ROW_NOT_FOUND || REFUSED_CODES.some((re) => re.test(code))) return 'discard';
    if (SERVER_OUTDATED_CODES.has(code)) return 'server-outdated';
    return 'retry';
}
