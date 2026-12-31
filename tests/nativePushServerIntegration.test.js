'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const server = readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

test('native FCM devices register through the authenticated push routes', () => {
  assert.match(server, /app\.post\('\/push\/native\/register'/);
  assert.match(server, /app\.delete\('\/push\/native\/register'/);
  assert.match(server, /`fcm:\$\{token\}`/);
  assert.match(server, /p256dh: 'fcm'/);
});

test('push fanout keeps Web Push and private FCM device rows separate', () => {
  assert.match(server, /endpoint\.startsWith\('fcm:'\)/);
  assert.match(server, /nativePush\.sendToToken\(token, title, body, data\)/);
  assert.doesNotMatch(server, /nativePush\.send\(title, body, data\)/);
  assert.match(server, /Web Push 失败/);
  assert.match(server, /FCM 原生推送失败/);
});


test('latest signed Android APK downloads through a public binary proxy before auth middleware', () => {
  const route = "app.get('/download/OurHome-latest.apk'";
  const routeIndex = server.indexOf(route);
  assert.ok(routeIndex >= 0, 'public APK download route exists');
  assert.ok(routeIndex < server.indexOf('app.use(express.json())'), 'download route is registered before protected API middleware');
  assert.ok(server.includes('releases/latest/download/OurHome-latest.apk'));
  assert.ok(server.includes("redirect: 'follow'"));
  assert.ok(server.includes('Readable.fromWeb(upstream.body)'));
  assert.ok(server.includes('application/vnd.android.package-archive'));
  assert.ok(server.includes('attachment; filename="OurHome-latest.apk"'));
  assert.ok(server.includes('APK download source did not return a binary file'));
});
