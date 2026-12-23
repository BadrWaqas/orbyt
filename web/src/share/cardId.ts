const PREFIX = "/card/";

/** The finding id in a /card/<id> address, or null on every other page. */
export function cardIdFromPath(pathname: string): string | null {
  if (!pathname.startsWith(PREFIX)) return null;
  try {
    return decodeURIComponent(pathname.slice(PREFIX.length).replace(/\/+$/, "")) || null;
  } catch {
    return null; // not an address anyone could have been given, such as /card/%
  }
}
