import { PieceAuth } from '@activepieces/pieces-framework';
import { compressorClient } from './common/client';

export const compressorAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `To get your API key:
1. Sign in at [app.compressor.app](https://app.compressor.app), or create a free account (200 MB included, with API access).
2. Open **API Keys**.
3. Create a key and paste it here.`,
  required: true,
  validate: async ({ auth }) => {
    try {
      await compressorClient.getAccount({ apiKey: auth });

      return { valid: true };
    } catch {
      return {
        valid: false,
        error: 'Compressor did not accept this API key. Copy it again from the API Keys page.',
      };
    }
  },
  getConnectionIdentifier: async ({ auth }) => {
    try {
      const account = await compressorClient.getAccount({ apiKey: auth });

      return `${account.key.name} (${account.key.prefix}…)`;
    } catch {
      return undefined;
    }
  },
});
