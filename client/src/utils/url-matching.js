/**
 * URL Matching Utilities for Client-Side URL Targeting
 * Phase 2: URL-Based Targeting
 */

/**
 * Normalize a URL to just the pathname (removing query and hash)
 * Also removes trailing slashes (except for root "/")
 */
export function normalizeUrl(url) {
  try {
    // If it's a full URL, parse it
    if (url.startsWith('http://') || url.startsWith('https://')) {
      const parsed = new URL(url);
      let pathname = parsed.pathname;
      // Remove trailing slash unless it's the root
      if (pathname !== '/' && pathname.endsWith('/')) {
        pathname = pathname.slice(0, -1);
      }
      return pathname;
    }

    // It's already a path, just clean it
    let pathname = url.split('?')[0].split('#')[0];
    // Remove trailing slash unless it's the root
    if (pathname !== '/' && pathname.endsWith('/')) {
      pathname = pathname.slice(0, -1);
    }
    return pathname;
  } catch (e) {
    // If parsing fails, return as-is
    return url;
  }
}

/**
 * Match a single pattern against a path
 * @param {string} path - The URL path to check
 * @param {string} pattern - The pattern to match against
 * @param {object} config - Configuration with matchType and caseSensitive
 * @returns {boolean} - True if pattern matches
 */
export function matchPattern(path, pattern, config) {
  let testPath = path;
  let testPattern = pattern;

  // Apply case sensitivity
  if (!config.caseSensitive) {
    testPath = testPath.toLowerCase();
    testPattern = testPattern.toLowerCase();
  }

  switch(config.matchType) {
    case 'exact':
      return testPath === testPattern;

    case 'wildcard':
      // Convert wildcard pattern to regex
      // Escape special regex characters except *
      const regexPattern = testPattern
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&') // Escape regex chars
        .replace(/\*/g, '.*'); // * becomes .*
      try {
        return new RegExp('^' + regexPattern + '$').test(testPath);
      } catch (e) {
        console.error('Invalid wildcard pattern:', testPattern, e);
        return false;
      }

    case 'regex':
      try {
        const flags = config.caseSensitive ? '' : 'i';
        // Use original path/pattern (not lowercased) if case sensitive
        return new RegExp(pattern, flags).test(path);
      } catch (e) {
        console.error('Invalid regex pattern:', pattern, e);
        return false;
      }

    case 'contains':
      return testPath.indexOf(testPattern) !== -1;

    default:
      console.error('Unknown match type:', config.matchType);
      return false;
  }
}

/**
 * Check if current URL matches targeting rules
 * @param {string} currentUrl - The current URL/path to check
 * @param {object} urlTargeting - The URL targeting configuration
 * @returns {boolean} - True if URL should run the test
 */
export function checkUrlMatch(currentUrl, urlTargeting) {
  // No targeting = run everywhere
  if (!urlTargeting || !urlTargeting.enabled) {
    return true;
  }

  const currentPath = normalizeUrl(currentUrl);

  // Check exclude patterns first (takes priority)
  if (urlTargeting.excludePatterns && urlTargeting.excludePatterns.length > 0) {
    for (let i = 0; i < urlTargeting.excludePatterns.length; i++) {
      if (matchPattern(currentPath, urlTargeting.excludePatterns[i], urlTargeting)) {
        return false; // Excluded
      }
    }
  }

  // Check include patterns
  if (urlTargeting.includePatterns && urlTargeting.includePatterns.length > 0) {
    for (let i = 0; i < urlTargeting.includePatterns.length; i++) {
      if (matchPattern(currentPath, urlTargeting.includePatterns[i], urlTargeting)) {
        return true; // Matched an include pattern
      }
    }
    // No includes matched
    return false;
  }

  // No patterns defined = don't run (when enabled)
  return false;
}
