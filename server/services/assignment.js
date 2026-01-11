/**
 * Assignment Service
 * Implements deterministic variant assignment using consistent hashing
 * REQ-013: Assign users to variants consistently
 */

class AssignmentService {
  constructor() {
    // No state needed - pure functions
  }

  /**
   * MurmurHash3 32-bit implementation
   * Provides fast, deterministic hashing with good distribution
   */
  murmur3(key, seed = 0) {
    let h = seed;
    const len = key.length;
    let k;
    let i = 0;

    // Process 4-byte chunks
    const numBlocks = Math.floor(len / 4);
    for (let block = 0; block < numBlocks; block++) {
      k = (key.charCodeAt(i) & 0xff) |
          ((key.charCodeAt(i + 1) & 0xff) << 8) |
          ((key.charCodeAt(i + 2) & 0xff) << 16) |
          ((key.charCodeAt(i + 3) & 0xff) << 24);

      k = ((k & 0xffff) * 0xcc9e2d51) + ((((k >>> 16) * 0xcc9e2d51) & 0xffff) << 16) & 0xffffffff;
      k = (k << 15) | (k >>> 17);
      k = ((k & 0xffff) * 0x1b873593) + ((((k >>> 16) * 0x1b873593) & 0xffff) << 16) & 0xffffffff;

      h ^= k;
      h = (h << 13) | (h >>> 19);
      h = ((h & 0xffff) * 5) + ((((h >>> 16) * 5) & 0xffff) << 16) & 0xffffffff;
      h = (h & 0xffffffff) + 0xe6546b64;

      i += 4;
    }

    k = 0;
    switch (len & 3) {
      case 3:
        k ^= (key.charCodeAt(i + 2) & 0xff) << 16;
      case 2:
        k ^= (key.charCodeAt(i + 1) & 0xff) << 8;
      case 1:
        k ^= (key.charCodeAt(i) & 0xff);
        k = ((k & 0xffff) * 0xcc9e2d51) + ((((k >>> 16) * 0xcc9e2d51) & 0xffff) << 16) & 0xffffffff;
        k = (k << 15) | (k >>> 17);
        k = ((k & 0xffff) * 0x1b873593) + ((((k >>> 16) * 0x1b873593) & 0xffff) << 16) & 0xffffffff;
        h ^= k;
    }

    h ^= key.length;
    h ^= h >>> 16;
    h = ((h & 0xffff) * 0x85ebca6b) + ((((h >>> 16) * 0x85ebca6b) & 0xffff) << 16) & 0xffffffff;
    h ^= h >>> 13;
    h = ((h & 0xffff) * 0xc2b2ae35) + ((((h >>> 16) * 0xc2b2ae35) & 0xffff) << 16) & 0xffffffff;
    h ^= h >>> 16;

    return h >>> 0;
  }

  /**
   * Hash user ID and test ID to a deterministic value between 0 and 1
   */
  hashUserId(userId, testId) {
    if (!userId) {
      throw new Error('User ID is required for assignment');
    }

    if (!testId) {
      throw new Error('Test ID is required for assignment');
    }

    const key = `${userId}:${testId}`;
    const hash = this.murmur3(key);

    // Convert to 0-1 range
    return hash / 0xffffffff;
  }

  /**
   * Assign a user to a variant based on traffic allocation
   * Uses consistent hashing to ensure same user always gets same variant
   *
   * @param {string} userId - Unique user identifier (PostHog distinct_id)
   * @param {string} testId - Test identifier
   * @param {Array} variants - Array of variant objects with id, name, and traffic_allocation
   * @returns {Object} - Assigned variant
   */
  assignVariant(userId, testId, variants) {
    if (!variants || variants.length === 0) {
      throw new Error('At least one variant is required');
    }

    // Handle edge case: single variant
    if (variants.length === 1) {
      return variants[0];
    }

    // Calculate total allocation (for normalization if needed)
    const totalAllocation = variants.reduce((sum, v) => sum + v.traffic_allocation, 0);

    // Normalize if allocation doesn't sum to 1.0
    const normalizedVariants = variants.map(v => ({
      ...v,
      traffic_allocation: v.traffic_allocation / totalAllocation
    }));

    // Get hash value for this user-test combination
    const hashValue = this.hashUserId(userId, testId);

    // Assign variant based on cumulative allocation ranges
    let cumulativeAllocation = 0;
    for (const variant of normalizedVariants) {
      cumulativeAllocation += variant.traffic_allocation;
      if (hashValue < cumulativeAllocation) {
        return variant;
      }
    }

    // Fallback to last variant (handles floating point precision edge cases)
    return normalizedVariants[normalizedVariants.length - 1];
  }

  /**
   * Batch assign multiple users to variants
   * More efficient for bulk operations
   */
  batchAssign(userIds, testId, variants) {
    return userIds.map(userId => ({
      userId,
      variant: this.assignVariant(userId, testId, variants)
    }));
  }
}

export default AssignmentService;
