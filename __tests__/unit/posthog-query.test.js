/**
 * Unit tests for PostHog Query Service
 * Phase 1.3.4: Conversion Event Collection
 * Tests querying PostHog API for conversion events with date range filtering
 */

import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import PostHogQueryService from '../../server/services/posthog-query.js';

describe('PostHogQueryService', () => {
  let service;
  let mockPostHogClient;

  beforeEach(() => {
    // Mock PostHog client
    mockPostHogClient = {
      query: jest.fn()
    };

    service = new PostHogQueryService(mockPostHogClient);
  });

  describe('queryEvents', () => {
    it('should query events by event name', async () => {
      const mockEvents = [
        {
          event: 'purchase',
          distinct_id: 'user-123',
          timestamp: '2025-01-05T10:00:00Z',
          properties: {}
        }
      ];

      mockPostHogClient.query.mockResolvedValue({ results: mockEvents });

      const result = await service.queryEvents('purchase', {
        from: '2025-01-01',
        to: '2025-01-07',
        distinctIds: ['user-123']
      });

      expect(mockPostHogClient.query).toHaveBeenCalled();
      expect(result).toEqual(mockEvents);
    });

    it('should filter events by date range (from/to timestamps)', async () => {
      const mockEvents = [
        {
          event: 'signup',
          distinct_id: 'user-456',
          timestamp: '2025-01-05T14:30:00Z',
          properties: {}
        }
      ];

      mockPostHogClient.query.mockResolvedValue({ results: mockEvents });

      await service.queryEvents('signup', {
        from: '2025-01-01T00:00:00Z',
        to: '2025-01-07T23:59:59Z',
        distinctIds: ['user-456']
      });

      const queryCall = mockPostHogClient.query.mock.calls[0][0];

      // Should include date filters in query
      expect(queryCall).toMatchObject({
        kind: 'EventsQuery',
        after: '2025-01-01T00:00:00Z',
        before: '2025-01-07T23:59:59Z'
      });
    });

    it('should filter events to only include specific user IDs', async () => {
      const mockEvents = [
        {
          event: 'button_click',
          distinct_id: 'user-1',
          timestamp: '2025-01-05T10:00:00Z',
          properties: {}
        }
      ];

      mockPostHogClient.query.mockResolvedValue({ results: mockEvents });

      await service.queryEvents('button_click', {
        from: '2025-01-01',
        to: '2025-01-07',
        distinctIds: ['user-1', 'user-2', 'user-3']
      });

      const queryCall = mockPostHogClient.query.mock.calls[0][0];

      // Should filter by distinct IDs
      expect(queryCall.properties).toContainEqual({
        key: 'distinct_id',
        operator: 'in',
        value: ['user-1', 'user-2', 'user-3']
      });
    });

    it('should handle PostHog API rate limits (429 responses) with exponential backoff', async () => {
      const rateLimitError = new Error('Rate limit exceeded');
      rateLimitError.status = 429;

      // Fail twice, succeed on third attempt
      mockPostHogClient.query
        .mockRejectedValueOnce(rateLimitError)
        .mockRejectedValueOnce(rateLimitError)
        .mockResolvedValueOnce({ results: [] });

      const result = await service.queryEvents('purchase', {
        from: '2025-01-01',
        to: '2025-01-07',
        distinctIds: ['user-123']
      });

      // Should have retried 3 times total
      expect(mockPostHogClient.query).toHaveBeenCalledTimes(3);
      expect(result).toEqual([]);
    });

    it('should handle PostHog API errors gracefully (return empty results, dont crash)', async () => {
      mockPostHogClient.query.mockRejectedValue(new Error('Network error'));

      const result = await service.queryEvents('purchase', {
        from: '2025-01-01',
        to: '2025-01-07',
        distinctIds: ['user-123']
      });

      // Should return empty array instead of throwing
      expect(result).toEqual([]);
    });

    it('should handle empty results from PostHog', async () => {
      mockPostHogClient.query.mockResolvedValue({ results: [] });

      const result = await service.queryEvents('rare_event', {
        from: '2025-01-01',
        to: '2025-01-07',
        distinctIds: ['user-123']
      });

      expect(result).toEqual([]);
    });

    it('should handle Date objects as from/to parameters', async () => {
      mockPostHogClient.query.mockResolvedValue({ results: [] });

      const fromDate = new Date('2025-01-01T00:00:00Z');
      const toDate = new Date('2025-01-07T23:59:59Z');

      await service.queryEvents('signup', {
        from: fromDate,
        to: toDate,
        distinctIds: ['user-123']
      });

      const queryCall = mockPostHogClient.query.mock.calls[0][0];

      // Should convert Date objects to ISO strings
      expect(queryCall.after).toBe('2025-01-01T00:00:00.000Z');
      expect(queryCall.before).toBe('2025-01-07T23:59:59.000Z');
    });
  });

  describe('getConversionsForTest', () => {
    it('should get all users assigned to a test', async () => {
      const mockDb = {
        db: {
          prepare: jest.fn().mockReturnValue({
            all: jest.fn().mockReturnValue([
              { user_id: 'user-1', variant_id: 1, variant_name: 'Control' },
              { user_id: 'user-2', variant_id: 2, variant_name: 'Treatment' }
            ])
          })
        }
      };

      mockPostHogClient.query.mockResolvedValue({ results: [] });

      const serviceWithDb = new PostHogQueryService(mockPostHogClient, mockDb);

      await serviceWithDb.getConversionsForTest(1, 'purchase', {
        from: '2025-01-01',
        to: '2025-01-07'
      });

      // Should query assignments table
      expect(mockDb.db.prepare).toHaveBeenCalledWith(
        expect.stringContaining('SELECT')
      );
    });

    it('should query PostHog for conversion events from assigned users', async () => {
      const mockDb = {
        db: {
          prepare: jest.fn().mockReturnValue({
            all: jest.fn().mockReturnValue([
              { user_id: 'user-1', variant_id: 1, variant_name: 'Control' },
              { user_id: 'user-2', variant_id: 2, variant_name: 'Treatment' }
            ])
          })
        }
      };

      mockPostHogClient.query.mockResolvedValue({
        results: [
          {
            event: 'purchase',
            distinct_id: 'user-1',
            timestamp: '2025-01-05T10:00:00Z',
            properties: {}
          }
        ]
      });

      const serviceWithDb = new PostHogQueryService(mockPostHogClient, mockDb);

      const result = await serviceWithDb.getConversionsForTest(1, 'purchase', {
        from: '2025-01-01',
        to: '2025-01-07'
      });

      // Should query PostHog with user IDs
      expect(mockPostHogClient.query).toHaveBeenCalledWith(
        expect.objectContaining({
          properties: expect.arrayContaining([
            expect.objectContaining({
              key: 'distinct_id',
              value: ['user-1', 'user-2']
            })
          ])
        })
      );
    });

    it('should return events with user_id, variant_id, and event_timestamp', async () => {
      const mockDb = {
        db: {
          prepare: jest.fn().mockReturnValue({
            all: jest.fn().mockReturnValue([
              { user_id: 'user-1', variant_id: 1, variant_name: 'Control' },
              { user_id: 'user-2', variant_id: 2, variant_name: 'Treatment' }
            ])
          })
        }
      };

      mockPostHogClient.query.mockResolvedValue({
        results: [
          {
            event: 'purchase',
            distinct_id: 'user-1',
            timestamp: '2025-01-05T10:00:00Z',
            properties: { amount: 99.99 }
          }
        ]
      });

      const serviceWithDb = new PostHogQueryService(mockPostHogClient, mockDb);

      const result = await serviceWithDb.getConversionsForTest(1, 'purchase', {
        from: '2025-01-01',
        to: '2025-01-07'
      });

      expect(result).toEqual([
        {
          user_id: 'user-1',
          variant_id: 1,
          variant_name: 'Control',
          event_timestamp: '2025-01-05T10:00:00Z',
          properties: { amount: 99.99 }
        }
      ]);
    });

    it('should handle tests with no assignments yet', async () => {
      const mockDb = {
        db: {
          prepare: jest.fn().mockReturnValue({
            all: jest.fn().mockReturnValue([])
          })
        }
      };

      const serviceWithDb = new PostHogQueryService(mockPostHogClient, mockDb);

      const result = await serviceWithDb.getConversionsForTest(1, 'purchase', {
        from: '2025-01-01',
        to: '2025-01-07'
      });

      // Should return empty array, not crash
      expect(result).toEqual([]);
      // Should not query PostHog if no users assigned
      expect(mockPostHogClient.query).not.toHaveBeenCalled();
    });
  });

  describe('_queryWithRetry', () => {
    it('should retry failed requests with exponential backoff', async () => {
      const error429 = new Error('Rate limit');
      error429.status = 429;

      let attempt = 0;
      const mockQueryFn = jest.fn(async () => {
        attempt++;
        if (attempt < 3) {
          throw error429;
        }
        return { success: true };
      });

      const result = await service._queryWithRetry(mockQueryFn, 3);

      expect(mockQueryFn).toHaveBeenCalledTimes(3);
      expect(result).toEqual({ success: true });
    });

    it('should give up after max retries', async () => {
      const error429 = new Error('Rate limit');
      error429.status = 429;

      const mockQueryFn = jest.fn().mockRejectedValue(error429);

      const result = await service._queryWithRetry(mockQueryFn, 3);

      expect(mockQueryFn).toHaveBeenCalledTimes(3);
      // Should return null or empty result after exhausting retries
      expect(result).toBeNull();
    });

    it('should only retry on 429 errors, not other errors', async () => {
      const networkError = new Error('Network error');

      const mockQueryFn = jest.fn().mockRejectedValue(networkError);

      const result = await service._queryWithRetry(mockQueryFn, 3);

      // Should not retry for non-429 errors
      expect(mockQueryFn).toHaveBeenCalledTimes(1);
      expect(result).toBeNull();
    });
  });
});
