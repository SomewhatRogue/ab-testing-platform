import { describe, it, expect, beforeEach } from '@jest/globals';
import PostHogService from '../../server/services/posthog.js';

describe('PostHog Authentication & Connection', () => {
  let posthogService;

  beforeEach(() => {
    posthogService = new PostHogService();
  });

  describe('Configuration', () => {
    it('should initialize with API key and project ID', () => {
      posthogService.configure({
        apiKey: 'test-api-key',
        projectId: 'test-project-id',
        host: 'https://app.posthog.com'
      });

      expect(posthogService.isConfigured()).toBe(true);
    });

    it('should validate API credentials format', () => {
      expect(() => {
        posthogService.configure({
          apiKey: '',
          projectId: 'project-123'
        });
      }).toThrow('API key is required');

      expect(() => {
        posthogService.configure({
          apiKey: 'valid-key',
          projectId: ''
        });
      }).toThrow('Project ID is required');
    });

    it('should return connection status', () => {
      expect(posthogService.getConnectionStatus()).toEqual({
        connected: false,
        lastSync: null,
        error: null
      });

      posthogService.configure({
        apiKey: 'test-key',
        projectId: 'test-project',
        host: 'https://app.posthog.com'
      });

      const status = posthogService.getConnectionStatus();
      expect(status.connected).toBe(true);
    });
  });

  describe('Project Metadata', () => {
    it('should validate connection by fetching project metadata', async () => {
      posthogService.configure({
        apiKey: 'mock-api-key',
        projectId: 'mock-project-id',
        host: 'https://app.posthog.com'
      });

      // Mock successful connection
      const metadata = await posthogService.verifyConnection();

      expect(metadata).toBeDefined();
      expect(metadata.valid).toBe(true);
    });

    it('should handle invalid credentials gracefully', async () => {
      posthogService.configure({
        apiKey: 'invalid-key',
        projectId: 'invalid-project',
        host: 'https://app.posthog.com'
      });

      const metadata = await posthogService.verifyConnection();

      expect(metadata.valid).toBe(false);
      expect(metadata.error).toBeDefined();
    });

    it('should fetch available events list', async () => {
      posthogService.configure({
        apiKey: 'mock-api-key',
        projectId: 'mock-project-id',
        host: 'https://app.posthog.com'
      });

      const events = await posthogService.getAvailableEvents();

      expect(Array.isArray(events)).toBe(true);
    });
  });

  describe('Event Tracking', () => {
    beforeEach(() => {
      posthogService.configure({
        apiKey: 'mock-api-key',
        projectId: 'mock-project-id',
        host: 'https://app.posthog.com'
      });
    });

    it('should track experiment assignment event', async () => {
      const result = await posthogService.trackAssignment({
        testId: 'test-123',
        variantId: 'variant-a',
        userId: 'user-xyz',
        variantName: 'Control'
      });

      expect(result.success).toBe(true);
    });

    it('should query events with filters', async () => {
      const events = await posthogService.queryEvents({
        eventName: 'button_clicked',
        startDate: '2024-01-01',
        endDate: '2024-01-31'
      });

      expect(Array.isArray(events)).toBe(true);
    });

    it('should get event counts for last 30 days', async () => {
      const counts = await posthogService.getEventCounts('signup', 30);

      expect(counts).toBeDefined();
      expect(typeof counts.total).toBe('number');
    });
  });

  describe('User Properties', () => {
    beforeEach(() => {
      posthogService.configure({
        apiKey: 'mock-api-key',
        projectId: 'mock-project-id',
        host: 'https://app.posthog.com'
      });
    });

    it('should set user property for variant assignment', async () => {
      const result = await posthogService.setUserProperty({
        userId: 'user-123',
        property: 'test_homepage_cta_variant',
        value: 'variant_a'
      });

      expect(result.success).toBe(true);
    });
  });

  describe('Error Handling', () => {
    it('should throw error when tracking without configuration', async () => {
      const unconfiguredService = new PostHogService();

      await expect(
        unconfiguredService.trackAssignment({
          testId: 'test-123',
          variantId: 'variant-a',
          userId: 'user-xyz',
          variantName: 'Control'
        })
      ).rejects.toThrow('PostHog not configured');
    });

    it('should return error status on network failures', async () => {
      posthogService.configure({
        apiKey: 'test-key',
        projectId: 'test-project',
        host: 'https://invalid-host-that-doesnt-exist.com'
      });

      const metadata = await posthogService.verifyConnection();
      expect(metadata.valid).toBe(false);
    });
  });
});
