/**
 * Unit Tests for Statistical Analysis Module
 *
 * Tests for:
 * - Phase 1.5.1: Sample Size Calculator
 * - Phase 1.5.2: Hypothesis Testing Engine
 * - Phase 1.5.3: Effect Size Calculation
 */

import { describe, it, expect, beforeEach } from '@jest/globals';
import StatisticsService from '../../server/services/statistics.js';

describe('StatisticsService - Phase 1.5.1: Sample Size Calculator', () => {
  let statsService;

  beforeEach(() => {
    statsService = new StatisticsService();
  });

  describe('calculateSampleSize', () => {
    it('should calculate correct sample size for 5% baseline, 10% MDE, 0.80 power', () => {
      // For 5% baseline, 5.5% treatment (10% relative increase = 0.5% absolute),
      // alpha=0.05, power=0.80
      // Using formula: n = (Z_α/2 + Z_β)² * (p1(1-p1) + p2(1-p2)) / (p1-p2)²
      // With p1=0.05, p2=0.055, this gives ~31,000 per variant
      const result = statsService.calculateSampleSize({
        baselineRate: 0.05,
        mde: 0.005, // 0.5% absolute increase (10% relative)
        alpha: 0.05,
        power: 0.80
      });

      // Verify sample size is reasonable for this small effect
      expect(result.sampleSizePerVariant).toBeGreaterThan(30000);
      expect(result.sampleSizePerVariant).toBeLessThan(32000);
      expect(result.totalSampleSize).toBe(result.sampleSizePerVariant * 2);
    });

    it('should calculate correct sample size for 10% baseline, 20% MDE, 0.90 power', () => {
      // 10% baseline, 12% treatment (20% relative increase = 2% absolute)
      // Higher power (0.90) requires larger sample
      const result = statsService.calculateSampleSize({
        baselineRate: 0.10,
        mde: 0.02,
        alpha: 0.05,
        power: 0.90
      });

      // Verify sample size is reasonable
      expect(result.sampleSizePerVariant).toBeGreaterThan(5000);
      expect(result.sampleSizePerVariant).toBeLessThan(5200);
    });

    it('should return correct structure with all required fields', () => {
      const result = statsService.calculateSampleSize({
        baselineRate: 0.05,
        mde: 0.005,
        alpha: 0.05,
        power: 0.80
      });

      expect(result).toHaveProperty('sampleSizePerVariant');
      expect(result).toHaveProperty('totalSampleSize');
      expect(result).toHaveProperty('baselineRate');
      expect(result).toHaveProperty('treatmentRate');
      expect(result).toHaveProperty('mde');
      expect(result).toHaveProperty('alpha');
      expect(result).toHaveProperty('power');
    });

    it('should handle edge case: baseline rate of 0', () => {
      const result = statsService.calculateSampleSize({
        baselineRate: 0,
        mde: 0.01,
        alpha: 0.05,
        power: 0.80
      });

      expect(result.sampleSizePerVariant).toBeGreaterThan(0);
      expect(Number.isFinite(result.sampleSizePerVariant)).toBe(true);
    });

    it('should handle edge case: baseline rate of 1', () => {
      const result = statsService.calculateSampleSize({
        baselineRate: 1.0,
        mde: -0.01,
        alpha: 0.05,
        power: 0.80
      });

      expect(result.sampleSizePerVariant).toBeGreaterThan(0);
      expect(Number.isFinite(result.sampleSizePerVariant)).toBe(true);
    });

    it('should handle negative MDE (testing for decrease)', () => {
      const result = statsService.calculateSampleSize({
        baselineRate: 0.10,
        mde: -0.02,
        alpha: 0.05,
        power: 0.80
      });

      expect(result.sampleSizePerVariant).toBeGreaterThan(0);
      expect(result.treatmentRate).toBe(0.08);
    });

    it('should use default alpha and power values', () => {
      const result = statsService.calculateSampleSize({
        baselineRate: 0.05,
        mde: 0.005
      });

      expect(result.alpha).toBe(0.05);
      expect(result.power).toBe(0.80);
    });

    it('should throw error for invalid baseline rate (< 0)', () => {
      expect(() => {
        statsService.calculateSampleSize({
          baselineRate: -0.1,
          mde: 0.01
        });
      }).toThrow();
    });

    it('should throw error for invalid baseline rate (> 1)', () => {
      expect(() => {
        statsService.calculateSampleSize({
          baselineRate: 1.5,
          mde: 0.01
        });
      }).toThrow();
    });

    it('should throw error for invalid alpha', () => {
      expect(() => {
        statsService.calculateSampleSize({
          baselineRate: 0.05,
          mde: 0.01,
          alpha: -0.01
        });
      }).toThrow();
    });

    it('should throw error for invalid power', () => {
      expect(() => {
        statsService.calculateSampleSize({
          baselineRate: 0.05,
          mde: 0.01,
          power: 1.5
        });
      }).toThrow();
    });
  });

  describe('projectTimeToSampleSize', () => {
    it('should project calendar days based on daily traffic', () => {
      const result = statsService.projectTimeToSampleSize({
        requiredSampleSize: 4000,
        dailyTrafficPerVariant: 100
      });

      expect(result.daysRequired).toBe(40);
      expect(result.weeksRequired).toBeCloseTo(5.71, 1);
    });

    it('should warn if sample size requires >90 days', () => {
      const result = statsService.projectTimeToSampleSize({
        requiredSampleSize: 10000,
        dailyTrafficPerVariant: 50
      });

      expect(result.daysRequired).toBe(200);
      expect(result.warning).toBeDefined();
      expect(result.warning).toContain('90-day');
    });

    it('should not warn if sample size requires <=90 days', () => {
      const result = statsService.projectTimeToSampleSize({
        requiredSampleSize: 4000,
        dailyTrafficPerVariant: 50
      });

      expect(result.daysRequired).toBe(80);
      expect(result.warning).toBeNull();
    });

    it('should handle zero traffic gracefully', () => {
      const result = statsService.projectTimeToSampleSize({
        requiredSampleSize: 4000,
        dailyTrafficPerVariant: 0
      });

      expect(result.daysRequired).toBe(Infinity);
      expect(result.warning).toBeDefined();
    });
  });
});

