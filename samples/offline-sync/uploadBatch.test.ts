import { UpdateType, type CrudEntry } from '@powersync/web';
import { classifyUploadError, isDroppedRequest, mergeUploads, ROW_NOT_FOUND, withoutDiscarded } from './uploadBatch';

const entry = (fields: Partial<CrudEntry> & { maker?: string }): CrudEntry =>
    ({ op: UpdateType.PATCH, table: 'bookings', id: 'b1', opData: {}, ...fields }) as CrudEntry;
const makerOf = (change: CrudEntry) => (change as CrudEntry & { maker?: string }).maker ?? null;

describe('mergeUploads', () => {
    test('merges back-to-back updates of one row by one account, later values winning', () => {
        const writes = mergeUploads([
            entry({ opData: { status: 'set', set_at: 'a' }, maker: 's' }),
            entry({ opData: { status: 'seated', seated_at: 'b' }, maker: 's' }),
        ], makerOf);
        expect(writes).toHaveLength(1);
        expect(writes[0]).toMatchObject({ op: UpdateType.PATCH, opData: { status: 'seated', set_at: 'a', seated_at: 'b' } });
        expect(writes[0].entries).toHaveLength(2);
    });

    test('an update merges into the new row it follows', () => {
        const writes = mergeUploads([
            entry({ op: UpdateType.PUT, opData: { total_pax: 2, status: 'pending' }, maker: 's' }),
            entry({ opData: { status: 'set' }, maker: 's' }),
        ], makerOf);
        expect(writes).toEqual([expect.objectContaining({ op: UpdateType.PUT, opData: { total_pax: 2, status: 'set' } })]);
    });

    test('keeps apart other rows, other accounts, deletes and insert-only tables', () => {
        expect(mergeUploads([entry({ id: 'b1' }), entry({ id: 'b2' })], makerOf)).toHaveLength(2);
        expect(mergeUploads([entry({ maker: 's' }), entry({ maker: 'm' })], makerOf)).toHaveLength(2);
        expect(mergeUploads([entry({ op: UpdateType.DELETE }), entry({})], makerOf)).toHaveLength(2);
        expect(mergeUploads([entry({}), entry({ op: UpdateType.DELETE })], makerOf)).toHaveLength(2);
        expect(mergeUploads([entry({ table: 'bookings_drafts' }), entry({ table: 'bookings_drafts' })], makerOf, new Set(['bookings_drafts']))).toHaveLength(2);
    });

    test('only neighbours merge, so writes to different rows keep their order', () => {
        const writes = mergeUploads([entry({ id: 'b1' }), entry({ id: 'b2' }), entry({ id: 'b1' })], makerOf);
        expect(writes.map((write) => write.id)).toEqual(['b1', 'b2', 'b1']);
    });
});

describe('isDroppedRequest', () => {
    test('a request that got no reply', () => {
        expect(isDroppedRequest({ code: '', message: 'TypeError: NetworkError when attempting to fetch resource.' })).toBe(true);
        expect(isDroppedRequest({ code: '', message: 'TypeError: Failed to fetch' })).toBe(true);
    });

    test('not a server error, an aborted request, or nothing', () => {
        expect(isDroppedRequest({ code: '23514', message: 'check' })).toBe(false);
        expect(isDroppedRequest({ code: '', message: 'AbortError: aborted' })).toBe(false);
        expect(isDroppedRequest(null)).toBe(false);
    });
});

describe('withoutDiscarded', () => {
    test('keeps a write whose transactions all still count', () => {
        const [write] = mergeUploads([entry({ transactionId: 1, maker: 's' }), entry({ transactionId: 2, maker: 's' })], makerOf);
        expect(withoutDiscarded(write, (change) => change.transactionId === 3, makerOf)).toBe(write);
    });

    test("rebuilds the values from the changes left, and drops a write with none left", () => {
        const [write] = mergeUploads([
            entry({ opData: { notes: 'lost' }, transactionId: 1, maker: 's' }),
            entry({ opData: { status: 'set' }, transactionId: 2, maker: 's' }),
        ], makerOf);
        const live = withoutDiscarded(write, (change) => change.transactionId === 1, makerOf);
        expect(live).toMatchObject({ op: UpdateType.PATCH, opData: { status: 'set' } });
        expect(live?.entries.map((change) => change.transactionId)).toEqual([2]);
        expect(withoutDiscarded(write, () => true, makerOf)).toBeNull();
    });
});

describe('classifyUploadError', () => {
    test('sends a dropped request again', () => {
        expect(classifyUploadError({ code: '', message: 'TypeError: Failed to fetch' })).toBe('resend');
    });

    test('discards what the server refused for good, including an update that changed no row', () => {
        for (const code of ['22P02', '23505', '23514', '42501', ROW_NOT_FOUND]) {
            expect(classifyUploadError({ code, message: 'x' })).toBe('discard');
        }
    });

    test('keeps changes the server is too old for', () => {
        expect(classifyUploadError({ code: 'PGRST204', message: 'column' })).toBe('server-outdated');
        expect(classifyUploadError({ code: 'PGRST205', message: 'table' })).toBe('server-outdated');
    });

    test('retries everything else', () => {
        expect(classifyUploadError({ code: 'PGRST301', message: 'JWT expired' })).toBe('retry');
        expect(classifyUploadError({ code: '57014', message: 'timeout' })).toBe('retry');
        expect(classifyUploadError(new Error('Waiting for a signed-in account'))).toBe('retry');
        expect(classifyUploadError(null)).toBe('retry');
    });
});
