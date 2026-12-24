/** Starts the built site. An empty ORIGIN= counts as not set; the Node server underneath would refuse to start with it. */
if (process.env.ORIGIN?.trim() === '') delete process.env.ORIGIN;
await import('./build/index.js');