describe('StatisticsService - Phase 1.5.2: Hypothesis Testing Engine', () => {
  let statsService;

  beforeEach(() => {
    statsService = new StatisticsService();
  });

  describe('twoProportionZTest', () => {
    it('should calculate correct p-value for clearly different proportions', () => {
      // Control: 50/1000 = 5%, Treatment: 80/1000 = 8%
      const result = statsService.twoProportionZTest({
        controlConversions: 50,
        controlTotal: 1000,
        treatmentConversions: 80,
        treatmentTotal: 1000,
        alpha: 0.05
      });

      expect(result.pValue).toBeLessThan(0.05);
      expect(result.isSignificant).toBe(true);
      expect(result.testStatistic).toBeGreaterThan(0);
    });

    it('should calculate correct p-value for equal proportions', () => {
      // Control: 50/1000 = 5%, Treatment: 50/1000 = 5%
      const result = statsService.twoProportionZTest({
        controlConversions: 50,
        controlTotal: 1000,
        treatmentConversions: 50,
        treatmentTotal: 1000,
        alpha: 0.05
      });

      expect(result.pValue).toBeGreaterThan(0.90);
      expect(result.isSignificant).toBe(false);
      expect(Math.abs(result.testStatistic)).toBeLessThan(0.1);
    });

    it('should return correct confidence interval structure', () => {
      const result = statsService.twoProportionZTest({
        controlConversions: 50,
        controlTotal: 1000,
        treatmentConversions: 80,
        treatmentTotal: 1000
      });

      expect(result).toHaveProperty('ciLower');
      expect(result).toHaveProperty('ciUpper');
      expect(result.ciLower).toBeLessThan(result.ciUpper);
    });

    it('should calculate 95% confidence interval correctly', () => {
      const result = statsService.twoProportionZTest({
        controlConversions: 50,
        controlTotal: 1000,
        treatmentConversions: 80,
        treatmentTotal: 1000,
        alpha: 0.05
      });

      // CI should not contain 0 if significant
      if (result.isSignificant) {
        expect(result.ciLower > 0 || result.ciUpper < 0).toBe(true);
      }
    });

    it('should return all required fields', () => {
      const result = statsService.twoProportionZTest({
        controlConversions: 50,
        controlTotal: 1000,
        treatmentConversions: 80,
        treatmentTotal: 1000
      });

      expect(result).toHaveProperty('pValue');
      expect(result).toHaveProperty('testStatistic');
      expect(result).toHaveProperty('ciLower');
      expect(result).toHaveProperty('ciUpper');
      expect(result).toHaveProperty('isSignificant');
      expect(result).toHaveProperty('controlRate');
      expect(result).toHaveProperty('treatmentRate');
    });

    it('should handle edge case: zero conversions in both groups', () => {
      const result = statsService.twoProportionZTest({
        controlConversions: 0,
        controlTotal: 1000,
        treatmentConversions: 0,
        treatmentTotal: 1000
      });

      expect(result.pValue).toBeGreaterThan(0.05);
      expect(result.isSignificant).toBe(false);
    });

    it('should handle edge case: all conversions in both groups', () => {
      const result = statsService.twoProportionZTest({
        controlConversions: 1000,
        controlTotal: 1000,
        treatmentConversions: 1000,
        treatmentTotal: 1000
      });

      expect(result.pValue).toBeGreaterThan(0.05);
      expect(result.isSignificant).toBe(false);
    });
  });

  describe('applyBonferroniCorrection', () => {
    it('should correctly adjust p-value for multiple comparisons', () => {
      const result = statsService.applyBonferroniCorrection({
        pValue: 0.03,
        numberOfTests: 3
      });

      expect(result.adjustedPValue).toBe(0.09);
      expect(result.adjustedAlpha).toBeCloseTo(0.0167, 3);
      expect(result.isSignificant).toBe(false); // 0.03 > 0.0167
    });

    it('should handle single test (no correction needed)', () => {
      const result = statsService.applyBonferroniCorrection({
        pValue: 0.03,
        numberOfTests: 1
      });

      expect(result.adjustedPValue).toBe(0.03);
      expect(result.adjustedAlpha).toBe(0.05);
      expect(result.isSignificant).toBe(true);
    });

    it('should cap adjusted p-value at 1.0', () => {
      const result = statsService.applyBonferroniCorrection({
        pValue: 0.5,
        numberOfTests: 3
      });

      expect(result.adjustedPValue).toBe(1.0);
    });
  });
});

