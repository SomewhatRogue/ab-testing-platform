import { describe, it, expect, beforeAll, afterAll, beforeEach } from '@jest/globals';
import request from 'supertest';
import app from '../../server/app.js';
import Database from '../../server/db/database.js';
import fs from 'fs';

const TEST_DB_PATH = './data/test-creation.db';

describe('Test Creation API (REQ-001, REQ-002, REQ-003)', () => {
  let db;

  beforeAll(() => {
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH);
    }
    db = new Database(TEST_DB_PATH);
    db.initialize();
    app.locals.db = db;
  });

  afterAll(() => {
    db.close();
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH);
    }
  });

  beforeEach(() => {
    db.db.exec('DELETE FROM variants');
    db.db.exec('DELETE FROM success_metrics');
    db.db.exec('DELETE FROM tests');
  });

  describe('REQ-001: Test Creation with Hypothesis and Variants', () => {
    it('should create test with hypothesis and variant names', async () => {
      const response = await request(app)
        .post('/api/tests')
        .send({
          name: 'Homepage CTA Test',
          hypothesis: 'Changing button color to green will increase conversions by 10%',
          status: 'draft',
          created_by: 'user-123',
          variants: [
            { name: 'Control', is_control: true },
            { name: 'Green Button', is_control: false }
          ]
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.test.name).toBe('Homepage CTA Test');
      expect(response.body.test.hypothesis).toContain('green');
    });

    it('should enforce hypothesis max length of 500 chars', async () => {
      const longHypothesis = 'A'.repeat(501);

      await request(app)
        .post('/api/tests')
        .send({
          name: 'Test',
          hypothesis: longHypothesis,
          status: 'draft',
          created_by: 'user-123'
        })
        .expect(400);
    });

    it('should support 2-5 variants (Control + 1-4 treatments)', async () => {
      const response = await request(app)
        .post('/api/tests')
        .send({
          name: 'Multi-variant Test',
          hypothesis: 'Testing multiple treatments',
          status: 'draft',
          created_by: 'user-123',
          variants: [
            { name: 'Control', is_control: true },
            { name: 'Variant A', is_control: false },
            { name: 'Variant B', is_control: false },
            { name: 'Variant C', is_control: false }
          ]
        })
        .expect(201);

      const testId = response.body.test.id;
      const variants = db.getVariantsByTestId(testId);
      expect(variants).toHaveLength(4);
    });

    it('should reject tests with <2 variants', async () => {
      await request(app)
        .post('/api/tests')
        .send({
          name: 'Invalid Test',
          hypothesis: 'Testing',
          status: 'draft',
          created_by: 'user-123',
          variants: [
            { name: 'Control', is_control: true }
          ]
        })
        .expect(400);
    });

    it('should reject tests with >5 variants', async () => {
      await request(app)
        .post('/api/tests')
        .send({
          name: 'Too Many Variants',
          hypothesis: 'Testing',
          status: 'draft',
          created_by: 'user-123',
          variants: [
            { name: 'Control', is_control: true },
            { name: 'V1', is_control: false },
            { name: 'V2', is_control: false },
            { name: 'V3', is_control: false },
            { name: 'V4', is_control: false },
            { name: 'V5', is_control: false }
          ]
        })
        .expect(400);
    });

    it('should validate all required fields before saving', async () => {
      await request(app)
        .post('/api/tests')
        .send({
          name: '',
          hypothesis: 'Testing'
        })
        .expect(400);
    });
  });

  describe('REQ-002: Success Metrics Configuration', () => {
    it('should allow selection of 1 primary metric', async () => {
      const response = await request(app)
        .post('/api/tests')
        .send({
          name: 'Test with Metric',
          hypothesis: 'Testing metrics',
          status: 'draft',
          created_by: 'user-123',
          variants: [
            { name: 'Control', is_control: true },
            { name: 'Treatment', is_control: false }
          ],
          metrics: [
            { event_name: 'signup', metric_type: 'primary', goal_type: 'increase' }
          ]
        })
        .expect(201);

      const testId = response.body.test.id;
      const metrics = db.getMetricsByTestId(testId);
      expect(metrics).toHaveLength(1);
      expect(metrics[0].metric_type).toBe('primary');
    });

    it('should allow 0-3 secondary metrics', async () => {
      const response = await request(app)
        .post('/api/tests')
        .send({
          name: 'Test with Multiple Metrics',
          hypothesis: 'Testing',
          status: 'draft',
          created_by: 'user-123',
          variants: [
            { name: 'Control', is_control: true },
            { name: 'Treatment', is_control: false }
          ],
          metrics: [
            { event_name: 'signup', metric_type: 'primary', goal_type: 'increase' },
            { event_name: 'page_load_time', metric_type: 'secondary', goal_type: 'decrease' },
            { event_name: 'bounce_rate', metric_type: 'secondary', goal_type: 'decrease' }
          ]
        })
        .expect(201);

      const testId = response.body.test.id;
      const metrics = db.getMetricsByTestId(testId);
      expect(metrics).toHaveLength(3);

      const primaryMetrics = metrics.filter(m => m.metric_type === 'primary');
      const secondaryMetrics = metrics.filter(m => m.metric_type === 'secondary');

      expect(primaryMetrics).toHaveLength(1);
      expect(secondaryMetrics).toHaveLength(2);
    });

    it('should specify goal type per metric', async () => {
      const response = await request(app)
        .post('/api/tests')
        .send({
          name: 'Test',
          hypothesis: 'Testing',
          status: 'draft',
          created_by: 'user-123',
          variants: [
            { name: 'Control', is_control: true },
            { name: 'Treatment', is_control: false }
          ],
          metrics: [
            { event_name: 'signup', metric_type: 'primary', goal_type: 'increase' },
            { event_name: 'load_time', metric_type: 'secondary', goal_type: 'decrease' }
          ]
        })
        .expect(201);

      const testId = response.body.test.id;
      const metrics = db.getMetricsByTestId(testId);

      expect(metrics[0].goal_type).toBe('increase');
      expect(metrics[1].goal_type).toBe('decrease');
    });
  });

  describe('REQ-003: Traffic Allocation Configuration', () => {
    it('should set allocation percentages that sum to 100%', async () => {
      const response = await request(app)
        .post('/api/tests')
        .send({
          name: 'Test',
          hypothesis: 'Testing',
          status: 'draft',
          created_by: 'user-123',
          variants: [
            { name: 'Control', is_control: true, traffic_allocation: 0.5 },
            { name: 'Treatment', is_control: false, traffic_allocation: 0.5 }
          ]
        })
        .expect(201);

      const testId = response.body.test.id;
      const variants = db.getVariantsByTestId(testId);

      const totalAllocation = variants.reduce((sum, v) => sum + v.traffic_allocation, 0);
      expect(totalAllocation).toBeCloseTo(1.0, 2);
    });

    it('should default to equal allocation when not specified', async () => {
      const response = await request(app)
        .post('/api/tests')
        .send({
          name: 'Test',
          hypothesis: 'Testing',
          status: 'draft',
          created_by: 'user-123',
          variants: [
            { name: 'Control', is_control: true },
            { name: 'Treatment A', is_control: false },
            { name: 'Treatment B', is_control: false }
          ]
        })
        .expect(201);

      const testId = response.body.test.id;
      const variants = db.getVariantsByTestId(testId);

      // Should be roughly 33.33% each
      expect(variants[0].traffic_allocation).toBeCloseTo(0.333, 2);
      expect(variants[1].traffic_allocation).toBeCloseTo(0.333, 2);
      expect(variants[2].traffic_allocation).toBeCloseTo(0.334, 2);
    });

    it('should validate allocation sums to 100% (±1% tolerance)', async () => {
      // Invalid: sums to 120%
      await request(app)
        .post('/api/tests')
        .send({
          name: 'Test',
          hypothesis: 'Testing',
          status: 'draft',
          created_by: 'user-123',
          variants: [
            { name: 'Control', is_control: true, traffic_allocation: 0.6 },
            { name: 'Treatment', is_control: false, traffic_allocation: 0.6 }
          ]
        })
        .expect(400);

      // Valid: within 1% tolerance
      await request(app)
        .post('/api/tests')
        .send({
          name: 'Test',
          hypothesis: 'Testing',
          status: 'draft',
          created_by: 'user-123',
          variants: [
            { name: 'Control', is_control: true, traffic_allocation: 0.495 },
            { name: 'Treatment', is_control: false, traffic_allocation: 0.505 }
          ]
        })
        .expect(201);
    });
  });

  describe('Complete Test Creation Workflow', () => {
    it('should create complete test with all configuration', async () => {
      const response = await request(app)
        .post('/api/tests')
        .send({
          name: 'Complete Homepage Test',
          hypothesis: 'New hero image will increase signups by 15%',
          status: 'draft',
          created_by: 'user-pm-123',
          variants: [
            { name: 'Control', is_control: true, traffic_allocation: 0.5 },
            { name: 'New Hero Image', is_control: false, traffic_allocation: 0.5 }
          ],
          metrics: [
            { event_name: 'signup_completed', metric_type: 'primary', goal_type: 'increase' },
            { event_name: 'page_load_time', metric_type: 'secondary', goal_type: 'decrease' }
          ]
        })
        .expect(201);

      const testId = response.body.test.id;

      // Verify test created
      const test = db.getTest(testId);
      expect(test).toBeDefined();
      expect(test.name).toBe('Complete Homepage Test');

      // Verify variants created
      const variants = db.getVariantsByTestId(testId);
      expect(variants).toHaveLength(2);

      // Verify metrics created
      const metrics = db.getMetricsByTestId(testId);
      expect(metrics).toHaveLength(2);

      // Verify audit log created
      const logs = db.getAuditLogs(testId);
      expect(logs.length).toBeGreaterThan(0);
    });
  });
});
