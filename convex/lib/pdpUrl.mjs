/** @param {string} value */
export function publicPdpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && ['nextcard.com','www.nextcard.com'].includes(url.hostname) &&
      !url.port && !url.username && !url.password && !url.search && !url.hash &&
      /^\/cards\/[a-zA-Z0-9_-]+\/?$/.test(url.pathname);
  } catch { return false; }
}
