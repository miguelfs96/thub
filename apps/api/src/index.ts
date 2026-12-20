import { buildApp } from './app.js';

const PORT = Number(process.env.PORT_API ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';

async function start() {
  const app = await buildApp({ logger: true });
  try {
    await app.listen({ port: PORT, host: HOST });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

start();
