import { describe, it, expect, beforeAll, afterAll, beforeEach } from '@jest/globals';
import request from 'supertest';
import app from '../../server/app.js';
import Database from '../../server/db/database.js';
import fs from 'fs';

const TEST_DB_PATH = './data/audit-test.db';

describe('Audit Trail API', () => {
  let db;

  beforeAll(() => {
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH);
    }
    db = new Database(TEST_DB_PATH);
    db.initialize();

    // Set database on app for testing
    app.locals.db = db;
  });

  afterAll(() => {
    db.close();
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH);
    }
  });

  beforeEach(() => {
    // Clean up before each test
    db.db.exec('DELETE FROM audit_logs');
    db.db.exec('DELETE FROM tests');
  });

  describe('GET /api/audit-logs/:testId', () => {
    it('should retrieve audit logs for a specific test', async () => {
      const test = db.createTest({
        name: 'Test with Audit',
        hypothesis: 'Testing audit trail',
        status: 'draft',
        created_by: 'user-123'
      });

      db.updateTest(test.id, { status: 'running' });

      const response = await request(app)
        .get(`/api/audit-logs/${test.id}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.logs)).toBe(true);
      expect(response.body.logs.length).toBeGreaterThan(0);
    });

    it('should return logs in chronological order (newest first)', async () => {
      const test = db.createTest({
        name: 'Test',
        hypothesis: 'Hypothesis',
        status: 'draft',
        created_by: 'user-123'
      });

      db.updateTest(test.id, { name: 'Updated Name' });
      db.updateTest(test.id, { status: 'running' });

      const response = await request(app)
        .get(`/api/audit-logs/${test.id}`)
        .expect(200);

      const logs = response.body.logs;
      expect(logs[0].action).toBe('UPDATE'); // Most recent
      expect(logs[logs.length - 1].action).toBe('CREATE'); // Oldest
    });

    it('should include before and after state for updates', async () => {
      const test = db.createTest({
        name: 'Original',
        hypothesis: 'Hypothesis',
        status: 'draft',
        created_by: 'user-123'
      });

      db.updateTest(test.id, { name: 'Updated' });

      const response = await request(app)
        .get(`/api/audit-logs/${test.id}`)
        .expect(200);

      const updateLog = response.body.logs.find(log => log.action === 'UPDATE');
      expect(updateLog.before_state).toBeDefined();
      expect(updateLog.after_state).toBeDefined();

      const beforeState = JSON.parse(updateLog.before_state);
      const afterState = JSON.parse(updateLog.after_state);

      expect(beforeState.name).toBe('Original');
      expect(afterState.name).toBe('Updated');
    });

    it('should filter logs by action type', async () => {
      const test = db.createTest({
        name: 'Test',
        hypothesis: 'Hypothesis',
        status: 'draft',
        created_by: 'user-123'
      });

      db.updateTest(test.id, { status: 'running' });

      const response = await request(app)
        .get(`/api/audit-logs/${test.id}?action=UPDATE`)
        .expect(200);

      expect(response.body.logs.every(log => log.action === 'UPDATE')).toBe(true);
    });

    it('should filter logs by user', async () => {
      const test = db.createTest({
        name: 'Test',
        hypothesis: 'Hypothesis',
        status: 'draft',
        created_by: 'user-123'
      });

      const response = await request(app)
        .get(`/api/audit-logs/${test.id}?user_id=user-123`)
        .expect(200);

      expect(response.body.logs.every(log => log.user_id === 'user-123')).toBe(true);
    });

    it('should return empty array for non-existent test', async () => {
      const response = await request(app)
        .get('/api/audit-logs/99999')
        .expect(200);

      expect(response.body.logs).toEqual([]);
    });
  });

  describe('Audit Middleware', () => {
    it('should automatically log test creation via API', async () => {
      const response = await request(app)
        .post('/api/tests')
        .send({
          name: 'API Created Test',
          hypothesis: 'Testing audit middleware',
          status: 'draft',
          created_by: 'user-api'
        })
        .expect(201);

      const testId = response.body.test.id;

      const auditResponse = await request(app)
        .get(`/api/audit-logs/${testId}`)
        .expect(200);

      const createLog = auditResponse.body.logs.find(log => log.action === 'CREATE');
      expect(createLog).toBeDefined();
      expect(createLog.user_id).toBe('user-api');
    });

    it('should automatically log test updates via API', async () => {
      const createResponse = await request(app)
        .post('/api/tests')
        .send({
          name: 'Test to Update',
          hypothesis: 'Hypothesis',
          status: 'draft',
          created_by: 'user-api'
        })
        .expect(201);

      const testId = createResponse.body.test.id;

      await request(app)
        .patch(`/api/tests/${testId}`)
        .send({
          status: 'running'
        })
        .expect(200);

      const auditResponse = await request(app)
        .get(`/api/audit-logs/${testId}`)
        .expect(200);

      const updateLog = auditResponse.body.logs.find(log => log.action === 'UPDATE');
      expect(updateLog).toBeDefined();
    });
  });

  describe('Immutability', () => {
    it('should not allow deletion of audit logs', async () => {
      const test = db.createTest({
        name: 'Test',
        hypothesis: 'Hypothesis',
        status: 'draft',
        created_by: 'user-123'
      });

      const logs = db.getAuditLogs(test.id);
      const logId = logs[0].id;

      await request(app)
        .delete(`/api/audit-logs/${logId}`)
        .expect(403);
    });

    it('should not allow modification of audit logs', async () => {
      const test = db.createTest({
        name: 'Test',
        hypothesis: 'Hypothesis',
        status: 'draft',
        created_by: 'user-123'
      });

      const logs = db.getAuditLogs(test.id);
      const logId = logs[0].id;

      await request(app)
        .patch(`/api/audit-logs/${logId}`)
        .send({ action: 'TAMPERED' })
        .expect(403);
    });
  });
});
