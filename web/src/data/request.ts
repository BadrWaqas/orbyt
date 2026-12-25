/**
 * How long a file may bring nothing at all before the request is given up. The clock starts again
 * with every piece that arrives, so a slow connection still gets its file and only a dead one ends.
 */
export const STALL_MS = 20_000;

interface Options {
  /** Ends the request early, for a view that has closed. */
  signal?: AbortSignal;
  stallMs?: number;
}

/**
 * `fetch`, with the whole answer read before it is handed over and a limit on silence. A browser
 * waits minutes on a connection that has died. Every loader of the site has an error state with a
 * way to try again, and this is what brings a stalled request to it.
 */
export async function request(url: string, { signal, stallMs = STALL_MS }: Options = {}): Promise<Response> {
  const controller = new AbortController();
  const stop = () => controller.abort(signal?.reason);
  if (signal?.aborted) stop();
  signal?.addEventListener("abort", stop, { once: true });

  let timer: ReturnType<typeof setTimeout> | undefined;
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(new Error(`${url} stalled for ${stallMs / 1000} s`)), stallMs);
  };

  try {
    alive();
    const response = await fetch(url, { signal: controller.signal });
    if (!response.body) return response;
    const reader = response.body.getReader();
    const pieces: Uint8Array<ArrayBuffer>[] = [];
    for (;;) {
      alive();
      const { done, value } = await reader.read();
      if (done) break;
      pieces.push(value);
    }
    const { status, statusText, headers } = response;
    const body = new Blob(pieces, { type: headers.get("content-type") ?? "" });
    return new Response(body, { status, statusText, headers });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}
