import type { AnchorHTMLAttributes, MouseEvent } from "react";

import { go } from "../app/route";

interface Props extends AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string;
}

/** A link to an address inside the app. A real anchor, so it can be copied or opened in a tab. */
export function SiteLink({ href, onClick, ...rest }: Props) {
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(href);
  };
  return <a href={href} onClick={handle} {...rest} />;
}
