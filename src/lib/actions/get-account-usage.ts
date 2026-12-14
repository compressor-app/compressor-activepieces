import { createAction } from '@activepieces/pieces-framework';
import { compressorAuth } from '../auth';
import { compressorClient } from '../common/client';

export const getAccountUsageAction = createAction({
  auth: compressorAuth,
  name: 'get_account_usage',
  classification: 'READ',
  displayName: 'Get Account Usage',
  description: 'Read how much of your Compressor quota is used and how much is left.',
  audience: 'both',
  aiMetadata: {
    description:
      'Read the quota of the connected Compressor account in bytes (limit, used, remaining), the largest file the plan accepts and the name of the API key. Use it to check that there is room before compressing large files. Changes nothing and is safe to retry.',
    idempotent: true,
  },
  props: {},
  async run(context) {
    const { account, key, quota } = await compressorClient.getAccount({
      apiKey: context.auth.secret_text,
    });

    return {
      account_id: account.id,
      api_key_name: key.name,
      api_key_prefix: key.prefix,
      max_file_size: account.max_file_size,
      quota_limit: quota?.limit ?? null,
      quota_used: quota?.used ?? null,
      quota_remaining: quota?.remaining ?? null,
      quota_period: quota?.period ?? null,
      quota_resets_at: quota?.resets_at ? new Date(quota.resets_at * 1000).toISOString() : null,
    };
  },
});
