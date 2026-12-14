/// <reference types="vitest/globals" />

import { ApFile, createMockActionContext } from '@activepieces/pieces-framework';
import { compressFileAction } from '../src/lib/actions/compress-file';
import { getAccountUsageAction } from '../src/lib/actions/get-account-usage';
import { getJobAction } from '../src/lib/actions/get-job';
import { compressorAuth } from '../src/lib/auth';

const apiKey = process.env['COMPRESSOR_API_KEY'] ?? '';
const SAMPLE_URL = 'https://compressor.app/icon.png';

function buildContext({ propsValue }: { propsValue: Record<string, unknown> }) {
  const written: { fileName: string; data: Buffer }[] = [];
  const base = createMockActionContext({ propsValue: {}, canPause: false });

  const context = {
    ...base,
    auth: { secret_text: apiKey },
    propsValue,
    files: {
      ...base.files,
      write: async (file: { fileName: string; data: Buffer }) => {
        written.push(file);
        return `file://${file.fileName}`;
      },
    },
  };

  return { context: context as never, written };
}

describe.skipIf(apiKey === '')('against the live API', () => {
  test('accepts the key and refuses a wrong one', async () => {
    const validate = compressorAuth.validate;

    expect(await validate?.({ auth: apiKey } as never)).toEqual({ valid: true });
    expect(await validate?.({ auth: 'not-a-key' } as never)).toMatchObject({ valid: false });
  });

  test('reads the account', async () => {
    const { context } = buildContext({ propsValue: {} });
    const output = await getAccountUsageAction.run(context);

    expect(output).toMatchObject({ account_id: expect.any(String), api_key_name: expect.any(String) });
  });

  test('compresses a file from a URL, converts it and resizes it', async () => {
    const { context, written } = buildContext({
      propsValue: {
        source: 'url',
        input: { url: SAMPLE_URL },
        level: 'high',
        format: 'webp',
        width: 256,
        wait_for_result: true,
        download_result: true,
      },
    });

    const output = await compressFileAction.run(context);

    expect(output).toMatchObject({ status: 'completed', input_format: 'png', output_format: 'webp', output_name: 'icon.webp' });
    expect(written).toHaveLength(1);
    expect(written[0].data.subarray(8, 12).toString()).toBe('WEBP');
    expect(written[0].data.length).toBe(output.output_size);

    const { context: jobContext } = buildContext({ propsValue: { job_id: output.job_id, download_result: false } });
    const job = await getJobAction.run(jobContext);

    expect(job).toMatchObject({ job_id: output.job_id, status: 'completed', saved_bytes: output.saved_bytes });
  }, 120000);

  test('compresses an uploaded file', async () => {
    const source = Buffer.from(await (await fetch(SAMPLE_URL)).arrayBuffer());
    const { context, written } = buildContext({
      propsValue: {
        source: 'file',
        input: { file: new ApFile('upload.png', source, 'png') },
        level: 'ultra',
        wait_for_result: true,
        download_result: true,
      },
    });

    const output = await compressFileAction.run(context);

    expect(output).toMatchObject({ status: 'completed', input_name: 'upload.png', input_size: source.length, output_format: 'png' });
    expect(output.output_size).toBeLessThan(source.length);
    expect(written[0].fileName).toBe('upload.png');
  }, 120000);

  test('starts a job without waiting', async () => {
    const { context } = buildContext({
      propsValue: { source: 'url', input: { url: SAMPLE_URL }, wait_for_result: false },
    });

    const output = await compressFileAction.run(context);

    expect(output).toMatchObject({ status: 'enqueued', file: null });
  }, 60000);

  test('shows the reason when the API refuses the request', async () => {
    const { context } = buildContext({
      propsValue: { source: 'url', input: { url: SAMPLE_URL }, wait_for_result: true, extra: { image: { resize: { width: -5 } } } },
    });

    await expect(compressFileAction.run(context)).rejects.toThrow(/width/i);
  }, 60000);
});
