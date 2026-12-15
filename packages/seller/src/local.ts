import { serve } from '@hono/node-server';
import { criarApp } from './app.js';
import { lerConfig } from './config.js';

const config = lerConfig();
const app = criarApp({ config });

serve({ fetch: app.fetch, port: config.porta }, (info) => {
  console.log(
    JSON.stringify({
      evento: 'seller_iniciado',
      porta: info.port,
      rede: config.rede,
    }),
  );
});
