/// <reference types="vitest/globals" />

import { ApFile, createMockActionContext } from '@activepieces/pieces-framework';

const { sendRequestMock } = vi.hoisted(() => ({ sendRequestMock: vi.fn() }));

vi.mock('@activepieces/pieces-common', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@activepieces/pieces-common')>();
  return { ...actual, httpClient: { sendRequest: sendRequestMock } };
});

import { HttpError } from '@activepieces/pieces-common';
import { compressFileAction } from '../src/lib/actions/compress-file';

const JOB_ID = '38a8bb5e-7b50-4a22-a0a6-b9602fccb225';

const COMPLETED = {
  id: JOB_ID,
  status: 'completed',
  url: `https://api.compressor.app/d/1/${JOB_ID}/photo.webp`,
  input: { name: 'photo.png', type: 'image', format: 'png', mime: 'image/png', size: 1000, sha1: 'a' },
  output: { name: 'photo.webp', type: 'image', format: 'webp', mime: 'image/webp', size: 250, sha1: 'b' },
};

type Request = { method: string; url: string; body?: unknown; headers?: Record<string, string> };

function answer(handler: (request: Request) => unknown) {
  sendRequestMock.mockImplementation(async (request: Request) => ({ status: 200, body: handler(request) }));
}

function requests(): Request[] {
  return sendRequestMock.mock.calls.map((call) => call[0]);
}

function buildContext({
  propsValue,
  resumed = false,
  canPause = true,
  stored = null,
}: {
  propsValue: Record<string, unknown>;
  resumed?: boolean;
  canPause?: boolean;
  stored?: unknown;
}) {
  const waitpoints: unknown[] = [];
  const puts: unknown[] = [];
  const deletes: string[] = [];
  const written: { fileName: string; data: Buffer }[] = [];

  const base = createMockActionContext({
    propsValue: {},
    canPause,
    resumePayload: resumed ? { body: {}, headers: {}, queryParams: {} } : undefined,
    onCreateWaitpoint: (waitpoint) => waitpoints.push(waitpoint),
  });

  const context = {
    ...base,
    auth: { secret_text: 'test-key' },
    propsValue: { source: 'url', wait_for_result: true, download_result: true, ...propsValue },
    store: {
      get: async () => stored,
      put: async (_key: string, value: unknown) => {
        puts.push(value);
        return value;
      },
      delete: async (key: string) => {
        deletes.push(key);
      },
    },
    files: {
      ...base.files,
      write: async (file: { fileName: string; data: Buffer }) => {
        written.push(file);
        return `file://${file.fileName}`;
      },
    },
  };

  return { context: context as never, waitpoints, puts, deletes, written };
}

