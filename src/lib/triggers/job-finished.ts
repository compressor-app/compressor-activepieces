import { createTrigger, Property, StoreScope, TriggerStrategy } from '@activepieces/pieces-framework';
import { compressorAuth } from '../auth';
import { compressorClient, Job } from '../common/client';
import { compressorOptions } from '../common/options';

export const jobFinishedTrigger = createTrigger({
  auth: compressorAuth,
  name: 'job_finished',
  classification: 'READ',
  displayName: 'Job Finished',
  description: 'Triggers when a compression job that was given this flow’s webhook URL is finished.',
  aiMetadata: {
    description:
      'Fires when a Compressor job that was started with this flow’s webhook URL completes or fails. Carries the job ID, status, download link of the processed file and the bytes saved. Only jobs that were sent this URL arrive here.',
  },
  type: TriggerStrategy.WEBHOOK,
  props: {
    instructions: Property.MarkDown({
      value: `Compressor sends a result to the address given with each job. To receive results here:

1. Copy this URL:
\`\`\`text
{{webhookUrl}}
\`\`\`
2. Paste it into **Send the Result To (Webhook URL)** of a Compress File step, or send it as \`webhook.url\` when you call the Compressor API yourself.
3. Publish this flow.`,
    }),
    events: Property.StaticDropdown({
      displayName: 'Trigger On',
      description: 'Which results start the flow.',
      required: true,
      defaultValue: 'any',
      options: {
        options: [
          { label: 'Completed and failed jobs', value: 'any' },
          { label: 'Completed jobs only', value: 'completed' },
          { label: 'Failed jobs only', value: 'failed' },
        ],
      },
    }),
  },
  sampleData: {
    job_id: '38a8bb5e-7b50-4a22-a0a6-b9602fccb225',
    status: 'completed',
    download_url:
      'https://api.compressor.app/d/1765712100/38a8bb5e-7b50-4a22-a0a6-b9602fccb225/input.mp4',
    input_name: 'input.mp4',
    input_type: 'video',
    input_format: 'mp4',
    input_size: 84510234,
    output_name: 'input.mp4',
    output_format: 'mp4',
    output_mime: 'video/mp4',
    output_size: 31244109,
    saved_bytes: 53266125,
    saved_percent: 63,
    error_code: null,
    error_message: null,
  },
  async onEnable() {
    return;
  },
  async onDisable() {
    return;
  },
  async run(context) {
    const body = context.payload.body;
    const id = compressorOptions.isObject(body) ? body['id'] : undefined;

    if (typeof id !== 'string' || id === '') {
      return [];
    }

    const job = await readJob({ apiKey: context.auth.secret_text, id });
    const wanted = context.propsValue.events;

    if (!job || !compressorClient.isFinished({ job }) || (wanted !== 'any' && wanted !== job.status)) {
      return [];
    }

    const delivery = context.payload.headers['compressor-delivery'];

    if (typeof delivery === 'string' && delivery !== '') {
      const seen = (await context.store.get<string[]>(DELIVERIES_KEY, StoreScope.FLOW)) ?? [];

      if (seen.includes(delivery)) {
        return [];
      }

      await context.store.put(DELIVERIES_KEY, [...seen, delivery].slice(-REMEMBERED), StoreScope.FLOW);
    }

    return [compressorClient.flatten({ job })];
  },
});

async function readJob({ apiKey, id }: { apiKey: string; id: string }): Promise<Job | null> {
  try {
    return await compressorClient.getJob({ apiKey, id });
  } catch {
    return null;
  }
}

const DELIVERIES_KEY = 'compressor_deliveries';

const REMEMBERED = 200;
