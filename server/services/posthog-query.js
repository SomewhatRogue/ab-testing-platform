/**
 * PostHog Query Service
 * Phase 1.3.4: Conversion Event Collection
 * Queries PostHog API for conversion events with date range filtering
 */

class PostHogQueryService {
  constructor(posthogClient, db = null) {
    this.client = posthogClient;
    this.db = db;
    this.maxRetries = 3;
  }

  /**
   * Convert date parameter to ISO string
   */
  _toISOString(date) {
    if (!date) return null;
    if (date instanceof Date) {
      return date.toISOString();
    }
    // Assume it's already a string
    return date;
  }

  /**
   * Query events from PostHog with filtering
   * @param {string} eventName - Event name to filter by
   * @param {Object} options - Query options
   * @param {string|Date} options.from - Start date (ISO string or Date object)
   * @param {string|Date} options.to - End date (ISO string or Date object)
   * @param {Array<string>} options.distinctIds - Array of user IDs to filter by
   * @returns {Array} - Array of events
   */
  async queryEvents(eventName, { from, to, distinctIds = [] }) {
    try {
      const query = {
        kind: 'EventsQuery',
        select: ['event', 'timestamp', 'distinct_id', 'properties'],
        event: eventName,
        after: this._toISOString(from),
        before: this._toISOString(to),
        properties: []
      };

      // Add distinct_id filter if provided
      if (distinctIds && distinctIds.length > 0) {
        query.properties.push({
          key: 'distinct_id',
          operator: 'in',
          value: distinctIds
        });
      }

      const response = await this._queryWithRetry(async () => {
        return await this.client.query(query);
      });

      if (!response) {
        return [];
      }

      return response.results || [];
    } catch (error) {
      console.error('PostHog query error:', error.message);
      return [];
    }
  }

  /**
   * Get conversion events for a specific test
   * @param {number} testId - Test ID
   * @param {string} metricEventName - Event name to track (e.g., 'purchase')
   * @param {Object} options - Query options
   * @param {string|Date} options.from - Start date
   * @param {string|Date} options.to - End date
   * @returns {Array} - Array of conversion events with user_id, variant_id, event_timestamp
   */
  async getConversionsForTest(testId, metricEventName, { from, to }) {
    if (!this.db) {
      throw new Error('Database connection required for getConversionsForTest');
    }

    try {
      // 1. Get all users assigned to this test
      const stmt = this.db.db.prepare(`
        SELECT
          a.user_id,
          a.variant_id,
          v.name as variant_name
        FROM assignments a
        JOIN variants v ON a.variant_id = v.id
        WHERE a.test_id = ?
      `);

      const assignments = stmt.all(testId);

      // If no users assigned yet, return empty array
      if (!assignments || assignments.length === 0) {
        return [];
      }

      // 2. Get list of user IDs
      const userIds = assignments.map(a => a.user_id);

      // 3. Query PostHog for conversion events from those users
      const events = await this.queryEvents(metricEventName, {
        from,
        to,
        distinctIds: userIds
      });

      // 4. Join events with assignment data
      const assignmentMap = new Map();
      assignments.forEach(a => {
        assignmentMap.set(a.user_id, {
          variant_id: a.variant_id,
          variant_name: a.variant_name
        });
      });

      const conversions = events.map(event => {
        const assignment = assignmentMap.get(event.distinct_id);
        return {
          user_id: event.distinct_id,
          variant_id: assignment.variant_id,
          variant_name: assignment.variant_name,
          event_timestamp: event.timestamp,
          properties: event.properties || {}
        };
      });

      return conversions;
    } catch (error) {
      console.error('Error getting conversions for test:', error.message);
      return [];
    }
  }

  /**
   * Query with retry logic for rate limiting
   * @param {Function} queryFn - Async function to execute
   * @param {number} maxRetries - Maximum number of retries
   * @returns {Promise} - Query result or null if all retries exhausted
   */
  async _queryWithRetry(queryFn, maxRetries = 3) {
    let lastError = null;

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        return await queryFn();
      } catch (error) {
        lastError = error;

        // Only retry on 429 (rate limit) errors
        if (error.status !== 429) {
          console.error('Non-retryable error:', error.message);
          return null;
        }

        // Don't wait after the last attempt
        if (attempt < maxRetries - 1) {
          // Exponential backoff: 1s, 2s, 4s
          const delay = Math.pow(2, attempt) * 1000;
          console.log(`Rate limited. Retrying in ${delay}ms... (attempt ${attempt + 1}/${maxRetries})`);
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }

    console.error('Max retries exhausted:', lastError?.message);
    return null;
  }
}

export default PostHogQueryService;
