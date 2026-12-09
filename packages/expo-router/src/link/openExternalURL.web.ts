/** Match Expo Linking's web navigation without importing its native scheme discovery. */
export async function openExternalURL(href: string): Promise<void> {
  if (typeof window !== 'undefined') {
    window.location.assign(new URL(href, window.location.href).href);
  }
}
