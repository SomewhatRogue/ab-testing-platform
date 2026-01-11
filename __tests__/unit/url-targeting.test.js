/**
 * Tests for URL Targeting Pattern Matching
 * Phase 2: URL-Based Targeting
 */

import { describe, it, expect } from '@jest/globals';
import {
  matchPattern,
  checkUrlMatch,
  normalizeUrl
} from '../../client/src/utils/url-matching.js';

describe('URL Normalization', () => {
  it('should extract pathname from URL', () => {
    expect(normalizeUrl('https://example.com/pricing')).toBe('/pricing');
    expect(normalizeUrl('http://example.com/blog/post-1')).toBe('/blog/post-1');
  });

  it('should ignore query parameters', () => {
    expect(normalizeUrl('https://example.com/pricing?foo=bar&baz=qux')).toBe('/pricing');
    expect(normalizeUrl('http://example.com/blog?page=2')).toBe('/blog');
  });

  it('should ignore hash fragments', () => {
    expect(normalizeUrl('https://example.com/pricing#section')).toBe('/pricing');
    expect(normalizeUrl('http://example.com/docs#api')).toBe('/docs');
  });

  it('should handle URLs without protocol', () => {
    expect(normalizeUrl('/pricing')).toBe('/pricing');
    expect(normalizeUrl('/blog/post-1')).toBe('/blog/post-1');
  });

  it('should normalize trailing slashes', () => {
    expect(normalizeUrl('/pricing/')).toBe('/pricing');
    expect(normalizeUrl('/blog/')).toBe('/blog');
    expect(normalizeUrl('/')).toBe('/');
  });
});

describe('Pattern Matching - Exact Match', () => {
  const config = {
    matchType: 'exact',
    caseSensitive: false
  };

  it('should match exact path', () => {
    expect(matchPattern('/pricing', '/pricing', config)).toBe(true);
    expect(matchPattern('/blog', '/blog', config)).toBe(true);
    expect(matchPattern('/', '/', config)).toBe(true);
  });

  it('should not match different paths', () => {
    expect(matchPattern('/pricing', '/pricing/enterprise', config)).toBe(false);
    expect(matchPattern('/blog', '/blog/post-1', config)).toBe(false);
    expect(matchPattern('/pricing', '/about', config)).toBe(false);
  });

  it('should respect case sensitivity when enabled', () => {
    const caseSensitiveConfig = { matchType: 'exact', caseSensitive: true };
    expect(matchPattern('/Pricing', '/pricing', caseSensitiveConfig)).toBe(false);
    expect(matchPattern('/Pricing', '/Pricing', caseSensitiveConfig)).toBe(true);
  });

  it('should ignore case when case sensitivity disabled', () => {
    expect(matchPattern('/Pricing', '/pricing', config)).toBe(true);
    expect(matchPattern('/BLOG', '/blog', config)).toBe(true);
  });
});

describe('Pattern Matching - Wildcard Match', () => {
  const config = {
    matchType: 'wildcard',
    caseSensitive: false
  };

  it('should match single wildcard at end', () => {
    expect(matchPattern('/blog/post-1', '/blog/*', config)).toBe(true);
    expect(matchPattern('/blog/post-2', '/blog/*', config)).toBe(true);
    expect(matchPattern('/products/shoes', '/products/*', config)).toBe(true);
  });

  it('should match nested paths with wildcard', () => {
    expect(matchPattern('/blog/category/tech/post-1', '/blog/*', config)).toBe(true);
    expect(matchPattern('/products/shoes/nike/airmax', '/products/*', config)).toBe(true);
  });

  it('should not match without base path', () => {
    expect(matchPattern('/blog', '/blog/*', config)).toBe(false);
    expect(matchPattern('/products', '/products/*', config)).toBe(false);
  });

  it('should match wildcard in middle of pattern', () => {
    expect(matchPattern('/products/123/details', '/products/*/details', config)).toBe(true);
    expect(matchPattern('/products/abc/details', '/products/*/details', config)).toBe(true);
    expect(matchPattern('/users/456/profile/edit', '/users/*/profile/*', config)).toBe(true);
  });

  it('should not match when path structure different', () => {
    expect(matchPattern('/products/123', '/products/*/details', config)).toBe(false);
    expect(matchPattern('/products/123/other', '/products/*/details', config)).toBe(false);
  });

  it('should handle special regex characters in pattern', () => {
    expect(matchPattern('/pricing.html', '/pricing.html', config)).toBe(true);
    expect(matchPattern('/api/v1/users', '/api/v1/*', config)).toBe(true);
  });
});

describe('Pattern Matching - Regex Match', () => {
  const config = {
    matchType: 'regex',
    caseSensitive: false
  };

  it('should match regex pattern for numeric IDs', () => {
    expect(matchPattern('/products/123', '^/products/[0-9]+$', config)).toBe(true);
    expect(matchPattern('/products/456', '^/products/[0-9]+$', config)).toBe(true);
  });

  it('should not match non-numeric IDs', () => {
    expect(matchPattern('/products/abc', '^/products/[0-9]+$', config)).toBe(false);
    expect(matchPattern('/products/123abc', '^/products/[0-9]+$', config)).toBe(false);
  });

  it('should match complex regex patterns', () => {
    expect(matchPattern('/blog/2024/01/post', '^/blog/[0-9]{4}/[0-9]{2}/.*$', config)).toBe(true);
    expect(matchPattern('/blog/2024/12/another-post', '^/blog/[0-9]{4}/[0-9]{2}/.*$', config)).toBe(true);
  });

  it('should handle invalid regex patterns gracefully', () => {
    expect(matchPattern('/pricing', '[invalid(regex', config)).toBe(false);
  });

  it('should respect case sensitivity in regex', () => {
    const caseSensitiveConfig = { matchType: 'regex', caseSensitive: true };
    expect(matchPattern('/Pricing', '^/pricing$', caseSensitiveConfig)).toBe(false);
    expect(matchPattern('/pricing', '^/pricing$', caseSensitiveConfig)).toBe(true);
  });
});

