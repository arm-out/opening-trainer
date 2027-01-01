import { env } from 'cloudflare:workers';
import type { RequestHandler } from './$types';

/** More than what fits in a browser's local storage, even before it's compressed. */
const MAX_BYTES = 10 * 1024 * 1024;

/** Only someone with the sync code knows the ID, and the data is encrypted with it too. */
const isId = (id: string) => /^[0-9a-f]{64}$/.test(id);

const respond = (status: number) =>
	new Response(null, { status, headers: { 'cache-control': 'no-store' } });

export const GET: RequestHandler = async ({ params }) => {
	if (!isId(params.id)) return respond(404);
	const data = await env.SYNC.get(params.id, 'arrayBuffer');
	if (!data) return respond(204);
	return new Response(data, {
		headers: { 'cache-control': 'no-store', 'content-type': 'application/octet-stream' }
	});
};

export const PUT: RequestHandler = async ({ params, request }) => {
	if (!isId(params.id)) return respond(404);
	if (Number(request.headers.get('content-length')) > MAX_BYTES) return respond(413);
	const data = await request.arrayBuffer();
	if (data.byteLength === 0) return respond(400);
	if (data.byteLength > MAX_BYTES) return respond(413);
	try {
		await env.SYNC.put(params.id, data);
	} catch {
		// Too many at once, or too many today.
		return respond(503);
	}
	return respond(204);
};
