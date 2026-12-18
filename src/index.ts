import 'module-alias/register';
import https from 'https';
import http from 'http';
import fs from 'fs';
import path from 'path';
import server from '@/server';

const port: number = Number(process.env.PORT) || 8080;
const httpsPort: number = Number(process.env.HTTPS_PORT) || 443;
const certDir = path.resolve(process.cwd(), '.cert');
const keyPath = process.env.HTTPS_KEY || path.join(certDir, 'layar-local.key');
const certPath = process.env.HTTPS_CERT || path.join(certDir, 'layar-local.crt');

const httpServer = http.createServer(server);
httpServer.listen(port, () => {
    console.log(`[${port}] server running`);
});

if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
    const httpsServer = https.createServer({ key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) }, server);
    httpsServer.listen(httpsPort, () => console.log(`[${httpsPort}] HTTPS server running`));
}
