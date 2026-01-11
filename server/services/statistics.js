/**
 * Statistical Analysis Service
 *
 * Implements:
 * - Phase 1.5.1: Sample Size Calculator (two-proportion z-test power analysis)
 * - Phase 1.5.2: Hypothesis Testing Engine (z-test, Bonferroni correction)
 * - Phase 1.5.3: Effect Size Calculation (relative lift, Cohen's h)
 */

import jstat from 'jstat';

class StatisticsService {
  /**
   * Phase 1.5.1: Calculate required sample size for two-proportion z-test
   *
   * Formula: n = (Z_alpha/2 + Z_beta)^2 * (p1(1-p1) + p2(1-p2)) / (p1-p2)^2
   * where:
   *   - p1 = baseline conversion rate
   *   - p2 = baseline + MDE (minimum detectable effect)
   *   - Z_alpha/2 = critical value for two-tailed test at alpha significance
   *   - Z_beta = critical value for power (1 - beta)
   *
   * @param {Object} params
   * @param {number} params.baselineRate - Baseline conversion rate (0-1)
   * @param {number} params.mde - Minimum detectable effect (absolute difference)
   * @param {number} [params.alpha=0.05] - Significance level (Type I error rate)
   * @param {number} [params.power=0.80] - Statistical power (1 - Type II error rate)
   * @returns {Object} Sample size calculation results
   */
  calculateSampleSize({ baselineRate, mde, alpha = 0.05, power = 0.80 }) {
    // Validation
    if (baselineRate < 0 || baselineRate > 1) {
      throw new Error('Baseline rate must be between 0 and 1');
    }
    if (alpha <= 0 || alpha >= 1) {
      throw new Error('Alpha must be between 0 and 1');
    }
    if (power <= 0 || power >= 1) {
      throw new Error('Power must be between 0 and 1');
    }

    const p1 = baselineRate;
    const p2 = baselineRate + mde;

    // Ensure p2 is within valid range
    const clampedP2 = Math.max(0, Math.min(1, p2));

    // Calculate critical values using jstat
    const zAlphaOver2 = jstat.normal.inv(1 - alpha / 2, 0, 1); // Two-tailed
    const zBeta = jstat.normal.inv(power, 0, 1);

    // Calculate pooled variance components
    const variance1 = p1 * (1 - p1);
    const variance2 = clampedP2 * (1 - clampedP2);

    // Calculate effect size (denominator)
    const effectSize = Math.abs(p1 - clampedP2);

    // Avoid division by zero
    if (effectSize === 0) {
      return {
        sampleSizePerVariant: Infinity,
        totalSampleSize: Infinity,
        baselineRate: p1,
        treatmentRate: clampedP2,
        mde: mde,
        alpha: alpha,
        power: power
      };
    }

    // Calculate sample size per variant
    const numerator = Math.pow(zAlphaOver2 + zBeta, 2) * (variance1 + variance2);
    const denominator = Math.pow(effectSize, 2);
    const sampleSizePerVariant = Math.ceil(numerator / denominator);

    return {
      sampleSizePerVariant,
      totalSampleSize: sampleSizePerVariant * 2,
      baselineRate: p1,
      treatmentRate: clampedP2,
      mde: mde,
      alpha: alpha,
      power: power
    };
  }

  /**
   * Project time required to reach sample size based on traffic
   *
   * @param {Object} params
   * @param {number} params.requiredSampleSize - Required sample size per variant
   * @param {number} params.dailyTrafficPerVariant - Expected daily users per variant
   * @returns {Object} Time projection with warnings
   */
  projectTimeToSampleSize({ requiredSampleSize, dailyTrafficPerVariant }) {
    if (dailyTrafficPerVariant === 0) {
      return {
        daysRequired: Infinity,
        weeksRequired: Infinity,
        warning: 'No traffic detected. Cannot project timeline.'
      };
    }

    const daysRequired = Math.ceil(requiredSampleSize / dailyTrafficPerVariant);
    const weeksRequired = daysRequired / 7;

    const warning = daysRequired > 90
      ? `Warning: This test will require approximately ${daysRequired} days (${weeksRequired.toFixed(1)} weeks) to reach the required sample size, which exceeds the recommended 90-day limit. Consider increasing traffic allocation or accepting a larger MDE.`
      : null;

    return {
      daysRequired,
      weeksRequired,
      warning
    };
  }

  /**
   * Phase 1.5.2: Perform two-proportion z-test
   *
   * Tests the null hypothesis that two proportions are equal.
   * Formula: z = (p1 - p2) / sqrt(p_pooled * (1-p_pooled) * (1/n1 + 1/n2))
   *
   * @param {Object} params
   * @param {number} params.controlConversions - Number of conversions in control
   * @param {number} params.controlTotal - Total users in control
   * @param {number} params.treatmentConversions - Number of conversions in treatment
   * @param {number} params.treatmentTotal - Total users in treatment
   * @param {number} [params.alpha=0.05] - Significance level
   * @returns {Object} Test results including p-value, CI, and significance
   */
  twoProportionZTest({
    controlConversions,
    controlTotal,
    treatmentConversions,
    treatmentTotal,
    alpha = 0.05
  }) {
    // Calculate proportions
    const p1 = controlConversions / controlTotal;
    const p2 = treatmentConversions / treatmentTotal;

    // Calculate pooled proportion
    const pPooled = (controlConversions + treatmentConversions) / (controlTotal + treatmentTotal);

    // Calculate standard error
    const se = Math.sqrt(pPooled * (1 - pPooled) * (1 / controlTotal + 1 / treatmentTotal));

    // Calculate test statistic
    let testStatistic = 0;
    if (se > 0) {
      testStatistic = (p2 - p1) / se;
    }

    // Calculate two-tailed p-value
    const pValue = 2 * (1 - jstat.normal.cdf(Math.abs(testStatistic), 0, 1));

    // Determine significance
    const isSignificant = pValue < alpha;

    // Calculate 95% confidence interval for difference in proportions
    const zCritical = jstat.normal.inv(1 - alpha / 2, 0, 1);

    // Standard error for CI (use unpooled)
    const seCI = Math.sqrt(
      (p1 * (1 - p1)) / controlTotal +
      (p2 * (1 - p2)) / treatmentTotal
    );

    const difference = p2 - p1;
    const ciLower = difference - zCritical * seCI;
    const ciUpper = difference + zCritical * seCI;

    return {
      pValue,
      testStatistic,
      ciLower,
      ciUpper,
      isSignificant,
      controlRate: p1,
      treatmentRate: p2,
      alpha
    };
  }

