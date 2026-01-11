/**
 * Integration Tests for Statistical Analysis in Results API
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from '@jest/globals';
import request from 'supertest';
import app from '../../server/app.js';
import Database from '../../server/db/database.js';
import StatisticsService from '../../server/services/statistics.js';
import ConversionAggregator from '../../server/services/conversion-aggregator.js';

describe('GET /api/tests/:id/results - Statistical Analysis', () => {
  let db;
  let testId;

  beforeAll(() => {
    // Use in-memory database for testing
    db = new Database(':memory:');
    db.initialize();

    // Initialize services
    const statisticsService = new StatisticsService();
    const conversionAggregator = new ConversionAggregator();

    // Mock PostHogQueryService
    const mockPostHogQuery = {
      getConversionsForTest: async () => {
        // Return mock conversion data
        return [
          { user_id: 'user1', event_name: 'conversion', timestamp: new Date().toISOString() },
          { user_id: 'user2', event_name: 'conversion', timestamp: new Date().toISOString() },
          { user_id: 'user3', event_name: 'conversion', timestamp: new Date().toISOString() },
          { user_id: 'user4', event_name: 'conversion', timestamp: new Date().toISOString() },
          { user_id: 'user5', event_name: 'conversion', timestamp: new Date().toISOString() },
          { user_id: 'user11', event_name: 'conversion', timestamp: new Date().toISOString() },
          { user_id: 'user12', event_name: 'conversion', timestamp: new Date().toISOString() },
          { user_id: 'user13', event_name: 'conversion', timestamp: new Date().toISOString() },
          { user_id: 'user14', event_name: 'conversion', timestamp: new Date().toISOString() },
          { user_id: 'user15', event_name: 'conversion', timestamp: new Date().toISOString() },
          { user_id: 'user16', event_name: 'conversion', timestamp: new Date().toISOString() },
          { user_id: 'user17', event_name: 'conversion', timestamp: new Date().toISOString() },
          { user_id: 'user18', event_name: 'conversion', timestamp: new Date().toISOString() }
        ];
      }
    };

    app.locals.db = db;
    app.locals.statisticsService = statisticsService;
    app.locals.conversionAggregator = conversionAggregator;
    app.locals.posthogQueryService = mockPostHogQuery;
  });

  beforeEach(() => {
    // Create a test with variants and metrics
    const test = db.createTest({
      name: 'Statistical Test',
      hypothesis: 'Testing statistical analysis',
      status: 'running',
      created_by: 'test@example.com'
    });
    testId = test.id;

    // Create variants
    const controlVariant = db.createVariant({
      test_id: testId,
      name: 'Control',
      is_control: true,
      traffic_allocation: 0.5
    });

    const treatmentVariant = db.createVariant({
      test_id: testId,
      name: 'Treatment',
      is_control: false,
      traffic_allocation: 0.5
    });

    // Create metric
    db.createMetric({
      test_id: testId,
      event_name: 'conversion',
      metric_type: 'primary',
      goal_type: 'increase'
    });

    // Create assignments
    // Control: 10 users
    for (let i = 1; i <= 10; i++) {
      db.createAssignment({
        test_id: testId,
        variant_id: controlVariant.id,
        user_id: `user${i}`,
        assigned_at: new Date().toISOString()
      });
    }

    // Treatment: 10 users
    for (let i = 11; i <= 20; i++) {
      db.createAssignment({
        test_id: testId,
        variant_id: treatmentVariant.id,
        user_id: `user${i}`,
        assigned_at: new Date().toISOString()
      });
    }
  });

  afterAll(() => {
    db.close();
  });

  it('should return statistical analysis with hypothesis test results', async () => {
    const response = await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.statistical_analysis).toBeDefined();

    const stats = response.body.statistical_analysis;

    // Should have control variant info
    expect(stats.control_variant).toBeDefined();
    expect(stats.control_variant.variant_name).toBe('Control');

    // Should have variant analyses
    expect(stats.variant_analyses).toBeDefined();
    expect(stats.variant_analyses.length).toBe(1); // One treatment

    const treatmentAnalysis = stats.variant_analyses[0];
    expect(treatmentAnalysis.variant_name).toBe('Treatment');

    // Should have hypothesis test results
    expect(treatmentAnalysis.hypothesis_test).toBeDefined();
    expect(treatmentAnalysis.hypothesis_test).toHaveProperty('pValue');
    expect(treatmentAnalysis.hypothesis_test).toHaveProperty('testStatistic');
    expect(treatmentAnalysis.hypothesis_test).toHaveProperty('ciLower');
    expect(treatmentAnalysis.hypothesis_test).toHaveProperty('ciUpper');
    expect(treatmentAnalysis.hypothesis_test).toHaveProperty('isSignificant');
  });

  it('should include effect size calculations', async () => {
    const response = await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    const treatmentAnalysis = response.body.statistical_analysis.variant_analyses[0];

    expect(treatmentAnalysis.effect_size).toBeDefined();
    expect(treatmentAnalysis.effect_size).toHaveProperty('relativeLift');
    expect(treatmentAnalysis.effect_size).toHaveProperty('absoluteLift');
    expect(treatmentAnalysis.effect_size).toHaveProperty('cohensH');
  });

  it('should include practical significance check', async () => {
    const response = await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    const treatmentAnalysis = response.body.statistical_analysis.variant_analyses[0];

    expect(treatmentAnalysis.practical_significance).toBeDefined();
    expect(treatmentAnalysis.practical_significance).toHaveProperty('isPracticallySignificant');
    expect(treatmentAnalysis.practical_significance).toHaveProperty('threshold');
  });

  it('should include sample size progress', async () => {
    const response = await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    const stats = response.body.statistical_analysis;

    expect(stats.sample_size_progress).toBeDefined();
    expect(stats.sample_size_progress).toHaveProperty('current_per_variant');
    expect(stats.sample_size_progress).toHaveProperty('required_per_variant');
    expect(stats.sample_size_progress).toHaveProperty('percent_complete');
    expect(stats.sample_size_progress).toHaveProperty('is_sufficient');

    // With only 10 users per variant, should not be sufficient
    expect(stats.sample_size_progress.is_sufficient).toBe(false);
  });

  it('should include multiple testing information', async () => {
    const response = await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    const stats = response.body.statistical_analysis;

    expect(stats.multiple_testing).toBeDefined();
    expect(stats.multiple_testing).toHaveProperty('number_of_metrics');
    expect(stats.multiple_testing).toHaveProperty('bonferroni_alpha');
    expect(stats.multiple_testing.number_of_metrics).toBe(1);
  });

  it('should apply Bonferroni correction when multiple metrics exist', async () => {
    // Add secondary metrics
    db.createMetric({
      test_id: testId,
      event_name: 'secondary_conversion',
      metric_type: 'secondary',
      goal_type: 'increase'
    });

    db.createMetric({
      test_id: testId,
      event_name: 'time_on_page',
      metric_type: 'secondary',
      goal_type: 'increase'
    });

    const response = await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    const stats = response.body.statistical_analysis;

    expect(stats.multiple_testing.number_of_metrics).toBe(3);
    expect(stats.multiple_testing.bonferroni_alpha).toBeCloseTo(0.0167, 3); // 0.05 / 3

    const treatmentAnalysis = stats.variant_analyses[0];
    expect(treatmentAnalysis.bonferroni_correction).toBeDefined();
    expect(treatmentAnalysis.bonferroni_correction.adjustedAlpha).toBeCloseTo(0.0167, 3);
  });

  it('should not include statistical analysis when fewer than 2 variants', async () => {
    // Create a test with only one variant
    const singleVariantTest = db.createTest({
      name: 'Single Variant Test',
      hypothesis: 'Testing with one variant',
      status: 'running',
      created_by: 'test@example.com'
    });

    const variant = db.createVariant({
      test_id: singleVariantTest.id,
      name: 'Only Variant',
      is_control: true,
      traffic_allocation: 1.0
    });

    db.createMetric({
      test_id: singleVariantTest.id,
      event_name: 'conversion',
      metric_type: 'primary',
      goal_type: 'increase'
    });

    const response = await request(app)
      .get(`/api/tests/${singleVariantTest.id}/results`)
      .expect(200);

    expect(response.body.statistical_analysis).toBeNull();
  });

  it('should handle zero conversions gracefully', async () => {
    // Create test with no conversions (mock returns empty array)
    app.locals.posthogQueryService.getConversionsForTest = async () => [];

    const response = await request(app)
      .get(`/api/tests/${testId}/results`)
      .expect(200);

    expect(response.body.statistical_analysis).toBeDefined();

    const treatmentAnalysis = response.body.statistical_analysis.variant_analyses[0];
    expect(treatmentAnalysis.hypothesis_test.controlRate).toBe(0);
    expect(treatmentAnalysis.hypothesis_test.treatmentRate).toBe(0);
  });
});
