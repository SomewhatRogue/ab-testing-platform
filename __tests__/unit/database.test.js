import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import Database from '../../server/db/database.js';
import fs from 'fs';

const TEST_DB_PATH = './data/test.db';

describe('Database Schema & Models', () => {
  let db;

  beforeEach(() => {
    // Clean up test database
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH);
    }
    db = new Database(TEST_DB_PATH);
    db.initialize();
  });

  afterAll(() => {
    if (db) {
      db.close();
    }
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH);
    }
  });

  describe('Tests Table', () => {
    it('should create a test with required fields', () => {
      const test = db.createTest({
        name: 'Homepage CTA Test',
        hypothesis: 'Changing button color to green will increase conversions',
        status: 'draft',
        created_by: 'user-123'
      });

      expect(test).toBeDefined();
      expect(test.id).toBeDefined();
      expect(test.name).toBe('Homepage CTA Test');
      expect(test.status).toBe('draft');
      expect(test.created_at).toBeDefined();
      expect(test.deleted_at).toBeNull();
    });

    it('should retrieve a test by ID', () => {
      const created = db.createTest({
        name: 'Test A',
        hypothesis: 'Hypothesis A',
        status: 'draft',
        created_by: 'user-123'
      });

      const retrieved = db.getTest(created.id);
      expect(retrieved).toBeDefined();
      expect(retrieved.id).toBe(created.id);
      expect(retrieved.name).toBe('Test A');
    });

    it('should update test fields', () => {
      const test = db.createTest({
        name: 'Original Name',
        hypothesis: 'Original Hypothesis',
        status: 'draft',
        created_by: 'user-123'
      });

      const updated = db.updateTest(test.id, {
        name: 'Updated Name',
        status: 'running'
      });

      expect(updated.name).toBe('Updated Name');
      expect(updated.status).toBe('running');
      expect(updated.updated_at).toBeDefined();
    });

    it('should soft delete a test', () => {
      const test = db.createTest({
        name: 'Test to Delete',
        hypothesis: 'Hypothesis',
        status: 'draft',
        created_by: 'user-123'
      });

      db.deleteTest(test.id);
      const deleted = db.getTest(test.id);

      expect(deleted).toBeNull(); // Soft deleted, should not appear in normal queries
    });

    it('should list all active tests', () => {
      db.createTest({ name: 'Test 1', hypothesis: 'H1', status: 'draft', created_by: 'user-123' });
      db.createTest({ name: 'Test 2', hypothesis: 'H2', status: 'running', created_by: 'user-123' });
      const test3 = db.createTest({ name: 'Test 3', hypothesis: 'H3', status: 'draft', created_by: 'user-123' });

      db.deleteTest(test3.id); // Soft delete one

      const tests = db.listTests();
      expect(tests).toHaveLength(2);
    });
  });

  describe('Variants Table', () => {
    it('should create variants for a test', () => {
      const test = db.createTest({
        name: 'Test',
        hypothesis: 'Hypothesis',
        status: 'draft',
        created_by: 'user-123'
      });

      const controlVariant = db.createVariant({
        test_id: test.id,
        name: 'Control',
        is_control: true,
        traffic_allocation: 0.5
      });

      const treatmentVariant = db.createVariant({
        test_id: test.id,
        name: 'Treatment A',
        is_control: false,
        traffic_allocation: 0.5
      });

      expect(controlVariant).toBeDefined();
      expect(controlVariant.is_control).toBe(true);
      expect(treatmentVariant.is_control).toBe(false);
    });

    it('should retrieve variants for a test', () => {
      const test = db.createTest({
        name: 'Test',
        hypothesis: 'Hypothesis',
        status: 'draft',
        created_by: 'user-123'
      });

      db.createVariant({ test_id: test.id, name: 'Control', is_control: true, traffic_allocation: 0.33 });
      db.createVariant({ test_id: test.id, name: 'Variant A', is_control: false, traffic_allocation: 0.33 });
      db.createVariant({ test_id: test.id, name: 'Variant B', is_control: false, traffic_allocation: 0.34 });

      const variants = db.getVariantsByTestId(test.id);
      expect(variants).toHaveLength(3);
      expect(variants[0].name).toBe('Control');
    });

    it('should validate traffic allocation sums to 1.0', () => {
      const test = db.createTest({
        name: 'Test',
        hypothesis: 'Hypothesis',
        status: 'draft',
        created_by: 'user-123'
      });

      db.createVariant({ test_id: test.id, name: 'Control', is_control: true, traffic_allocation: 0.5 });
      db.createVariant({ test_id: test.id, name: 'Treatment', is_control: false, traffic_allocation: 0.5 });

      const variants = db.getVariantsByTestId(test.id);
      const totalAllocation = variants.reduce((sum, v) => sum + v.traffic_allocation, 0);

      expect(totalAllocation).toBeCloseTo(1.0, 2);
    });
  });

  describe('Success Metrics Table', () => {
    it('should create success metrics for a test', () => {
      const test = db.createTest({
        name: 'Test',
        hypothesis: 'Hypothesis',
        status: 'draft',
        created_by: 'user-123'
      });

      const metric = db.createMetric({
        test_id: test.id,
        event_name: 'button_clicked',
        metric_type: 'primary',
        goal_type: 'increase'
      });

      expect(metric).toBeDefined();
      expect(metric.event_name).toBe('button_clicked');
      expect(metric.metric_type).toBe('primary');
    });

    it('should retrieve metrics for a test', () => {
      const test = db.createTest({
        name: 'Test',
        hypothesis: 'Hypothesis',
        status: 'draft',
        created_by: 'user-123'
      });

      db.createMetric({ test_id: test.id, event_name: 'signup', metric_type: 'primary', goal_type: 'increase' });
      db.createMetric({ test_id: test.id, event_name: 'page_load_time', metric_type: 'secondary', goal_type: 'decrease' });

      const metrics = db.getMetricsByTestId(test.id);
      expect(metrics).toHaveLength(2);
      expect(metrics[0].metric_type).toBe('primary');
    });
  });

  describe('Assignments Table', () => {
    it('should record user variant assignments', () => {
      const test = db.createTest({
        name: 'Test',
        hypothesis: 'Hypothesis',
        status: 'running',
        created_by: 'user-123'
      });

      const variant = db.createVariant({
        test_id: test.id,
        name: 'Control',
        is_control: true,
        traffic_allocation: 1.0
      });

      const assignment = db.createAssignment({
        test_id: test.id,
        variant_id: variant.id,
        user_id: 'user-abc-123',
        assigned_at: new Date().toISOString()
      });

      expect(assignment).toBeDefined();
      expect(assignment.user_id).toBe('user-abc-123');
      expect(assignment.variant_id).toBe(variant.id);
    });

    it('should retrieve assignment for a user and test', () => {
      const test = db.createTest({
        name: 'Test',
        hypothesis: 'Hypothesis',
        status: 'running',
        created_by: 'user-123'
      });

      const variant = db.createVariant({
        test_id: test.id,
        name: 'Control',
        is_control: true,
        traffic_allocation: 1.0
      });

      db.createAssignment({
        test_id: test.id,
        variant_id: variant.id,
        user_id: 'user-xyz',
        assigned_at: new Date().toISOString()
      });

      const assignment = db.getAssignment(test.id, 'user-xyz');
      expect(assignment).toBeDefined();
      expect(assignment.user_id).toBe('user-xyz');
    });

    it('should prevent duplicate assignments for same user-test combination', () => {
      const test = db.createTest({
        name: 'Test',
        hypothesis: 'Hypothesis',
        status: 'running',
        created_by: 'user-123'
      });

      const variant = db.createVariant({
        test_id: test.id,
        name: 'Control',
        is_control: true,
        traffic_allocation: 1.0
      });

      db.createAssignment({
        test_id: test.id,
        variant_id: variant.id,
        user_id: 'user-duplicate',
        assigned_at: new Date().toISOString()
      });

      // Attempt duplicate assignment
      expect(() => {
        db.createAssignment({
          test_id: test.id,
          variant_id: variant.id,
          user_id: 'user-duplicate',
          assigned_at: new Date().toISOString()
        });
      }).toThrow();
    });
  });

  describe('Audit Log Table', () => {
    it('should log create operations', () => {
      const test = db.createTest({
        name: 'Test',
        hypothesis: 'Hypothesis',
        status: 'draft',
        created_by: 'user-123'
      });

      const logs = db.getAuditLogs(test.id);
      expect(logs.length).toBeGreaterThan(0);

      const createLog = logs.find(log => log.action === 'CREATE');
      expect(createLog).toBeDefined();
      expect(createLog.entity_type).toBe('test');
    });

    it('should log update operations with before/after state', () => {
      const test = db.createTest({
        name: 'Original',
        hypothesis: 'Hypothesis',
        status: 'draft',
        created_by: 'user-123'
      });

      db.updateTest(test.id, { name: 'Updated', status: 'running' });

      const logs = db.getAuditLogs(test.id);
      const updateLog = logs.find(log => log.action === 'UPDATE');

      expect(updateLog).toBeDefined();
      expect(updateLog.before_state).toBeDefined();
      expect(updateLog.after_state).toBeDefined();
    });

    it('should make audit log immutable (append-only)', () => {
      const test = db.createTest({
        name: 'Test',
        hypothesis: 'Hypothesis',
        status: 'draft',
        created_by: 'user-123'
      });

      const logs = db.getAuditLogs(test.id);
      const logId = logs[0].id;

      // Attempt to delete or update audit log should fail
      expect(() => {
        db.deleteAuditLog(logId);
      }).toThrow();
    });

    it('should include user_id and timestamp in audit logs', () => {
      const test = db.createTest({
        name: 'Test',
        hypothesis: 'Hypothesis',
        status: 'draft',
        created_by: 'user-123'
      });

      const logs = db.getAuditLogs(test.id);
      expect(logs[0].user_id).toBe('user-123');
      expect(logs[0].created_at).toBeDefined();
    });
  });
});
