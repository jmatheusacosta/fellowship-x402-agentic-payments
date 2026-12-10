import { handle } from '@hono/aws-lambda';
import { criarApp } from './app.js';
import { lerConfig } from './config.js';

const app = criarApp({ config: lerConfig() });

export const handler = handle(app);
