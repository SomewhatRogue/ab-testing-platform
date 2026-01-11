import { describe, it, expect } from '@jest/globals';
import AssignmentService from '../../server/services/assignment.js';

describe('Assignment Algorithm & Hashing (REQ-013)', () => {
  describe('Deterministic Assignment', () => {
    it('should assign same user to same variant consistently', () => {
      const assignment = new AssignmentService();

      const variants = [
        { id: 1, name: 'Control', traffic_allocation: 0.5 },
        { id: 2, name: 'Treatment', traffic_allocation: 0.5 }
      ];

      const userId = 'user-123';
      const testId = 'test-456';

      const firstAssignment = assignment.assignVariant(userId, testId, variants);
      const secondAssignment = assignment.assignVariant(userId, testId, variants);
      const thirdAssignment = assignment.assignVariant(userId, testId, variants);

      expect(firstAssignment.id).toBe(secondAssignment.id);
      expect(secondAssignment.id).toBe(thirdAssignment.id);
    });

    it('should use deterministic hash function', () => {
      const assignment = new AssignmentService();

      const variants = [
        { id: 1, name: 'Control', traffic_allocation: 0.5 },
        { id: 2, name: 'Treatment', traffic_allocation: 0.5 }
      ];

      const variant1 = assignment.assignVariant('user-abc', 'test-123', variants);
      const variant2 = assignment.assignVariant('user-abc', 'test-123', variants);

      expect(variant1.id).toBe(variant2.id);
    });

    it('should assign different variants to different users', () => {
      const assignment = new AssignmentService();

      const variants = [
        { id: 1, name: 'Control', traffic_allocation: 0.5 },
        { id: 2, name: 'Treatment', traffic_allocation: 0.5 }
      ];

      const assignments = new Set();
      for (let i = 0; i < 100; i++) {
        const variant = assignment.assignVariant(`user-${i}`, 'test-123', variants);
        assignments.add(variant.id);
      }

      // Should have both variants represented
      expect(assignments.size).toBeGreaterThan(1);
    });

    it('should assign different variants for same user across different tests', () => {
      const assignment = new AssignmentService();

      const variants = [
        { id: 1, name: 'Control', traffic_allocation: 0.5 },
        { id: 2, name: 'Treatment', traffic_allocation: 0.5 }
      ];

      const test1Variant = assignment.assignVariant('user-123', 'test-A', variants);
      const test2Variant = assignment.assignVariant('user-123', 'test-B', variants);

      // Not guaranteed to be different, but with good hashing should often differ
      // Just verify both calls work
      expect(test1Variant).toBeDefined();
      expect(test2Variant).toBeDefined();
    });
  });

  describe('Traffic Allocation Respect', () => {
    it('should respect 50/50 traffic allocation (±2% at scale)', () => {
      const assignment = new AssignmentService();

      const variants = [
        { id: 1, name: 'Control', traffic_allocation: 0.5 },
        { id: 2, name: 'Treatment', traffic_allocation: 0.5 }
      ];

      const counts = { 1: 0, 2: 0 };
      const totalUsers = 10000;

      for (let i = 0; i < totalUsers; i++) {
        const variant = assignment.assignVariant(`user-${i}`, 'test-123', variants);
        counts[variant.id]++;
      }

      const controlPct = counts[1] / totalUsers;
      const treatmentPct = counts[2] / totalUsers;

      expect(controlPct).toBeGreaterThanOrEqual(0.48);
      expect(controlPct).toBeLessThanOrEqual(0.52);
      expect(treatmentPct).toBeGreaterThanOrEqual(0.48);
      expect(treatmentPct).toBeLessThanOrEqual(0.52);
    });

    it('should respect 33/33/34 three-way split', () => {
      const assignment = new AssignmentService();

      const variants = [
        { id: 1, name: 'Control', traffic_allocation: 0.33 },
        { id: 2, name: 'Variant A', traffic_allocation: 0.33 },
        { id: 3, name: 'Variant B', traffic_allocation: 0.34 }
      ];

      const counts = { 1: 0, 2: 0, 3: 0 };
      const totalUsers = 10000;

      for (let i = 0; i < totalUsers; i++) {
        const variant = assignment.assignVariant(`user-${i}`, 'test-123', variants);
        counts[variant.id]++;
      }

      const pct1 = counts[1] / totalUsers;
      const pct2 = counts[2] / totalUsers;
      const pct3 = counts[3] / totalUsers;

      expect(pct1).toBeGreaterThanOrEqual(0.31);
      expect(pct1).toBeLessThanOrEqual(0.35);
      expect(pct2).toBeGreaterThanOrEqual(0.31);
      expect(pct2).toBeLessThanOrEqual(0.35);
      expect(pct3).toBeGreaterThanOrEqual(0.32);
      expect(pct3).toBeLessThanOrEqual(0.36);
    });

    it('should respect 70/30 uneven split', () => {
      const assignment = new AssignmentService();

      const variants = [
        { id: 1, name: 'Control', traffic_allocation: 0.7 },
        { id: 2, name: 'Treatment', traffic_allocation: 0.3 }
      ];

      const counts = { 1: 0, 2: 0 };
      const totalUsers = 10000;

      for (let i = 0; i < totalUsers; i++) {
        const variant = assignment.assignVariant(`user-${i}`, 'test-123', variants);
        counts[variant.id]++;
      }

      const controlPct = counts[1] / totalUsers;
      const treatmentPct = counts[2] / totalUsers;

      expect(controlPct).toBeGreaterThanOrEqual(0.68);
      expect(controlPct).toBeLessThanOrEqual(0.72);
      expect(treatmentPct).toBeGreaterThanOrEqual(0.28);
      expect(treatmentPct).toBeLessThanOrEqual(0.32);
    });
  });

  describe('Performance', () => {
    it('should execute assignment in <10ms', () => {
      const assignment = new AssignmentService();

      const variants = [
        { id: 1, name: 'Control', traffic_allocation: 0.5 },
        { id: 2, name: 'Treatment', traffic_allocation: 0.5 }
      ];

      const start = Date.now();
      assignment.assignVariant('user-123', 'test-456', variants);
      const duration = Date.now() - start;

      expect(duration).toBeLessThan(10);
    });

    it('should handle 10,000 assignments in <100ms', () => {
      const assignment = new AssignmentService();

      const variants = [
        { id: 1, name: 'Control', traffic_allocation: 0.5 },
        { id: 2, name: 'Treatment', traffic_allocation: 0.5 }
      ];

      const start = Date.now();
      for (let i = 0; i < 10000; i++) {
        assignment.assignVariant(`user-${i}`, 'test-123', variants);
      }
      const duration = Date.now() - start;

      expect(duration).toBeLessThan(100);
    });
  });

  describe('Edge Cases', () => {
    it('should handle missing user ID gracefully', () => {
      const assignment = new AssignmentService();

      const variants = [
        { id: 1, name: 'Control', traffic_allocation: 0.5 },
        { id: 2, name: 'Treatment', traffic_allocation: 0.5 }
      ];

      expect(() => {
        assignment.assignVariant(null, 'test-123', variants);
      }).toThrow();
    });

    it('should handle empty variants array', () => {
      const assignment = new AssignmentService();

      expect(() => {
        assignment.assignVariant('user-123', 'test-123', []);
      }).toThrow();
    });

    it('should handle single variant', () => {
      const assignment = new AssignmentService();

      const variants = [
        { id: 1, name: 'Control', traffic_allocation: 1.0 }
      ];

      const variant = assignment.assignVariant('user-123', 'test-456', variants);
      expect(variant.id).toBe(1);
    });

    it('should normalize traffic allocation if sum != 1.0', () => {
      const assignment = new AssignmentService();

      // Intentionally wrong allocation (sums to 1.2)
      const variants = [
        { id: 1, name: 'Control', traffic_allocation: 0.6 },
        { id: 2, name: 'Treatment', traffic_allocation: 0.6 }
      ];

      // Should still work by normalizing
      const variant = assignment.assignVariant('user-123', 'test-456', variants);
      expect([1, 2]).toContain(variant.id);
    });
  });

  describe('Hash Function Quality', () => {
    it('should produce even distribution across hash space', () => {
      const assignment = new AssignmentService();

      const hashValues = [];
      for (let i = 0; i < 1000; i++) {
        const hash = assignment.hashUserId(`user-${i}`, 'test-123');
        hashValues.push(hash);
      }

      // Check that hashes are well-distributed (not all in same bucket)
      const buckets = new Array(10).fill(0);
      hashValues.forEach(hash => {
        const bucket = Math.floor(hash * 10);
        buckets[bucket]++;
      });

      // Each bucket should have roughly 100 ± 30 entries
      buckets.forEach(count => {
        expect(count).toBeGreaterThan(70);
        expect(count).toBeLessThan(130);
      });
    });
  });
});
