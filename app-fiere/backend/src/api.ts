import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs';
import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2 } from 'aws-lambda';
import { callerFromClaims } from './lib/auth';
import { DynamoRepo } from './lib/repo';
import { HttpError, Service, type AdminFilter } from './lib/service';

const sqs = new SQSClient({});
const lambda = new LambdaClient({});
const service = new Service(new DynamoRepo(process.env.CONTACTS_TABLE!, process.env.META_TABLE!), {
  async enqueueSync(id) {
    await sqs.send(new SendMessageCommand({ QueueUrl: process.env.SYNC_QUEUE_URL!, MessageBody: JSON.stringify({ id }) }));
  },
}, {
  // La creazione in Vtiger la fa la funzione con IP fisso; qui si aspetta la risposta.
  async createCampaign(name, closingDate) {
    const r = await lambda.send(new InvokeCommand({
      FunctionName: process.env.WORKER_FUNCTION!, InvocationType: 'RequestResponse',
      Payload: JSON.stringify({ action: 'createCampaign', name, closingDate }),
    }));
    const out = JSON.parse(Buffer.from(r.Payload ?? []).toString() || '{}');
    if (r.FunctionError || !out.id) throw new HttpError(502, 'vtiger_error', out.errorMessage ?? 'Vtiger');
    return out;
  },
});

function json(status: number, body: unknown): APIGatewayProxyResultV2 {
  return { statusCode: status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

function parseBody(event: APIGatewayProxyEventV2WithJWTAuthorizer): any {
  if (!event.body) return {};
  return JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString() : event.body);
}

function filterFrom(q: Record<string, string | undefined> | undefined): AdminFilter {
  return { campaign: q?.campaign, owner: q?.owner, status: q?.status, crmStatus: q?.crmStatus, q: q?.q };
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
      case 'PUT /contacts/{id}':
        return json(200, await service.upsert(caller, id, parseBody(event)));
      case 'DELETE /contacts/{id}':
        return json(200, { contact: await service.remove(caller, id) });
      case 'GET /admin/contacts':
        return json(200, { contacts: await service.adminList(filterFrom(qs)) });
      case 'GET /admin/stats':
        return json(200, await service.adminStats(filterFrom(qs)));
      case 'GET /admin/export': {
        const csv = await service.adminCsv(filterFrom(qs));
        return {
          statusCode: 200,
          headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="schede-fiera.csv"' },
          body: csv,
        };
      }
      case 'POST /admin/contacts/{id}/resync':
        await service.resync(id);
        return json(200, { ok: true });
      case 'POST /admin/fairs':
        return json(201, await service.createFair(parseBody(event)));
      case 'PUT /admin/fairs/{id}':
        return json(200, await service.setFairValidity(id, parseBody(event)));
      case 'POST /admin/refresh-config':
        await lambda.send(new InvokeCommand({
          FunctionName: process.env.WORKER_FUNCTION!, InvocationType: 'Event', Payload: JSON.stringify({ action: 'refreshConfig' }),
        }));
        return json(202, { ok: true });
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
