import { parentPort, workerData } from 'node:worker_threads';
const { importPublicKey, verifyToken } = await import(`data:text/javascript;base64,${Buffer.from(workerData.source).toString('base64')}`);
const claims = await verifyToken(workerData.token, await importPublicKey(workerData.publicKey), {
  installId: workerData.installId, now: workerData.now,
});
parentPort.postMessage(claims);
parentPort.close();
