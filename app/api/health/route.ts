// Liveness + readiness probe for the docker healthcheck. Cheap, no DB.
export const dynamic = 'force-static';
export function GET() {
  return Response.json({ ok: true, name: 'hisaab' });
}