  /**
   * Apply Bonferroni correction for multiple hypothesis testing
   *
   * @param {Object} params
   * @param {number} params.pValue - Original p-value
   * @param {number} params.numberOfTests - Number of simultaneous tests
   * @param {number} [params.alpha=0.05] - Original significance level
   * @returns {Object} Adjusted p-value and significance
   */
  applyBonferroniCorrection({ pValue, numberOfTests, alpha = 0.05 }) {
    const adjustedAlpha = alpha / numberOfTests;
    const adjustedPValue = Math.min(1.0, pValue * numberOfTests);
    const isSignificant = pValue < adjustedAlpha;

    return {
      adjustedPValue,
      adjustedAlpha,
      isSignificant,
      originalPValue: pValue,
      numberOfTests
    };
  }

  /**
   * Phase 1.5.3: Calculate effect size metrics
   *
   * @param {Object} params
   * @param {number} params.controlRate - Control group conversion rate
   * @param {number} params.treatmentRate - Treatment group conversion rate
   * @returns {Object} Effect size metrics
   */
  calculateEffectSize({ controlRate, treatmentRate }) {
    // Relative lift (% change from control)
    let relativeLift = 0;
    if (controlRate === 0 && treatmentRate === 0) {
      relativeLift = 0;
    } else if (controlRate === 0) {
      relativeLift = Infinity;
    } else {
      relativeLift = (treatmentRate - controlRate) / controlRate;
    }

    // Absolute lift
    const absoluteLift = treatmentRate - controlRate;

    // Cohen's h: 2 * (arcsin(sqrt(p1)) - arcsin(sqrt(p2)))
    const cohensH = 2 * (
      Math.asin(Math.sqrt(treatmentRate)) -
      Math.asin(Math.sqrt(controlRate))
    );

    return {
      relativeLift: Number.isFinite(relativeLift) ? relativeLift : null,
      absoluteLift,
      cohensH
    };
  }

  /**
   * Check practical significance
   *
   * @param {Object} params
   * @param {boolean} params.isStatisticallySignificant - Whether result is statistically significant
   * @param {number} params.relativeLift - Relative lift (% change)
   * @param {number} [params.threshold=0.05] - Minimum practical significance threshold (5%)
   * @returns {Object} Practical significance check
   */
  checkPracticalSignificance({
    isStatisticallySignificant,
    relativeLift,
    threshold = 0.05
  }) {
    const absoluteRelativeLift = Math.abs(relativeLift || 0);
    const isPracticallySignificant = absoluteRelativeLift >= threshold;

    let warning = null;
    if (isStatisticallySignificant && !isPracticallySignificant) {
      warning = `This result is statistically significant but the effect size is small (${(absoluteRelativeLift * 100).toFixed(1)}% lift). Consider whether this improvement is meaningful for your business goals. Generally, a lift of at least ${(threshold * 100).toFixed(0)}% is considered practically significant.`;
    }

    return {
      isPracticallySignificant,
      warning,
      threshold
    };
  }

  /**
   * Comprehensive statistical analysis for a test
   *
   * Combines all statistical methods to provide complete analysis
   *
   * @param {Object} params
   * @param {number} params.controlConversions
   * @param {number} params.controlTotal
   * @param {number} params.treatmentConversions
   * @param {number} params.treatmentTotal
   * @param {number} [params.alpha=0.05]
   * @param {number} [params.numberOfMetrics=1] - For Bonferroni correction
   * @returns {Object} Complete statistical analysis
   */
  analyzeTest({
    controlConversions,
    controlTotal,
    treatmentConversions,
    treatmentTotal,
    alpha = 0.05,
    numberOfMetrics = 1
  }) {
    // Hypothesis test
    const zTest = this.twoProportionZTest({
      controlConversions,
      controlTotal,
      treatmentConversions,
      treatmentTotal,
      alpha
    });

    // Apply Bonferroni correction if multiple metrics
    let bonferroni = null;
    if (numberOfMetrics > 1) {
      bonferroni = this.applyBonferroniCorrection({
        pValue: zTest.pValue,
        numberOfTests: numberOfMetrics,
        alpha
      });
    }

    // Effect size
    const effectSize = this.calculateEffectSize({
      controlRate: zTest.controlRate,
      treatmentRate: zTest.treatmentRate
    });

    // Practical significance
    const practicalSignificance = this.checkPracticalSignificance({
      isStatisticallySignificant: bonferroni ? bonferroni.isSignificant : zTest.isSignificant,
      relativeLift: effectSize.relativeLift
    });

    return {
      hypothesis_test: zTest,
      bonferroni_correction: bonferroni,
      effect_size: effectSize,
      practical_significance: practicalSignificance
    };
  }
}

export default StatisticsService;