describe('Pattern Matching - Contains Match', () => {
  const config = {
    matchType: 'contains',
    caseSensitive: false
  };

  it('should match when pattern is contained in path', () => {
    expect(matchPattern('/checkout', 'checkout', config)).toBe(true);
    expect(matchPattern('/cart/checkout', 'checkout', config)).toBe(true);
    expect(matchPattern('/checkout/confirm', 'checkout', config)).toBe(true);
  });

  it('should not match when pattern not contained', () => {
    expect(matchPattern('/pricing', 'checkout', config)).toBe(false);
    expect(matchPattern('/cart', 'checkout', config)).toBe(false);
  });

  it('should respect case sensitivity when enabled', () => {
    const caseSensitiveConfig = { matchType: 'contains', caseSensitive: true };
    expect(matchPattern('/Checkout', 'checkout', caseSensitiveConfig)).toBe(false);
    expect(matchPattern('/checkout', 'checkout', caseSensitiveConfig)).toBe(true);
  });

  it('should ignore case when case sensitivity disabled', () => {
    expect(matchPattern('/Checkout', 'checkout', config)).toBe(true);
    expect(matchPattern('/CART/checkout', 'checkout', config)).toBe(true);
  });
});

describe('Full URL Matching - checkUrlMatch', () => {
  it('should return true when targeting is disabled', () => {
    const targeting = {
      enabled: false,
      includePatterns: ['/pricing']
    };
    expect(checkUrlMatch('/about', targeting)).toBe(true);
    expect(checkUrlMatch('/pricing', targeting)).toBe(true);
  });

  it('should return true when no targeting config provided', () => {
    expect(checkUrlMatch('/pricing', null)).toBe(true);
    expect(checkUrlMatch('/pricing', undefined)).toBe(true);
  });

  it('should match when URL in include patterns', () => {
    const targeting = {
      enabled: true,
      matchType: 'exact',
      includePatterns: ['/pricing', '/about'],
      excludePatterns: [],
      caseSensitive: false
    };
    expect(checkUrlMatch('/pricing', targeting)).toBe(true);
    expect(checkUrlMatch('/about', targeting)).toBe(true);
  });

  it('should not match when URL not in include patterns', () => {
    const targeting = {
      enabled: true,
      matchType: 'exact',
      includePatterns: ['/pricing'],
      excludePatterns: [],
      caseSensitive: false
    };
    expect(checkUrlMatch('/blog', targeting)).toBe(false);
    expect(checkUrlMatch('/about', targeting)).toBe(false);
  });

  it('should prioritize exclude patterns over include', () => {
    const targeting = {
      enabled: true,
      matchType: 'wildcard',
      includePatterns: ['/pricing/*'],
      excludePatterns: ['/pricing/admin'],
      caseSensitive: false
    };
    expect(checkUrlMatch('/pricing/enterprise', targeting)).toBe(true);
    expect(checkUrlMatch('/pricing/admin', targeting)).toBe(false);
  });

  it('should exclude when any exclude pattern matches', () => {
    const targeting = {
      enabled: true,
      matchType: 'contains',
      includePatterns: ['checkout'],
      excludePatterns: ['admin', 'test'],
      caseSensitive: false
    };
    expect(checkUrlMatch('/checkout', targeting)).toBe(true);
    expect(checkUrlMatch('/admin/checkout', targeting)).toBe(false);
    expect(checkUrlMatch('/checkout/test', targeting)).toBe(false);
  });

  it('should match with wildcard patterns', () => {
    const targeting = {
      enabled: true,
      matchType: 'wildcard',
      includePatterns: ['/blog/*', '/products/*'],
      excludePatterns: [],
      caseSensitive: false
    };
    expect(checkUrlMatch('/blog/post-1', targeting)).toBe(true);
    expect(checkUrlMatch('/products/shoes', targeting)).toBe(true);
    expect(checkUrlMatch('/pricing', targeting)).toBe(false);
  });

  it('should match with regex patterns', () => {
    const targeting = {
      enabled: true,
      matchType: 'regex',
      includePatterns: ['^/products/[0-9]+$'],
      excludePatterns: [],
      caseSensitive: false
    };
    expect(checkUrlMatch('/products/123', targeting)).toBe(true);
    expect(checkUrlMatch('/products/abc', targeting)).toBe(false);
  });

  it('should return false when enabled but no include patterns', () => {
    const targeting = {
      enabled: true,
      matchType: 'exact',
      includePatterns: [],
      excludePatterns: [],
      caseSensitive: false
    };
    expect(checkUrlMatch('/pricing', targeting)).toBe(false);
  });

  it('should handle multiple include patterns correctly', () => {
    const targeting = {
      enabled: true,
      matchType: 'exact',
      includePatterns: ['/pricing', '/about', '/contact'],
      excludePatterns: [],
      caseSensitive: false
    };
    expect(checkUrlMatch('/pricing', targeting)).toBe(true);
    expect(checkUrlMatch('/about', targeting)).toBe(true);
    expect(checkUrlMatch('/contact', targeting)).toBe(true);
    expect(checkUrlMatch('/blog', targeting)).toBe(false);
  });
});
