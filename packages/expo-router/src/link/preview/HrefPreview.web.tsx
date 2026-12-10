import type { Href } from '../../types';

// Link previews are an iOS feature. Keep their rendering dependencies outside
// the browser's link entry even when Link.Preview is part of a shared tree.
export function HrefPreview(_props: { href: Href }) {
  return null;
}
