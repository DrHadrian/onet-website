/** What search engines may show. Everything else, players and their stats above all, is marked "don't show" with every answer. */
export const FOUND = ['/', '/apply', '/rules', '/imprint', '/privacy'];
export const findable = (path: string): boolean => FOUND.includes(path);
