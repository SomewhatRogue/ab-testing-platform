/**
 * Unit tests for Conversion Aggregator Service
 * Phase 1.3.4: Conversion Event Collection
 * Tests aggregation of conversion data for display
 */

import { describe, it, expect, beforeEach } from '@jest/globals';
import ConversionAggregator from '../../server/services/conversion-aggregator.js';

describe('ConversionAggregator', () => {
  let aggregator;

  beforeEach(() => {
    aggregator = new ConversionAggregator();
  });

  describe('aggregateResults', () => {
    it('should aggregate conversions per variant (total counts)', () => {
      const assignments = [
        { user_id: 'user-1', variant_id: 1, variant_name: 'Control' },
        { user_id: 'user-2', variant_id: 1, variant_name: 'Control' },
        { user_id: 'user-3', variant_id: 2, variant_name: 'Treatment' },
        { user_id: 'user-4', variant_id: 2, variant_name: 'Treatment' }
      ];

      const conversionEvents = [
        { user_id: 'user-1', variant_id: 1, event_timestamp: '2025-01-05T10:00:00Z' },
        { user_id: 'user-3', variant_id: 2, event_timestamp: '2025-01-05T11:00:00Z' },
        { user_id: 'user-4', variant_id: 2, event_timestamp: '2025-01-05T12:00:00Z' }
      ];

      const result = aggregator.aggregateResults(assignments, conversionEvents);

      expect(result.variants).toHaveLength(2);

      const control = result.variants.find(v => v.variant_name === 'Control');
      expect(control.total_users).toBe(2);
      expect(control.conversions).toBe(1);

      const treatment = result.variants.find(v => v.variant_name === 'Treatment');
      expect(treatment.total_users).toBe(2);
      expect(treatment.conversions).toBe(2);
    });

    it('should calculate conversion rate (conversions / total users)', () => {
      const assignments = [
        { user_id: 'user-1', variant_id: 1, variant_name: 'Control' },
        { user_id: 'user-2', variant_id: 1, variant_name: 'Control' },
        { user_id: 'user-3', variant_id: 1, variant_name: 'Control' },
        { user_id: 'user-4', variant_id: 1, variant_name: 'Control' }
      ];

      const conversionEvents = [
        { user_id: 'user-1', variant_id: 1, event_timestamp: '2025-01-05T10:00:00Z' }
      ];

      const result = aggregator.aggregateResults(assignments, conversionEvents);

      const control = result.variants.find(v => v.variant_name === 'Control');
      expect(control.conversion_rate).toBe(0.25); // 1/4 = 0.25
    });

    it('should aggregate by day (daily conversion counts)', () => {
      const assignments = [
        { user_id: 'user-1', variant_id: 1, variant_name: 'Control' },
        { user_id: 'user-2', variant_id: 1, variant_name: 'Control' }
      ];

      const conversionEvents = [
        { user_id: 'user-1', variant_id: 1, event_timestamp: '2025-01-05T10:00:00Z' },
        { user_id: 'user-2', variant_id: 1, event_timestamp: '2025-01-06T10:00:00Z' }
      ];

      const result = aggregator.aggregateResults(assignments, conversionEvents);

      const control = result.variants.find(v => v.variant_name === 'Control');
      expect(control.daily_stats).toBeDefined();
      expect(control.daily_stats).toHaveLength(2);

      const day1 = control.daily_stats.find(d => d.date === '2025-01-05');
      expect(day1.conversions).toBe(1);

      const day2 = control.daily_stats.find(d => d.date === '2025-01-06');
      expect(day2.conversions).toBe(1);
    });

    it('should handle missing data gracefully (users with no conversions)', () => {
      const assignments = [
        { user_id: 'user-1', variant_id: 1, variant_name: 'Control' },
        { user_id: 'user-2', variant_id: 1, variant_name: 'Control' }
      ];

      const conversionEvents = [];

      const result = aggregator.aggregateResults(assignments, conversionEvents);

      const control = result.variants.find(v => v.variant_name === 'Control');
      expect(control.total_users).toBe(2);
      expect(control.conversions).toBe(0);
      expect(control.conversion_rate).toBe(0);
    });

    it('should verify math is correct (validated against manual calculation)', () => {
      const assignments = [
        { user_id: 'user-1', variant_id: 1, variant_name: 'Control' },
        { user_id: 'user-2', variant_id: 1, variant_name: 'Control' },
        { user_id: 'user-3', variant_id: 1, variant_name: 'Control' },
        { user_id: 'user-4', variant_id: 1, variant_name: 'Control' },
        { user_id: 'user-5', variant_id: 2, variant_name: 'Treatment' },
        { user_id: 'user-6', variant_id: 2, variant_name: 'Treatment' },
        { user_id: 'user-7', variant_id: 2, variant_name: 'Treatment' },
        { user_id: 'user-8', variant_id: 2, variant_name: 'Treatment' }
      ];

      const conversionEvents = [
        { user_id: 'user-1', variant_id: 1, event_timestamp: '2025-01-05T10:00:00Z' },
        { user_id: 'user-2', variant_id: 1, event_timestamp: '2025-01-05T11:00:00Z' },
        // Control: 2/4 = 0.5
        { user_id: 'user-5', variant_id: 2, event_timestamp: '2025-01-05T10:00:00Z' },
        { user_id: 'user-6', variant_id: 2, event_timestamp: '2025-01-05T11:00:00Z' },
        { user_id: 'user-7', variant_id: 2, event_timestamp: '2025-01-05T12:00:00Z' }
        // Treatment: 3/4 = 0.75
      ];

      const result = aggregator.aggregateResults(assignments, conversionEvents);

      const control = result.variants.find(v => v.variant_name === 'Control');
      expect(control.conversion_rate).toBe(0.5);

      const treatment = result.variants.find(v => v.variant_name === 'Treatment');
      expect(treatment.conversion_rate).toBe(0.75);

      // Summary should be total: 5/8 = 0.625
      expect(result.summary.total_users).toBe(8);
      expect(result.summary.total_conversions).toBe(5);
      expect(result.summary.overall_conversion_rate).toBe(0.625);
    });

    it('should include variant IDs in results', () => {
      const assignments = [
        { user_id: 'user-1', variant_id: 1, variant_name: 'Control' }
      ];

      const conversionEvents = [
        { user_id: 'user-1', variant_id: 1, event_timestamp: '2025-01-05T10:00:00Z' }
      ];

      const result = aggregator.aggregateResults(assignments, conversionEvents);

      const control = result.variants.find(v => v.variant_name === 'Control');
      expect(control.variant_id).toBe(1);
    });

    it('should handle multiple conversions from same user (count only once)', () => {
      const assignments = [
        { user_id: 'user-1', variant_id: 1, variant_name: 'Control' }
      ];

      const conversionEvents = [
        { user_id: 'user-1', variant_id: 1, event_timestamp: '2025-01-05T10:00:00Z' },
        { user_id: 'user-1', variant_id: 1, event_timestamp: '2025-01-05T11:00:00Z' },
        { user_id: 'user-1', variant_id: 1, event_timestamp: '2025-01-05T12:00:00Z' }
      ];

      const result = aggregator.aggregateResults(assignments, conversionEvents);

      const control = result.variants.find(v => v.variant_name === 'Control');
      // User should only be counted once as converted
      expect(control.conversions).toBe(1);
      expect(control.conversion_rate).toBe(1.0);
    });

    it('should sort variants with control first', () => {
      const assignments = [
        { user_id: 'user-1', variant_id: 2, variant_name: 'Treatment' },
        { user_id: 'user-2', variant_id: 1, variant_name: 'Control' }
      ];

      const conversionEvents = [];

      const result = aggregator.aggregateResults(assignments, conversionEvents);

      // Control should be first
      expect(result.variants[0].variant_name).toBe('Control');
      expect(result.variants[1].variant_name).toBe('Treatment');
    });

    it('should handle empty inputs gracefully', () => {
      const result = aggregator.aggregateResults([], []);

      expect(result.variants).toEqual([]);
      expect(result.summary.total_users).toBe(0);
      expect(result.summary.total_conversions).toBe(0);
      expect(result.summary.overall_conversion_rate).toBe(0);
    });

    it('should extract date from ISO timestamp correctly', () => {
      const assignments = [
        { user_id: 'user-1', variant_id: 1, variant_name: 'Control' }
      ];

      const conversionEvents = [
        { user_id: 'user-1', variant_id: 1, event_timestamp: '2025-01-05T23:59:59Z' }
      ];

      const result = aggregator.aggregateResults(assignments, conversionEvents);

      const control = result.variants.find(v => v.variant_name === 'Control');
      const dailyStat = control.daily_stats[0];

      expect(dailyStat.date).toBe('2025-01-05');
    });
  });

  describe('edge cases', () => {
    it('should handle variant with 0 users', () => {
      const assignments = [];
      const conversionEvents = [];

      const result = aggregator.aggregateResults(assignments, conversionEvents);

      expect(result.variants).toEqual([]);
    });

    it('should handle 100% conversion rate', () => {
      const assignments = [
        { user_id: 'user-1', variant_id: 1, variant_name: 'Control' },
        { user_id: 'user-2', variant_id: 1, variant_name: 'Control' }
      ];

      const conversionEvents = [
        { user_id: 'user-1', variant_id: 1, event_timestamp: '2025-01-05T10:00:00Z' },
        { user_id: 'user-2', variant_id: 1, event_timestamp: '2025-01-05T11:00:00Z' }
      ];

      const result = aggregator.aggregateResults(assignments, conversionEvents);

      const control = result.variants.find(v => v.variant_name === 'Control');
      expect(control.conversion_rate).toBe(1.0);
    });

    it('should handle 0% conversion rate', () => {
      const assignments = [
        { user_id: 'user-1', variant_id: 1, variant_name: 'Control' },
        { user_id: 'user-2', variant_id: 1, variant_name: 'Control' }
      ];

      const conversionEvents = [];

      const result = aggregator.aggregateResults(assignments, conversionEvents);

      const control = result.variants.find(v => v.variant_name === 'Control');
      expect(control.conversion_rate).toBe(0);
    });
  });
});
