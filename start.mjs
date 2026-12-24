/** Starts the built site with what the Node server underneath needs to know before it is loaded. */
// An empty ORIGIN= counts as not set; the server would refuse to start with it.
if (process.env.ORIGIN?.trim() === '') delete process.env.ORIGIN;
// Pictures in an application may have 8 MB. Without this, the server takes only 512 kB.
process.env.BODY_SIZE_LIMIT ??= '9M';
await import('./build/index.js');
