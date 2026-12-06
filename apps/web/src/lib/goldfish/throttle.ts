/**
 * Limits how often a value is announced (a screen-reader live region): the first value goes out at once, later
 * ones at most once per `intervalMs` (the latest wins, sent when the interval is over), and `final` always goes
 * out immediately and drops anything still waiting.
 */
export interface Announcer<T> {
  push(value: T): void;
  final(value: T): void;
  /** Drops a waiting value without announcing it. */
  cancel(): void;
}

export function createAnnouncer<T>(emit: (value: T) => void, intervalMs = 2000): Announcer<T> {
  let last = Number.NEGATIVE_INFINITY;
  let waiting: { value: T } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const send = (value: T): void => {
    last = Date.now();
    emit(value);
  };
  const cancel = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    waiting = null;
  };

  return {
    push(value) {
      const wait = last + intervalMs - Date.now();
      if (wait <= 0) {
        cancel();
        send(value);
        return;
      }
      waiting = { value };
      if (timer === null)
        timer = setTimeout(() => {
          const w = waiting;
          timer = null;
          waiting = null;
          if (w) send(w.value);
        }, wait);
    },
    final(value) {
      cancel();
      send(value);
    },
    cancel,
  };
}
