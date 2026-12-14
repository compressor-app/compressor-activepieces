/// <reference types="vitest/globals" />

const { sendRequestMock } = vi.hoisted(() => ({ sendRequestMock: vi.fn() }));

vi.mock('@activepieces/pieces-common', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@activepieces/pieces-common')>();
  return { ...actual, httpClient: { sendRequest: sendRequestMock } };
});

import { jobFinishedTrigger } from '../src/lib/triggers/job-finished';

const JOB_ID = '38a8bb5e-7b50-4a22-a0a6-b9602fccb225';

function buildContext({ body, events = 'any', delivery = 'd-1' }: { body: unknown; events?: string; delivery?: string }) {
  const saved: { deliveries: string[] } = { deliveries: [] };

  const context = {
    auth: { secret_text: 'test-key' },
    propsValue: { events },
    payload: { body, headers: { 'compressor-delivery': delivery }, queryParams: {} },
    store: {
      get: async () => saved.deliveries,
      put: async (_key: string, value: string[]) => {
        saved.deliveries = value;
        return value;
      },
      delete: async () => undefined,
    },
  };

  return context as never;
}

function jobIs(status: string) {
  sendRequestMock.mockResolvedValue({
    status: 200,
    body: {
      id: JOB_ID,
      status,
      ...(status === 'failed' ? { error: { code: 'processing_failed', message: 'Broken file' } } : {}),
    },
  });
}

describe('job finished trigger', () => {
  beforeEach(() => {
    sendRequestMock.mockReset();
  });

  test('reads the job from the API instead of trusting the delivery', async () => {
    jobIs('failed');

    const result = await jobFinishedTrigger.run(buildContext({ body: { id: JOB_ID, status: 'completed' } }));

    expect(sendRequestMock.mock.calls[0][0].url).toBe(`https://api.compressor.app/v1/jobs/${JOB_ID}`);
    expect(result).toEqual([
      expect.objectContaining({ job_id: JOB_ID, status: 'failed', error_message: 'Broken file' }),
    ]);
  });

  test('ignores a delivery without a job ID', async () => {
    expect(await jobFinishedTrigger.run(buildContext({ body: { hello: 'world' } }))).toEqual([]);
    expect(await jobFinishedTrigger.run(buildContext({ body: 'text' }))).toEqual([]);
    expect(sendRequestMock).not.toHaveBeenCalled();
  });

  test('ignores a job the API key cannot read', async () => {
    sendRequestMock.mockRejectedValue(new Error('Not found'));

    expect(await jobFinishedTrigger.run(buildContext({ body: { id: JOB_ID } }))).toEqual([]);
  });

  test('keeps only the results that were asked for', async () => {
    jobIs('failed');

    expect(await jobFinishedTrigger.run(buildContext({ body: { id: JOB_ID }, events: 'completed' }))).toEqual([]);
    expect(await jobFinishedTrigger.run(buildContext({ body: { id: JOB_ID }, events: 'failed' }))).toHaveLength(1);
  });

  test('ignores a job that is not finished', async () => {
    jobIs('processing');

    expect(await jobFinishedTrigger.run(buildContext({ body: { id: JOB_ID } }))).toEqual([]);
  });

  test('drops a delivery that is repeated', async () => {
    jobIs('completed');

    const context = buildContext({ body: { id: JOB_ID } });

    expect(await jobFinishedTrigger.run(context)).toHaveLength(1);
    expect(await jobFinishedTrigger.run(context)).toEqual([]);
  });
});
