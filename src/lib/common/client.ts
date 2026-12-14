import { randomUUID } from 'crypto';
import { AuthenticationType, HttpError, httpClient, HttpMethod } from '@activepieces/pieces-common';
import { z } from 'zod';
import { JsonObject } from './options';

async function getAccount({ apiKey }: { apiKey: string }): Promise<Account> {
  const body = await send({ apiKey, method: HttpMethod.GET, path: '/v1/account' });

  return accountSchema.parse(body);
}

async function getJob({ apiKey, id }: { apiKey: string; id: string }): Promise<Job> {
  const body = await send({
    apiKey,
    method: HttpMethod.GET,
    path: `/v1/jobs/${encodeURIComponent(id)}`,
  });

  return jobSchema.parse(body);
}

async function submitUrl({ apiKey, url, options }: { apiKey: string; url: string; options: JsonObject }): Promise<Job> {
  const body = await send({
    apiKey,
    method: HttpMethod.POST,
    path: '/v1/fetch',
    body: { ...options, url, async: true },
    headers: { 'Idempotency-Key': randomUUID() },
  });

  return jobSchema.parse(body);
}

async function submitFile({
  apiKey,
  name,
  data,
  options,
}: {
  apiKey: string;
  name: string;
  data: Buffer;
  options: JsonObject;
}): Promise<Job> {
  const form = new FormData();

  form.append('data', JSON.stringify({ ...options, async: true }));
  form.append('file', new Blob([new Uint8Array(data)]), name);

  const body = await send({
    apiKey,
    method: HttpMethod.POST,
    path: '/v1/upload',
    body: form,
    headers: { 'Idempotency-Key': randomUUID() },
  });

  return jobSchema.parse(body);
}

async function waitForJob({ apiKey, id, budgetMs }: { apiKey: string; id: string; budgetMs: number }): Promise<Job> {
  const deadline = Date.now() + budgetMs;

  return poll({ apiKey, id, deadline, interval: FIRST_POLL_MS });
}

async function download({ url }: { url: string }): Promise<Buffer> {
  try {
    const response = await httpClient.sendRequest<ArrayBuffer>({
      method: HttpMethod.GET,
      url,
      responseType: 'arraybuffer',
      timeout: REQUEST_TIMEOUT_MS,
    });

    return Buffer.from(response.body);
  } catch (error) {
    const status = error instanceof HttpError ? ` (HTTP ${error.response.status})` : '';

    throw new Error(
      `The processed file could not be downloaded${status}. Download links work for 2 hours unless a storage connector is used.`,
    );
  }
}

function isFinished({ job }: { job: Job }): boolean {
  return job.status === 'completed' || job.status === 'failed';
}

function flatten({ job }: { job: Job }): FlatJob {
  const inputSize = job.input?.size ?? null;
  const outputSize = job.output?.size ?? null;
  const savedBytes = inputSize !== null && outputSize !== null ? inputSize - outputSize : null;

  return {
    job_id: job.id,
    status: job.status,
    download_url: job.url ?? null,
    input_name: job.input?.name ?? null,
    input_type: job.input?.type ?? null,
    input_format: job.input?.format ?? null,
    input_size: inputSize,
    output_name: job.output?.name ?? null,
    output_format: job.output?.format ?? null,
    output_mime: job.output?.mime ?? null,
    output_size: outputSize,
    saved_bytes: savedBytes,
    saved_percent:
      savedBytes !== null && inputSize !== null && inputSize > 0
        ? Math.round((savedBytes / inputSize) * 1000) / 10
        : null,
    error_code: job.error?.code ?? null,
    error_message: job.error?.message ?? null,
  };
}

function failure({ job }: { job: Job }): Error {
  const reason = job.error?.message ?? 'The file could not be processed';
  const code = job.error?.code ?? 'processing_failed';

  return new Error(`${reason} (${code}). Job ID: ${job.id}`);
}

