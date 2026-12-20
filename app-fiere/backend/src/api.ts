import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import { callerFromClaims } from './lib/auth';
import { SesMailer } from './lib/mailer';
import { DynamoRepo } from './lib/repo';
import { HttpError, Service, type AdminFilter } from './lib/service';

const service = new Service(
  new DynamoRepo(process.env.CONTACTS_TABLE!, process.env.META_TABLE!),
  process.env.MAIL_FROM ? new SesMailer(process.env.MAIL_FROM) : undefined,
);

function json(status: number, body: unknown): APIGatewayProxyResultV2 {
  return { statusCode: status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

function parseBody(event: APIGatewayProxyEventV2WithJWTAuthorizer): any {
  if (!event.body) return {};
  return JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString() : event.body);
}

function filterFrom(q: Record<string, string | undefined> | undefined): AdminFilter {
  return { campaign: q?.campaign, owner: q?.owner, status: q?.status, exportState: q?.exportState, q: q?.q };
}

export async function handler(event: APIGatewayProxyEventV2WithJWTAuthorizer): Promise<APIGatewayProxyResultV2> {
  const caller = callerFromClaims(event.requestContext.authorizer?.jwt?.claims as Record<string, unknown>);
  if (!caller) return json(401, { error: 'unauthorized' });
  const route = event.routeKey;
  const id = event.pathParameters?.id ?? '';
  const qs = event.queryStringParameters;

  try {
    if (route.includes(' /admin') && !caller.isAdmin) throw new HttpError(403, 'forbidden');
    switch (route) {
      case 'GET /me':
        return json(200, await service.me(caller));
      case 'GET /config':
        return json(200, await service.config());
      case 'GET /contacts': {
        const serverTime = new Date().toISOString();
        return json(200, { contacts: await service.listMine(caller, qs?.since), serverTime });
      }
      case 'GET /progress':
        return json(200, await service.progress(caller, qs?.day ?? ''));
      case 'GET /admin/users':
        return json(200, await service.adminUsers(qs?.day ?? '', qs?.campaign || undefined));
      case 'PUT /admin/privacy':
        return json(200, await service.setPrivacy(parseBody(event)));
      case 'PUT /admin/goals':
        return json(200, await service.setGoal(parseBody(event)));
      case 'PUT /contacts/{id}':
        return json(200, await service.upsert(caller, id, parseBody(event)));
      case 'GET /admin/contacts':
        return json(200, { contacts: await service.adminList(filterFrom(qs)) });
      case 'GET /admin/stats':
        return json(200, await service.adminStats(filterFrom(qs)));
      case 'POST /admin/export': {
        const b = parseBody(event);
        const req = { campaign: b.campaign, scope: b.scope === 'all' ? 'all' as const : 'pending' as const };
        if (b.delivery === 'email') return json(200, await service.emailCsv(caller, req, process.env.APP_VERSION));
        return json(200, await service.exportCsv(req, process.env.APP_VERSION));
      }
      case 'POST /admin/fairs':
        return json(201, await service.createFair(parseBody(event)));
      case 'PUT /admin/fairs/{id}':
        return json(200, await service.updateFair(id, parseBody(event)));
      case 'DELETE /admin/fairs/{id}':
        await service.deleteFair(id);
        return json(200, { ok: true });
      default:
        return json(404, { error: 'not_found' });
    }
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.code, details: e.details });
    if (e instanceof SyntaxError) return json(400, { error: 'invalid_json' });
    console.error(e);
    return json(500, { error: 'internal' });
  }
}
