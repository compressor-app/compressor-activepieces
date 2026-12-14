import { createAction, Property } from '@activepieces/pieces-framework';
import { compressorAuth } from '../auth';
import { compressorClient } from '../common/client';
import { compressorResult } from '../common/result';

export const getJobAction = createAction({
  auth: compressorAuth,
  name: 'get_job',
  classification: 'READ',
  displayName: 'Get Job',
  description: 'Read the status and result of a compression job.',
  audience: 'both',
  aiMetadata: {
    description:
      'Read one Compressor job by its ID: its status (enqueued, processing, completed or failed), the download link of the processed file and the bytes saved. Use it after Compress File was started without waiting; it does not start a job. Safe to retry.',
    idempotent: true,
  },
  props: {
    job_id: Property.ShortText({
      displayName: 'Job ID',
      description:
        'The Job ID returned by Compress File when it does not wait for the result, or received by the Job Finished trigger.',
      required: true,
    }),
    download_result: Property.Checkbox({
      displayName: 'Download the Processed File',
      description:
        'Makes the processed file available to the next steps when the job is completed. Download links work for 2 hours.',
      required: false,
      defaultValue: false,
    }),
  },
  async run(context) {
    const id = context.propsValue.job_id.trim();

    if (id === '') {
      throw new Error('The job ID is empty');
    }

    const job = await compressorClient.getJob({ apiKey: context.auth.secret_text, id });

    return compressorResult.present({
      job,
      files: context.files,
      download: context.propsValue.download_result === true,
    });
  },
});
