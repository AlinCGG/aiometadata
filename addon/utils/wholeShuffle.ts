import { shuffleMetas } from './mergedCatalog';

/**
 * "Randomize order" over a whole catalog: every page is read, the lot is shuffled once, and the
 * client then pages through that one order. Asking for the start again deals a new one.
 */
const KEEP_MS = 6 * 60 * 60 * 1000;
const KEEP_ORDERS = 200;
const PAGES_AT_ONCE = 4;
const orders = new Map<string, { at: number; items: Promise<any[]> }>();

/** Reads pages from the first until one brings nothing new, or `maxItems` is reached. */
export async function readWholeCatalog(readPage: (page: number) => Promise<any[]>, maxItems: number): Promise<any[]> {
  const items: any[] = [];
  const seen = new Set<string>();
  const add = (metas: any[]): boolean => {
    let added = false;
    for (const meta of metas) {
      if (meta?.id) {
        if (seen.has(meta.id)) continue;
        seen.add(meta.id);
      }
      items.push(meta);
      added = true;
    }
    return added;
  };

  // A failing first page is the catalog failing, and is left to the caller.
  if (!add(await readPage(1))) return items;
  for (let page = 2; items.length < maxItems; page += PAGES_AT_ONCE) {
    const batch = await Promise.allSettled(
      Array.from({ length: PAGES_AT_ONCE }, (_, i) => readPage(page + i))
    );
    for (const result of batch) {
      if (result.status !== 'fulfilled' || !add(result.value)) return items.slice(0, maxItems);
    }
  }
  return items.slice(0, maxItems);
}

/** One page of the shuffled catalog, `skip` items in. */
export async function shuffledPage(
  key: string,
  skip: number,
  pageSize: number,
  load: () => Promise<any[]>
): Promise<any[]> {
  const now = Date.now();
  let order = orders.get(key);
  if (!order || skip <= 0 || now - order.at > KEEP_MS) {
    order = { at: now, items: load().then(shuffleMetas) };
    orders.delete(key);
    orders.set(key, order);
    while (orders.size > KEEP_ORDERS) orders.delete(orders.keys().next().value as string);
  }
  try {
    const items = await order.items;
    if (items.length === 0 && orders.get(key) === order) orders.delete(key);
    // Copies, as the caller goes on to rewrite artwork on what it serves.
    return items.slice(Math.max(0, skip), Math.max(0, skip) + pageSize).map(meta => ({ ...meta }));
  } catch (error) {
    if (orders.get(key) === order) orders.delete(key);
    throw error;
  }
}
