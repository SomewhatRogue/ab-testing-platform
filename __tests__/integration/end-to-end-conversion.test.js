/**
 * End-to-end integration test for conversion tracking
 * Phase 1.3.4: Conversion Event Collection
 * Tests the complete flow from test creation to results display
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import Database from '../../server/db/database.js';
import testsRouter from '../../server/routes/tests.js';
import PostHogQueryService from '../../server/services/posthog-query.js';
import ConversionAggregator from '../../server/services/conversion-aggregator.js';
import AssignmentService from '../../server/services/assignment.js';

describe('End-to-End Conversion Tracking', () => {
  let app;
  let db;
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
      query: jest.fn(),
      capture: jest.fn(),
      set: jest.fn()
    };

    // Create Express app
    app = express();
    app.use(express.json());
    app.locals.db = db;
    app.locals.posthogQueryService = new PostHogQueryService(mockPostHogClient, db);
    app.locals.conversionAggregator = new ConversionAggregator();
    app.locals.assignmentService = new AssignmentService();
    app.locals.posthog = mockPostHogClient;
    app.use('/api/tests', testsRouter);
  });

  it('should complete full conversion tracking flow', async () => {
    // Step 1: Create a test
    const createResponse = await request(app)
      .post('/api/tests')
      .send({
        name: 'Pricing Page Test',
        hypothesis: 'Annual pricing highlighted will increase conversions',
        status: 'draft',
        created_by: 'test-user',
        variants: [
          { name: 'Control', is_control: true },
          { name: 'Treatment', is_control: false }
        ],
        metrics: [
          { event_name: 'signup', metric_type: 'primary', goal_type: 'increase' }
        ]
      })
      .expect(201);

    const testId = createResponse.body.test.id;
    expect(testId).toBeDefined();

    // Step 2: Start the test
    await request(app)
      .patch(`/api/tests/${testId}`)
      .send({ status: 'running' })
      .expect(200);

    // Step 3: Assign 10 users to variants
    const userAssignments = [];
    for (let i = 1; i <= 10; i++) {
      const userId = `user-${i}`;
      const assignResponse = await request(app)
        .post(`/api/tests/${testId}/assign`)
        .send({ userId })
        .expect(200);

      userAssignments.push({
        userId,
        variantName: assignResponse.body.assignment.variant.name
      });
    }

    // Verify assignments were created
    expect(userAssignments).toHaveLength(10);

    // Step 4: Simulate PostHog conversion events for 5 users
    const convertedUsers = ['user-1', 'user-3', 'user-5', 'user-7', 'user-9'];

    mockPostHogClient.query.mockResolvedValue({
      results: convertedUsers.map(userId => ({
        event: 'signup',
        distinct_id: userId,
        timestamp: '2025-01-05T12:00:00Z',
        properties: {}
      }))
    });

    // Step 5: Query results API
    const resultsResponse = await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    // Step 6: Verify aggregation is correct
    expect(resultsResponse.body.success).toBe(true);
    expect(resultsResponse.body.results).toBeDefined();

    const { variants, summary } = resultsResponse.body.results;

    // Should have 2 variants
    expect(variants).toHaveLength(2);

    // Verify summary totals
    expect(summary.total_users).toBe(10);
    expect(summary.total_conversions).toBe(5);
    expect(summary.overall_conversion_rate).toBe(0.5);

    // Verify each variant has data
    variants.forEach(variant => {
      expect(variant.variant_id).toBeDefined();
      expect(variant.variant_name).toBeDefined();
      expect(variant.total_users).toBeGreaterThan(0);
      expect(variant.conversions).toBeGreaterThanOrEqual(0);
      expect(variant.conversion_rate).toBeGreaterThanOrEqual(0);
      expect(variant.conversion_rate).toBeLessThanOrEqual(1);
    });
  });

  it('should handle realistic conversion scenarios', async () => {
    // Create test
    const createResponse = await request(app)
      .post('/api/tests')
      .send({
        name: 'Checkout Flow Test',
        hypothesis: 'Simplified checkout increases purchases',
        status: 'running',
        created_by: 'test-user',
        variants: [
          { name: 'Control', is_control: true, traffic_allocation: 0.5 },
          { name: 'Simplified', is_control: false, traffic_allocation: 0.5 }
        ],
        metrics: [
          { event_name: 'purchase', metric_type: 'primary', goal_type: 'increase' }
        ]
      })
      .expect(201);

    const testId = createResponse.body.test.id;

    // Assign 100 users
    const assignments = [];
    for (let i = 1; i <= 100; i++) {
      const userId = `user-${i}`;
      const response = await request(app)
        .post(`/api/tests/${testId}/assign`)
        .send({ userId })
        .expect(200);

      assignments.push({
        userId,
        variantId: response.body.assignment.variant.id,
        variantName: response.body.assignment.variant.name
      });
    }

    // Simulate conversions:
    // Control: 10% conversion rate (5 out of ~50)
    // Simplified: 15% conversion rate (7-8 out of ~50)
    const controlUsers = assignments.filter(a => a.variantName === 'Control');
    const simplifiedUsers = assignments.filter(a => a.variantName === 'Simplified');

    const controlConversions = controlUsers.slice(0, 5);
    const simplifiedConversions = simplifiedUsers.slice(0, 8);

    const allConversions = [...controlConversions, ...simplifiedConversions].map(a => ({
      event: 'purchase',
      distinct_id: a.userId,
      timestamp: '2025-01-05T14:30:00Z',
      properties: { amount: 99.99 }
    }));

    mockPostHogClient.query.mockResolvedValue({
      results: allConversions
    });

    // Get results
    const resultsResponse = await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    const { variants, summary } = resultsResponse.body.results;

    // Verify total conversions
    expect(summary.total_conversions).toBe(13);

    // Verify variant-specific rates
    const control = variants.find(v => v.variant_name === 'Control');
    const simplified = variants.find(v => v.variant_name === 'Simplified');

    expect(control.conversions).toBe(5);
    expect(simplified.conversions).toBe(8);

    // Simplified should have higher conversion rate
    expect(simplified.conversion_rate).toBeGreaterThan(control.conversion_rate);
  });

  it('should handle users with multiple conversion events (count once)', async () => {
    // Create test
    const createResponse = await request(app)
      .post('/api/tests')
      .send({
        name: 'Feature Usage Test',
        hypothesis: 'New feature increases engagement',
        status: 'running',
        created_by: 'test-user',
        variants: [
          { name: 'Control', is_control: true },
          { name: 'Treatment', is_control: false }
        ],
        metrics: [
          { event_name: 'feature_used', metric_type: 'primary', goal_type: 'increase' }
        ]
      })
      .expect(201);

    const testId = createResponse.body.test.id;

    // Assign 5 users
    for (let i = 1; i <= 5; i++) {
      await request(app)
        .post(`/api/tests/${testId}/assign`)
        .send({ userId: `user-${i}` })
        .expect(200);
    }

    // Simulate user-1 using feature 5 times
    mockPostHogClient.query.mockResolvedValue({
      results: [
        { event: 'feature_used', distinct_id: 'user-1', timestamp: '2025-01-05T10:00:00Z', properties: {} },
        { event: 'feature_used', distinct_id: 'user-1', timestamp: '2025-01-05T11:00:00Z', properties: {} },
        { event: 'feature_used', distinct_id: 'user-1', timestamp: '2025-01-05T12:00:00Z', properties: {} },
        { event: 'feature_used', distinct_id: 'user-1', timestamp: '2025-01-05T13:00:00Z', properties: {} },
        { event: 'feature_used', distinct_id: 'user-1', timestamp: '2025-01-05T14:00:00Z', properties: {} }
      ]
    });

    const resultsResponse = await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    const { summary } = resultsResponse.body.results;

    // Should count user-1 as only 1 conversion despite 5 events
    expect(summary.total_conversions).toBe(1);
  });

  it('should track daily conversion stats', async () => {
    // Create test
    const createResponse = await request(app)
      .post('/api/tests')
      .send({
        name: 'Daily Tracking Test',
        hypothesis: 'Testing daily stats',
        status: 'running',
        created_by: 'test-user',
        variants: [
          { name: 'Control', is_control: true },
          { name: 'Treatment', is_control: false }
        ],
        metrics: [
          { event_name: 'conversion', metric_type: 'primary', goal_type: 'increase' }
        ]
      })
      .expect(201);

    const testId = createResponse.body.test.id;

    // Assign 5 users
    for (let i = 1; i <= 5; i++) {
      await request(app)
        .post(`/api/tests/${testId}/assign`)
        .send({ userId: `user-${i}` })
        .expect(200);
    }

    // Simulate conversions across 3 days
    mockPostHogClient.query.mockResolvedValue({
      results: [
        { event: 'conversion', distinct_id: 'user-1', timestamp: '2025-01-05T10:00:00Z', properties: {} },
        { event: 'conversion', distinct_id: 'user-2', timestamp: '2025-01-05T15:00:00Z', properties: {} },
        { event: 'conversion', distinct_id: 'user-3', timestamp: '2025-01-06T10:00:00Z', properties: {} },
        { event: 'conversion', distinct_id: 'user-4', timestamp: '2025-01-07T10:00:00Z', properties: {} },
        { event: 'conversion', distinct_id: 'user-5', timestamp: '2025-01-07T15:00:00Z', properties: {} }
      ]
    });

    const resultsResponse = await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    const { variants, summary } = resultsResponse.body.results;

    // Should track total conversions across all days
    expect(summary.total_conversions).toBe(5);

    // Should have daily stats across both variants
    let totalDailyEntries = 0;
    variants.forEach(variant => {
      totalDailyEntries += variant.daily_stats.length;
    });

    // Should have multiple daily entries
    expect(totalDailyEntries).toBeGreaterThan(0);
  });

  it('should handle date range filtering', async () => {
    // Create test
    const createResponse = await request(app)
      .post('/api/tests')
      .send({
        name: 'Date Range Test',
        hypothesis: 'Testing date filtering',
        status: 'running',
        created_by: 'test-user',
        variants: [
          { name: 'Control', is_control: true },
          { name: 'Treatment', is_control: false }
        ],
        metrics: [
          { event_name: 'event', metric_type: 'primary', goal_type: 'increase' }
        ]
      })
      .expect(201);

    const testId = createResponse.body.test.id;

    // Assign 1 user
    await request(app)
      .post(`/api/tests/${testId}/assign`)
      .send({ userId: 'user-1' })
      .expect(200);

    mockPostHogClient.query.mockResolvedValue({
      results: [
        { event: 'event', distinct_id: 'user-1', timestamp: '2025-01-05T10:00:00Z', properties: {} }
      ]
    });

    // Query with date range
    await request(app)
      .get(`/api/tests/${testId}/results`)
      .query({ from: '2025-01-01', to: '2025-01-07' })
      .expect(200);

    // Verify PostHog was queried with correct date range
    expect(mockPostHogClient.query).toHaveBeenCalledWith(
      expect.objectContaining({
        after: '2025-01-01',
        before: '2025-01-07'
      })
    );
  });
});
