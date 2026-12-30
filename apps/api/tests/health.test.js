const request = require('supertest');
const { createApp } = require('../app/app');
const app = createApp();
test('health ok', async () => {
  const r = await request(app).get('/health');
  expect(r.status).toBe(200);
});
test('unknown route -> 404 envelope', async () => {
  const r = await request(app).get('/nope');
  expect(r.status).toBe(404);
  expect(r.body.success).toBe(false);
});
test('malformed json -> 400, no stack', async () => {
  const r = await request(app)
    .post('/api/v1/x')
    .set('Content-Type', 'application/json')
    .send('{bad');
  expect(r.status).toBe(400);
  expect(JSON.stringify(r.body)).not.toMatch(/at .*\.js/);
});
