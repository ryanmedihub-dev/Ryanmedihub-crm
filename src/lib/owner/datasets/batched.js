// Reads a cursor in batches, so names are looked up once per batch and not once per row.
export async function* batched(cursor, size, map) {
  let batch = [];
  for await (const doc of cursor) {
    batch.push(doc);
    if (batch.length === size) {
      yield* await map(batch);
      batch = [];
    }
  }
  if (batch.length) yield* await map(batch);
}
