export function GET(_request: Request, { code }: { code: string }) {
  return new Response(null, {
    status: code === '200' ? 200 : 404,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export const HEAD = GET;
