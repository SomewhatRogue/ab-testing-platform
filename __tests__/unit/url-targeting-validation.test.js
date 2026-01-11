/**
 * Tests for URL Targeting Backend Validation
 * Phase 2: URL-Based Targeting
 */

import { describe, it, expect } from '@jest/globals';
import { validateUrlTargeting } from '../../server/utils/url-targeting.js';

describe('URL Targeting Validation', () => {
  it('should accept valid targeting disabled', () => {
    const targeting = {
      enabled: false,
      matchType: 'exact',
      includePatterns: [],
      excludePatterns: [],
      caseSensitive: false
    };
    const result = validateUrlTargeting(targeting);
    expect(result.valid).toBe(true);
  });

  it('should accept null or undefined targeting', () => {
    expect(validateUrlTargeting(null).valid).toBe(true);
    expect(validateUrlTargeting(undefined).valid).toBe(true);
  });

  it('should accept valid exact match configuration', () => {
    const targeting = {
      enabled: true,
      matchType: 'exact',
      includePatterns: ['/pricing', '/about'],
      excludePatterns: [],
      caseSensitive: false
    };
    const result = validateUrlTargeting(targeting);
    expect(result.valid).toBe(true);
  });

  it('should accept valid wildcard match configuration', () => {
    const targeting = {
      enabled: true,
      matchType: 'wildcard',
      includePatterns: ['/blog/*', '/products/*/details'],
      excludePatterns: ['/blog/admin'],
      caseSensitive: false
    };
    const result = validateUrlTargeting(targeting);
    expect(result.valid).toBe(true);
  });

  it('should accept valid regex match configuration', () => {
    const targeting = {
      enabled: true,
      matchType: 'regex',
      includePatterns: ['^/products/[0-9]+$', '^/blog/[0-9]{4}/[0-9]{2}/.*$'],
      excludePatterns: [],
      caseSensitive: false
    };
    const result = validateUrlTargeting(targeting);
    expect(result.valid).toBe(true);
  });

  it('should accept valid contains match configuration', () => {
    const targeting = {
      enabled: true,
      matchType: 'contains',
      includePatterns: ['checkout', 'pricing'],
      excludePatterns: ['admin'],
      caseSensitive: false
    };
    const result = validateUrlTargeting(targeting);
    expect(result.valid).toBe(true);
  });

  it('should reject when enabled but no include patterns', () => {
    const targeting = {
      enabled: true,
      matchType: 'exact',
      includePatterns: [],
      excludePatterns: [],
      caseSensitive: false
    };
    const result = validateUrlTargeting(targeting);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('At least one include pattern required');
  });

  it('should reject invalid regex patterns', () => {
    const targeting = {
      enabled: true,
      matchType: 'regex',
      includePatterns: ['^/products/[0-9]+$', '[invalid(regex'],
      excludePatterns: [],
      caseSensitive: false
    };
    const result = validateUrlTargeting(targeting);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('Invalid regex pattern');
  });

  it('should reject invalid regex in exclude patterns', () => {
    const targeting = {
      enabled: true,
      matchType: 'regex',
      includePatterns: ['^/products/[0-9]+$'],
      excludePatterns: ['[invalid('],
      caseSensitive: false
    };
    const result = validateUrlTargeting(targeting);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('Invalid regex pattern');
  });

  it('should accept valid regex with special characters', () => {
    const targeting = {
      enabled: true,
      matchType: 'regex',
      includePatterns: ['^/api/v[0-9]+/users/[a-zA-Z0-9_-]+$'],
      excludePatterns: [],
      caseSensitive: false
    };
    const result = validateUrlTargeting(targeting);
    expect(result.valid).toBe(true);
  });

  it('should handle missing includePatterns field', () => {
    const targeting = {
      enabled: true,
      matchType: 'exact',
      excludePatterns: [],
      caseSensitive: false
    };
    const result = validateUrlTargeting(targeting);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('At least one include pattern required');
  });

  it('should accept empty exclude patterns', () => {
    const targeting = {
      enabled: true,
      matchType: 'exact',
      includePatterns: ['/pricing'],
      excludePatterns: [],
      caseSensitive: false
    };
    const result = validateUrlTargeting(targeting);
    expect(result.valid).toBe(true);
  });

  it('should accept missing exclude patterns', () => {
    const targeting = {
      enabled: true,
      matchType: 'exact',
      includePatterns: ['/pricing'],
      caseSensitive: false
    };
    const result = validateUrlTargeting(targeting);
    expect(result.valid).toBe(true);
  });
});