async function poll({
  apiKey,
  id,
  deadline,
  interval,
}: {
  apiKey: string;
  id: string;
  deadline: number;
  interval: number;
}): Promise<Job> {
  const job = await getJob({ apiKey, id });
  const remaining = deadline - Date.now();

  if (isFinished({ job }) || remaining <= 0) {
    return job;
  }

  await new Promise((resolve) => setTimeout(resolve, Math.min(interval, remaining)));

  return poll({ apiKey, id, deadline, interval: Math.min(interval * 1.5, LONGEST_POLL_MS) });
}

async function send({
  apiKey,
  method,
  path,
  body,
  headers,
}: {
  apiKey: string;
  method: HttpMethod;
  path: string;
  body?: unknown;
  headers?: Record<string, string>;
}): Promise<unknown> {
  try {
    const response = await httpClient.sendRequest({
      method,
      url: `${BASE_URL}${path}`,
      authentication: { type: AuthenticationType.BEARER_TOKEN, token: apiKey },
      body,
      headers,
      timeout: REQUEST_TIMEOUT_MS,
    });

    return response.body;
  } catch (error) {
    throw describe({ error });
  }
}

function describe({ error }: { error: unknown }): Error {
  if (!(error instanceof HttpError)) {
    return error instanceof Error ? error : new Error(String(error));
  }

  const { status, body } = error.response;
  const parsed = errorSchema.safeParse(typeof body === 'string' ? parseJson({ text: body }) : body);

  if (!parsed.success) {
    return new Error(`Compressor answered with HTTP ${status}`);
  }

  const details = [
    ...(parsed.data.errors ?? []).map((entry) => `${entry.field}: ${entry.message}`),
    ...(parsed.data.code ? [`Code: ${parsed.data.code}`] : []),
    ...(parsed.data.id ? [`Request ID: ${parsed.data.id}`] : []),
  ];

  const message = parsed.data.message ?? `Compressor answered with HTTP ${status}`;

  return new Error(details.length > 0 ? `${message} (${details.join('. ')})` : message);
}

function parseJson({ text }: { text: string }): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const BASE_URL = 'https://api.compressor.app';

const REQUEST_TIMEOUT_MS = 10 * 60 * 1000;

const FIRST_POLL_MS = 1000;

const LONGEST_POLL_MS = 5000;

const fileSchema = z.object({
  name: z.string(),
  type: z.string(),
  format: z.string(),
  mime: z.string().nullable().optional(),
  size: z.number(),
});

const jobSchema = z.object({
  id: z.string(),
  status: z.enum(['enqueued', 'processing', 'completed', 'failed']).default('completed'),
  url: z.string().optional(),
  input: fileSchema.optional(),
  output: fileSchema.optional(),
  error: z.object({ code: z.string(), message: z.string().optional() }).optional(),
});

const accountSchema = z.object({
  account: z.object({ id: z.string(), max_file_size: z.number().nullable() }),
  key: z.object({ name: z.string(), prefix: z.string() }),
  quota: z
    .object({
      limit: z.number(),
      used: z.number(),
      remaining: z.number(),
      period: z.string(),
      resets_at: z.number().nullable(),
    })
    .nullable(),
});

const errorSchema = z.object({
  message: z.string().optional(),
  code: z.string().optional(),
  id: z.string().optional(),
  errors: z.array(z.object({ field: z.string(), message: z.string() })).optional(),
});

export const compressorClient = {
  BASE_URL,
  getAccount,
  getJob,
  submitUrl,
  submitFile,
  waitForJob,
  download,
  isFinished,
  flatten,
  failure,
};

export type Job = z.infer<typeof jobSchema>;

export type Account = z.infer<typeof accountSchema>;

export type FlatJob = {
  job_id: string;
  status: string;
  download_url: string | null;
  input_name: string | null;
  input_type: string | null;
  input_format: string | null;
  input_size: number | null;
  output_name: string | null;
  output_format: string | null;
  output_mime: string | null;
  output_size: number | null;
  saved_bytes: number | null;
  saved_percent: number | null;
  error_code: string | null;
  error_message: string | null;
};
