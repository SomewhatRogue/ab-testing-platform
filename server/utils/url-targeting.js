/**
 * URL Targeting Validation Utilities
 * Phase 2: URL-Based Targeting
 */

/**
 * Validate URL targeting configuration
 * @param {object} urlTargeting - The URL targeting configuration
 * @returns {object} - { valid: boolean, error?: string }
 */
export function validateUrlTargeting(urlTargeting) {
  // No targeting or disabled = valid
  if (!urlTargeting || !urlTargeting.enabled) {
    return { valid: true };
  }

  // Validate at least one include pattern
  if (!urlTargeting.includePatterns || urlTargeting.includePatterns.length === 0) {
    return {
      valid: false,
      error: 'At least one include pattern required when URL targeting is enabled'
    };
  }

  // Validate regex patterns if using regex match type
  if (urlTargeting.matchType === 'regex') {
    // Check include patterns
    for (const pattern of urlTargeting.includePatterns) {
      try {
        new RegExp(pattern);
      } catch (e) {
        return {
          valid: false,
          error: `Invalid regex pattern: ${pattern}`
        };
      }
    }

    // Check exclude patterns
    if (urlTargeting.excludePatterns) {
      for (const pattern of urlTargeting.excludePatterns) {
        try {
          new RegExp(pattern);
        } catch (e) {
          return {
            valid: false,
            error: `Invalid regex pattern: ${pattern}`
          };
        }
      }
    }
  }

  return { valid: true };
}
