import type { RequestHandler } from '@sveltejs/kit';
import { preview } from '#lib/server/core/preview.ts';

export const GET: RequestHandler = async () => new Response(new Uint8Array(await preview()), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400', 'cross-origin-resource-policy': 'cross-origin' } });
