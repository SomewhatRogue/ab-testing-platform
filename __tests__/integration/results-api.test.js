/**
 * Integration tests for Results API
 * Phase 1.3.4: Conversion Event Collection & Results API
 * Tests GET /api/tests/:id/results endpoint
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import Database from '../../server/db/database.js';
import testsRouter from '../../server/routes/tests.js';
import PostHogQueryService from '../../server/services/posthog-query.js';
import ConversionAggregator from '../../server/services/conversion-aggregator.js';
import AssignmentService from '../../server/services/assignment.js';

describe('GET /api/tests/:id/results', () => {
  let app;
  let db;
  let testId;
  let mockPostHogClient;

  beforeAll(() => {
    db = new Database(':memory:');
    db.initialize();
  });

  afterAll(() => {
    db.close();
  });

  beforeEach(() => {
    // Clear database
    db.db.exec('DELETE FROM assignments');
    db.db.exec('DELETE FROM success_metrics');
    db.db.exec('DELETE FROM variants');
    db.db.exec('DELETE FROM tests');

    // Mock PostHog client
    mockPostHogClient = {
      query: jest.fn().mockResolvedValue({ results: [] })
    };

    // Create Express app
    app = express();
    app.use(express.json());
    app.locals.db = db;
    app.locals.posthogQueryService = new PostHogQueryService(mockPostHogClient, db);
    app.locals.conversionAggregator = new ConversionAggregator();
    app.locals.assignmentService = new AssignmentService();
    app.use('/api/tests', testsRouter);

    // Create a test with variants and metrics
    const test = db.createTest({
      name: 'Homepage CTA Test',
      hypothesis: 'Green button increases conversions',
      status: 'running',
      created_by: 'test-user'
    });
    testId = test.id;

    // Create variants
    db.createVariant({
      test_id: testId,
      name: 'Control',
      is_control: true,
      traffic_allocation: 0.5
    });

    db.createVariant({
      test_id: testId,
      name: 'Treatment',
      is_control: false,
      traffic_allocation: 0.5
    });

    // Create success metric
    db.createMetric({
      test_id: testId,
      event_name: 'purchase',
      metric_type: 'primary',
      goal_type: 'increase'
    });
  });

  it('should return aggregated conversion data', async () => {
    // Create assignments
    const variants = db.getVariantsByTestId(testId);
    db.createAssignment({
      test_id: testId,
      variant_id: variants[0].id,
      user_id: 'user-1',
      assigned_at: '2025-01-05T10:00:00Z'
    });
    db.createAssignment({
      test_id: testId,
      variant_id: variants[1].id,
      user_id: 'user-2',
      assigned_at: '2025-01-05T10:01:00Z'
    });

    // Mock PostHog response with conversion events
    mockPostHogClient.query.mockResolvedValue({
      results: [
        {
          event: 'purchase',
          distinct_id: 'user-1',
          timestamp: '2025-01-05T11:00:00Z',
          properties: {}
        }
      ]
    });

    const response = await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.results).toBeDefined();
    expect(response.body.results.variants).toHaveLength(2);
    expect(response.body.results.summary).toBeDefined();
  });

  it('should support from/to query parameters for date range filtering', async () => {
    // Create at least one assignment so PostHog is queried
    const variants = db.getVariantsByTestId(testId);
    db.createAssignment({
      test_id: testId,
      variant_id: variants[0].id,
      user_id: 'user-1',
      assigned_at: '2025-01-05T10:00:00Z'
    });

    const response = await request(app)
      .get(`/api/tests/${testId}/results`)
      .query({ from: '2025-01-01', to: '2025-01-07' })
      .expect(200);

    expect(mockPostHogClient.query).toHaveBeenCalledWith(
      expect.objectContaining({
        after: '2025-01-01',
        before: '2025-01-07'
      })
    );
  });

  it('should default to "since test started" if no date range provided', async () => {
    const test = db.getTest(testId);

    // Create at least one assignment so PostHog is queried
    const variants = db.getVariantsByTestId(testId);
    db.createAssignment({
      test_id: testId,
      variant_id: variants[0].id,
      user_id: 'user-1',
      assigned_at: '2025-01-05T10:00:00Z'
    });

    await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    // Should use test created_at as start date
    expect(mockPostHogClient.query).toHaveBeenCalledWith(
      expect.objectContaining({
        after: expect.any(String)
      })
    );
  });

  it('should return 404 if test not found', async () => {
    const response = await request(app)
      .get('/api/tests/999999/results')
      .expect(404);

    expect(response.body.success).toBe(false);
    expect(response.body.error).toContain('not found');
  });

  it('should return empty results if no data yet (dont crash)', async () => {
    // Test with no assignments
    const response = await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.results.variants).toEqual([]);
    expect(response.body.results.summary.total_users).toBe(0);
  });

  it('should query PostHog with only assigned user IDs', async () => {
    const variants = db.getVariantsByTestId(testId);

    // Create 3 assignments
    db.createAssignment({
      test_id: testId,
      variant_id: variants[0].id,
      user_id: 'user-1',
      assigned_at: '2025-01-05T10:00:00Z'
    });
    db.createAssignment({
      test_id: testId,
      variant_id: variants[1].id,
      user_id: 'user-2',
      assigned_at: '2025-01-05T10:01:00Z'
    });
    db.createAssignment({
      test_id: testId,
      variant_id: variants[1].id,
      user_id: 'user-3',
      assigned_at: '2025-01-05T10:02:00Z'
    });

    mockPostHogClient.query.mockResolvedValue({ results: [] });

    await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    // Should query PostHog with these specific user IDs
    expect(mockPostHogClient.query).toHaveBeenCalledWith(
      expect.objectContaining({
        properties: expect.arrayContaining([
          expect.objectContaining({
            key: 'distinct_id',
            value: expect.arrayContaining(['user-1', 'user-2', 'user-3'])
          })
        ])
      })
    );
  });

  it('should use primary success metric event name in query', async () => {
    // Create at least one assignment so PostHog is queried
    const variants = db.getVariantsByTestId(testId);
    db.createAssignment({
      test_id: testId,
      variant_id: variants[0].id,
      user_id: 'user-1',
      assigned_at: '2025-01-05T10:00:00Z'
    });

    await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    expect(mockPostHogClient.query).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'purchase'
      })
    );
  });

  it('should calculate correct conversion rates', async () => {
    const variants = db.getVariantsByTestId(testId);

    // 4 users in control, 4 in treatment
    for (let i = 1; i <= 4; i++) {
      db.createAssignment({
        test_id: testId,
        variant_id: variants[0].id,
        user_id: `user-control-${i}`,
        assigned_at: '2025-01-05T10:00:00Z'
      });
    }

    for (let i = 1; i <= 4; i++) {
      db.createAssignment({
        test_id: testId,
        variant_id: variants[1].id,
        user_id: `user-treatment-${i}`,
        assigned_at: '2025-01-05T10:00:00Z'
      });
    }

    // 2 control conversions, 3 treatment conversions
    mockPostHogClient.query.mockResolvedValue({
      results: [
        { event: 'purchase', distinct_id: 'user-control-1', timestamp: '2025-01-05T11:00:00Z', properties: {} },
        { event: 'purchase', distinct_id: 'user-control-2', timestamp: '2025-01-05T11:30:00Z', properties: {} },
        { event: 'purchase', distinct_id: 'user-treatment-1', timestamp: '2025-01-05T12:00:00Z', properties: {} },
        { event: 'purchase', distinct_id: 'user-treatment-2', timestamp: '2025-01-05T12:30:00Z', properties: {} },
        { event: 'purchase', distinct_id: 'user-treatment-3', timestamp: '2025-01-05T13:00:00Z', properties: {} }
      ]
    });

    const response = await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    const control = response.body.results.variants.find(v => v.variant_name === 'Control');
    expect(control.total_users).toBe(4);
    expect(control.conversions).toBe(2);
    expect(control.conversion_rate).toBe(0.5);

    const treatment = response.body.results.variants.find(v => v.variant_name === 'Treatment');
    expect(treatment.total_users).toBe(4);
    expect(treatment.conversions).toBe(3);
    expect(treatment.conversion_rate).toBe(0.75);

    expect(response.body.results.summary.total_users).toBe(8);
    expect(response.body.results.summary.total_conversions).toBe(5);
  });

  it('should handle PostHog API errors gracefully', async () => {
    mockPostHogClient.query.mockRejectedValue(new Error('PostHog API error'));

    const response = await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    // Should return empty results instead of 500 error
    expect(response.body.success).toBe(true);
    expect(response.body.results.variants).toEqual([]);
  });

  it('should include test metadata in response', async () => {
    const response = await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    expect(response.body.test).toBeDefined();
    expect(response.body.test.id).toBe(testId);
    expect(response.body.test.name).toBe('Homepage CTA Test');
  });

  it('should only query for primary success metric', async () => {
    // Add a secondary metric
    db.createMetric({
      test_id: testId,
      event_name: 'add_to_cart',
      metric_type: 'secondary',
      goal_type: 'increase'
    });

    // Create at least one assignment so PostHog is queried
    const variants = db.getVariantsByTestId(testId);
    db.createAssignment({
      test_id: testId,
      variant_id: variants[0].id,
      user_id: 'user-1',
      assigned_at: '2025-01-05T10:00:00Z'
    });

    await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    // Should only query for primary metric (purchase)
    expect(mockPostHogClient.query).toHaveBeenCalledTimes(1);
    expect(mockPostHogClient.query).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'purchase'
      })
    );
  });

  it('should return error if test has no success metrics defined', async () => {
    // Delete success metrics
    db.db.exec(`DELETE FROM success_metrics WHERE test_id = ${testId}`);

    const response = await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.error).toContain('No success metrics');
  });
});