describe('StatisticsService - Phase 1.5.3: Effect Size Calculation', () => {
  let statsService;

  beforeEach(() => {
    statsService = new StatisticsService();
  });

  describe('calculateEffectSize', () => {
    it('should calculate relative lift correctly', () => {
      const result = statsService.calculateEffectSize({
        controlRate: 0.05,
        treatmentRate: 0.06
      });

      expect(result.relativeLift).toBeCloseTo(0.20, 2); // 20% increase
      expect(result.absoluteLift).toBeCloseTo(0.01, 4);
    });

    it('should calculate Cohens h correctly', () => {
      const result = statsService.calculateEffectSize({
        controlRate: 0.05,
        treatmentRate: 0.06
      });

      expect(result.cohensH).toBeGreaterThan(0);
      expect(result.cohensH).toBeLessThan(0.5);
    });

    it('should handle negative lift (treatment worse than control)', () => {
      const result = statsService.calculateEffectSize({
        controlRate: 0.10,
        treatmentRate: 0.08
      });

      expect(result.relativeLift).toBeCloseTo(-0.20, 2); // -20%
      expect(result.absoluteLift).toBeCloseTo(-0.02, 4);
    });

    it('should return all required fields', () => {
      const result = statsService.calculateEffectSize({
        controlRate: 0.05,
        treatmentRate: 0.06
      });

      expect(result).toHaveProperty('relativeLift');
      expect(result).toHaveProperty('absoluteLift');
      expect(result).toHaveProperty('cohensH');
    });

    it('should handle edge case: control rate is 0', () => {
      const result = statsService.calculateEffectSize({
        controlRate: 0,
        treatmentRate: 0.05
      });

      // Relative lift is undefined when control is 0, but absolute lift should work
      expect(result.absoluteLift).toBe(0.05);
      expect(Number.isFinite(result.cohensH)).toBe(true);
    });

    it('should handle edge case: both rates are 0', () => {
      const result = statsService.calculateEffectSize({
        controlRate: 0,
        treatmentRate: 0
      });

      expect(result.relativeLift).toBe(0);
      expect(result.absoluteLift).toBe(0);
      expect(result.cohensH).toBe(0);
    });
  });

  describe('checkPracticalSignificance', () => {
    it('should warn when statistically significant but small effect (<5%)', () => {
      const result = statsService.checkPracticalSignificance({
        isStatisticallySignificant: true,
        relativeLift: 0.03 // 3% lift
      });

      expect(result.isPracticallySignificant).toBe(false);
      expect(result.warning).toBeDefined();
      expect(result.warning).toContain('statistically significant');
      expect(result.warning).toContain('5%');
    });

    it('should not warn when both statistically and practically significant', () => {
      const result = statsService.checkPracticalSignificance({
        isStatisticallySignificant: true,
        relativeLift: 0.15 // 15% lift
      });

      expect(result.isPracticallySignificant).toBe(true);
      expect(result.warning).toBeNull();
    });

    it('should not warn when not statistically significant', () => {
      const result = statsService.checkPracticalSignificance({
        isStatisticallySignificant: false,
        relativeLift: 0.03
      });

      expect(result.isPracticallySignificant).toBe(false);
      expect(result.warning).toBeNull();
    });

    it('should allow custom practical significance threshold', () => {
      const result = statsService.checkPracticalSignificance({
        isStatisticallySignificant: true,
        relativeLift: 0.08, // 8% lift
        threshold: 0.10 // 10% threshold
      });

      expect(result.isPracticallySignificant).toBe(false);
      expect(result.warning).toBeDefined();
    });
  });
});