describe('compress file', () => {
  beforeEach(() => {
    sendRequestMock.mockReset();
    vi.useRealTimers();
  });

  test('sends a URL, waits and returns the processed file', async () => {
    answer((request) => {
      if (request.url.endsWith('/v1/fetch')) return { id: JOB_ID, status: 'enqueued' };
      if (request.url.endsWith(`/v1/jobs/${JOB_ID}`)) return COMPLETED;
      return new Uint8Array([1, 2, 3]).buffer;
    });

    const { context, written, waitpoints } = buildContext({
      propsValue: { input: { url: 'https://example.com/photo.png' }, level: 'high', format: 'webp', width: 800 },
    });

    const output = await compressFileAction.run(context);
    const [submit] = requests();

    expect(submit.body).toEqual({
      url: 'https://example.com/photo.png',
      async: true,
      image: { compression: 'high', output: { format: 'webp' }, resize: { width: 800 } },
    });
    expect(submit.headers?.['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(written).toEqual([{ fileName: 'photo.webp', data: Buffer.from([1, 2, 3]) }]);
    expect(waitpoints).toEqual([]);
    expect(output).toEqual({
      job_id: JOB_ID,
      status: 'completed',
      download_url: COMPLETED.url,
      input_name: 'photo.png',
      input_type: 'image',
      input_format: 'png',
      input_size: 1000,
      output_name: 'photo.webp',
      output_format: 'webp',
      output_mime: 'image/webp',
      output_size: 250,
      saved_bytes: 750,
      saved_percent: 75,
      error_code: null,
      error_message: null,
      file: 'file://photo.webp',
    });
  });

  test('uploads a file from a previous step under its own name', async () => {
    answer((request) => (request.url.endsWith('/v1/upload') ? { id: JOB_ID, status: 'enqueued' } : COMPLETED));

    const { context } = buildContext({
      propsValue: {
        source: 'file',
        input: { file: new ApFile('report.pdf', Buffer.from('pdf')), file_name: '' },
        download_result: false,
      },
    });

    const output = await compressFileAction.run(context);
    const [submit] = requests();
    const form = submit.body as FormData;
    const file = form.get('file') as File;

    expect(submit.url).toBe('https://api.compressor.app/v1/upload');
    expect(JSON.parse(String(form.get('data')))).toEqual({ async: true });
    expect(file.name).toBe('report.pdf');
    expect(Buffer.from(await file.arrayBuffer()).toString()).toBe('pdf');
    expect(output).toMatchObject({ status: 'completed', file: null });
  });

  test('returns the job at once when it does not wait', async () => {
    answer(() => ({ id: JOB_ID, status: 'enqueued' }));

    const { context } = buildContext({
      propsValue: { input: { url: 'https://example.com/clip.mp4' }, wait_for_result: false },
    });

    const output = await compressFileAction.run(context);

    expect(requests()).toHaveLength(1);
    expect(output).toMatchObject({ job_id: JOB_ID, status: 'enqueued', download_url: null, file: null });
  });

  test('sends the webhook and does not wait when a webhook URL is set', async () => {
    answer(() => ({ id: JOB_ID, status: 'enqueued' }));

    const { context } = buildContext({
      propsValue: { input: { url: 'https://example.com/clip.mp4' }, webhook_url: ' https://hooks.example.com/x ' },
    });

    await compressFileAction.run(context);

    expect(requests()).toHaveLength(1);
    expect(requests()[0].body).toMatchObject({ webhook: { url: 'https://hooks.example.com/x' } });
  });

  test('pauses the flow when the job takes longer than the inline wait', async () => {
    vi.useFakeTimers();
    answer((request) =>
      request.url.endsWith('/v1/fetch') ? { id: JOB_ID, status: 'enqueued' } : { id: JOB_ID, status: 'processing' },
    );

    const { context, waitpoints, puts } = buildContext({
      propsValue: { input: { url: 'https://example.com/clip.mp4' } },
    });

    const running = compressFileAction.run(context);

    await vi.advanceTimersByTimeAsync(60 * 1000);

    const output = await running;

    expect(waitpoints).toHaveLength(1);
    expect(waitpoints[0]).toMatchObject({ type: 'DELAY' });
    expect(puts).toEqual([{ id: JOB_ID, startedAt: expect.any(Number) }]);
    expect(output).toMatchObject({ job_id: JOB_ID, status: 'processing', file: null });
  });

  test('picks the job up again when the flow resumes, without sending the file twice', async () => {
    answer((request) => (request.url.includes('/v1/jobs/') ? COMPLETED : new Uint8Array([9]).buffer));

    const { context, deletes, written } = buildContext({
      propsValue: { input: { url: 'https://example.com/photo.png' } },
      resumed: true,
      stored: { id: JOB_ID, startedAt: Date.now() - 60 * 1000 },
    });

    const output = await compressFileAction.run(context);

    expect(requests().some((request) => request.url.endsWith('/v1/fetch'))).toBe(false);
    expect(deletes).toEqual(['compressor_test-run-id_test-step']);
    expect(written).toHaveLength(1);
    expect(output).toMatchObject({ status: 'completed', saved_percent: 75 });
  });

  test('fails with the job ID when it cannot pause and the wait runs out', async () => {
    vi.useFakeTimers();
    answer((request) =>
      request.url.endsWith('/v1/fetch') ? { id: JOB_ID, status: 'enqueued' } : { id: JOB_ID, status: 'processing' },
    );

    const { context, waitpoints } = buildContext({
      propsValue: { input: { url: 'https://example.com/clip.mp4' }, max_wait_minutes: 1 },
      canPause: false,
    });

    const running = compressFileAction.run(context);
    const failed = expect(running).rejects.toThrow(`Job ${JOB_ID} did not finish in time`);

    await vi.advanceTimersByTimeAsync(2 * 60 * 1000);
    await failed;

    expect(waitpoints).toEqual([]);
  });

  test('fails with the reason when the job failed', async () => {
    answer((request) =>
      request.url.endsWith('/v1/fetch')
        ? { id: JOB_ID, status: 'enqueued' }
        : { id: JOB_ID, status: 'failed', error: { code: 'processing_failed', message: 'The file is damaged' } },
    );

    const { context } = buildContext({ propsValue: { input: { url: 'https://example.com/photo.png' } } });

    await expect(compressFileAction.run(context)).rejects.toThrow(
      `The file is damaged (processing_failed). Job ID: ${JOB_ID}`,
    );
  });

  test('shows the message of the API when a request is refused', async () => {
    sendRequestMock.mockRejectedValue(
      new HttpError(
        {},
        {
          status: 422,
          responseBody: {
            success: false,
            code: 'validation_failed',
            id: 'req-1',
            message: 'Some options are not valid',
            errors: [{ field: 'image.resize.width', message: 'must be at most 16384' }],
          },
        },
      ),
    );

    const { context } = buildContext({ propsValue: { input: { url: 'https://example.com/photo.png' } } });

    await expect(compressFileAction.run(context)).rejects.toThrow(
      'Some options are not valid (image.resize.width: must be at most 16384. Code: validation_failed. Request ID: req-1)',
    );
  });

  test('refuses a URL that is not http or https', async () => {
    const { context } = buildContext({ propsValue: { input: { url: 'ftp://example.com/a.png' } } });

    await expect(compressFileAction.run(context)).rejects.toThrow('The file URL must start with http:// or https://');
    expect(requests()).toHaveLength(0);
  });
});
