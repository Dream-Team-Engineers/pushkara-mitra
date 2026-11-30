/**
 * A last answer for a public upstream source (weather, news, alerts), so the Worker does not fetch
 * and parse it again for every reader it serves. Held in the isolate's memory only: nothing is written
 * to any store. Only public data goes here: nothing about a reader, no position.
 */
export interface Stored<T> {
  readonly value: T;
  /** When the source last confirmed this value. */
  readonly confirmedAt: number;
  /** Until then the source is not asked again. */
  readonly freshUntil: number;
  /** The source's Last-Modified, sent back as If-Modified-Since. */
  readonly lastModified: string | null;
}

export interface Store<T> {
  read(): Promise<Stored<T> | null>;
  write(entry: Stored<T>): Promise<void>;
}

export function memoryStore<T>(): Store<T> {
  let held: Stored<T> | null = null;
  return {
    read: () => Promise.resolve(held),
    write: (entry) => {
      held = entry;
      return Promise.resolve();
    },
  };
}
