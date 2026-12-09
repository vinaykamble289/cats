/**
 * Runs the serverless handler as a plain Node server, to try the Vercel setup locally:
 *   npm run dev:serverless        (API on http://localhost:4000)
 */
import { createServer } from 'node:http';

// Must be set before the services load: their DB handles are created at import time.
process.env.SERVERLESS ??= 'true';
const { default: handler } = await import('./handler.js');

const port = Number(process.env.GATEWAY_PORT || process.env.PORT || 4000);
createServer((req, res) => void handler(req, res)).listen(port, () => console.log(`Serverless handler listening on http://localhost:${port}`));
