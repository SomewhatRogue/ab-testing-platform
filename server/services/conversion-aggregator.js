/**
 * Conversion Aggregator Service
 * Phase 1.3.4: Conversion Event Collection
 * Aggregates conversion data for display in dashboard
 */

class ConversionAggregator {
  constructor() {
    // No state needed - pure functions
  }

  /**
   * Extract date (YYYY-MM-DD) from ISO timestamp
   */
  _extractDate(isoTimestamp) {
    return isoTimestamp.split('T')[0];
  }

  /**
   * Aggregate conversion data for display
   * @param {Array} assignments - Array of { user_id, variant_id, variant_name }
   * @param {Array} conversionEvents - Array of { user_id, variant_id, event_timestamp }
   * @returns {Object} - Aggregated results by variant
   */
  aggregateResults(assignments, conversionEvents) {
    // Handle empty inputs
    if (!assignments || assignments.length === 0) {
      return {
        variants: [],
        summary: {
          total_users: 0,
          total_conversions: 0,
          overall_conversion_rate: 0
        }
      };
    }

    // Create a set of unique users who converted (to handle multiple conversions from same user)
    const convertedUsers = new Set();
    conversionEvents.forEach(event => {
      convertedUsers.add(event.user_id);
    });

    // Group assignments by variant
    const variantMap = new Map();

    assignments.forEach(assignment => {
      const variantKey = assignment.variant_id;

      if (!variantMap.has(variantKey)) {
        variantMap.set(variantKey, {
          variant_id: assignment.variant_id,
          variant_name: assignment.variant_name,
          users: new Set(),
          converted_users: new Set(),
          conversions_by_date: new Map()
        });
      }

      const variant = variantMap.get(variantKey);
      variant.users.add(assignment.user_id);
    });

    // Add conversion data
    conversionEvents.forEach(event => {
      const variantKey = event.variant_id;
      const variant = variantMap.get(variantKey);

      if (variant) {
        // Track unique converted users
        variant.converted_users.add(event.user_id);

        // Track conversions by date
        const date = this._extractDate(event.event_timestamp);
        if (!variant.conversions_by_date.has(date)) {
          variant.conversions_by_date.set(date, new Set());
        }
        variant.conversions_by_date.get(date).add(event.user_id);
      }
    });

    // Build results array
    const variants = [];

    variantMap.forEach((variantData, variantId) => {
      const total_users = variantData.users.size;
      const conversions = variantData.converted_users.size;
      const conversion_rate = total_users > 0 ? conversions / total_users : 0;

      // Build daily stats
      const daily_stats = [];
      variantData.conversions_by_date.forEach((users, date) => {
        daily_stats.push({
          date: date,
          conversions: users.size
        });
      });

      // Sort daily stats by date
      daily_stats.sort((a, b) => a.date.localeCompare(b.date));

      variants.push({
        variant_id: variantData.variant_id,
        variant_name: variantData.variant_name,
        total_users,
        conversions,
        conversion_rate,
        daily_stats
      });
    });

    // Sort variants with Control first
    variants.sort((a, b) => {
      if (a.variant_name === 'Control') return -1;
      if (b.variant_name === 'Control') return 1;
      return a.variant_id - b.variant_id;
    });

    // Calculate summary
    const total_users = assignments.length;
    const total_conversions = convertedUsers.size;
    const overall_conversion_rate = total_users > 0 ? total_conversions / total_users : 0;

    return {
      variants,
      summary: {
        total_users,
        total_conversions,
        overall_conversion_rate
      }
    };
  }
}

export default ConversionAggregator;
