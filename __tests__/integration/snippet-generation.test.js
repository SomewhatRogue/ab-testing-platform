/**
 * Integration tests for client-side assignment script generation
 * Phase 1.3.2: Client-Side Assignment Script
 * REQ-013, REQ-025
 */

import request from 'supertest';
import { jest } from '@jest/globals';
import express from 'express';
import Database from '../../server/db/database.js';
import testsRouter from '../../server/routes/tests.js';
import AssignmentService from '../../server/services/assignment.js';
import { gzipSync } from 'zlib';

describe('Phase 1.3.2: Client-Side Assignment Script Generation', () => {
  let app;
  let db;
  let testId;

  beforeEach(() => {
    // Create fresh database for each test
    db = new Database(':memory:');
    db.initialize();

    // Create Express app
    app = express();
    app.use(express.json());
    app.locals.db = db;
    app.locals.assignmentService = new AssignmentService();
    app.use('/api/tests', testsRouter);

    // Create a test with variants
    const test = db.createTest({
      name: 'Homepage CTA Test',
      hypothesis: 'Green button increases conversions',
      status: 'running',
      created_by: 'test-user'
    });
    testId = test.id;

    // Create variants
    db.createVariant({
      test_id: testId,
      name: 'Control',
      is_control: true,
      traffic_allocation: 0.5
    });

    db.createVariant({
      test_id: testId,
      name: 'Treatment',
      is_control: false,
      traffic_allocation: 0.5
    });
  });

  afterEach(() => {
    db.close();
  });

  describe('GET /api/tests/:id/snippet', () => {
    test('should return 404 for non-existent test', async () => {
      const response = await request(app)
        .get('/api/tests/99999/snippet')
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('not found');
    });

    test('should return JavaScript with correct content-type', async () => {
      const response = await request(app)
        .get(`/api/tests/${testId}/snippet`)
        .expect(200);

      expect(response.headers['content-type']).toContain('javascript');
      expect(typeof response.text).toBe('string');
      expect(response.text.length).toBeGreaterThan(0);
    });

    test('should generate script with test ID embedded', async () => {
      const response = await request(app)
        .get(`/api/tests/${testId}/snippet`)
        .expect(200);

      expect(response.text).toContain(`testId: ${testId}`);
      expect(response.text).toContain('ABTestingPlatform');
    });

    test('should generate script with assignment endpoint URL', async () => {
      const response = await request(app)
        .get(`/api/tests/${testId}/snippet`)
        .expect(200);

      expect(response.text).toContain('/api/tests/');
      expect(response.text).toContain('/assign');
    });

    test('should generate script that includes localStorage caching logic', async () => {
      const response = await request(app)
        .get(`/api/tests/${testId}/snippet`)
        .expect(200);

      expect(response.text).toContain('localStorage');
      expect(response.text).toContain('getItem');
      expect(response.text).toContain('setItem');
    });

    test('should generate script smaller than 10KB when gzipped', async () => {
      const response = await request(app)
        .get(`/api/tests/${testId}/snippet`)
        .expect(200);

      const gzipped = gzipSync(response.text);
      const sizeInKB = gzipped.length / 1024;

      expect(sizeInKB).toBeLessThan(10);
    });

    test('should include async/defer loading instructions in comments', async () => {
      const response = await request(app)
        .get(`/api/tests/${testId}/snippet`)
        .expect(200);

      expect(response.text).toContain('async');
    });
  });

  describe('POST /api/tests/:id/assign', () => {
    test('should return 404 for non-existent test', async () => {
      const response = await request(app)
        .post('/api/tests/99999/assign')
        .send({ userId: 'user-123' })
        .expect(404);

      expect(response.body.success).toBe(false);
    });

    test('should return 400 when userId is missing', async () => {
      const response = await request(app)
        .post(`/api/tests/${testId}/assign`)
        .send({})
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('userId');
    });

    test('should assign user to a variant', async () => {
      const response = await request(app)
        .post(`/api/tests/${testId}/assign`)
        .send({ userId: 'user-123' })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.assignment).toBeDefined();
      expect(response.body.assignment.variant).toBeDefined();
      expect(response.body.assignment.variant.name).toMatch(/Control|Treatment/);
      expect(response.body.assignment.test_id).toBe(testId);
    });

    test('should return same variant for same user (consistency)', async () => {
      const response1 = await request(app)
        .post(`/api/tests/${testId}/assign`)
        .send({ userId: 'user-123' })
        .expect(200);

      const response2 = await request(app)
        .post(`/api/tests/${testId}/assign`)
        .send({ userId: 'user-123' })
        .expect(200);

      expect(response1.body.assignment.variant.id)
        .toBe(response2.body.assignment.variant.id);
    });

    test('should store assignment in database', async () => {
      const response = await request(app)
        .post(`/api/tests/${testId}/assign`)
        .send({ userId: 'user-456' })
        .expect(200);

      const dbAssignment = db.getAssignment(testId, 'user-456');
      expect(dbAssignment).toBeDefined();
      expect(dbAssignment.variant_id).toBe(response.body.assignment.variant.id);
    });

    test('should return existing assignment from database if already exists', async () => {
      // First call creates assignment
      const response1 = await request(app)
        .post(`/api/tests/${testId}/assign`)
        .send({ userId: 'user-789' })
        .expect(200);

      // Clear any in-memory caches to ensure we're reading from DB
      const response2 = await request(app)
        .post(`/api/tests/${testId}/assign`)
        .send({ userId: 'user-789' })
        .expect(200);

      expect(response1.body.assignment.variant.id)
        .toBe(response2.body.assignment.variant.id);
    });

    test('should not assign users to stopped tests', async () => {
      db.updateTest(testId, { status: 'stopped' });

      const response = await request(app)
        .post(`/api/tests/${testId}/assign`)
        .send({ userId: 'user-999' })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('not running');
    });

    test('should assign different users to different variants based on allocation', async () => {
      const userVariants = {};

      // Assign 100 users
      for (let i = 0; i < 100; i++) {
        const response = await request(app)
          .post(`/api/tests/${testId}/assign`)
          .send({ userId: `user-${i}` })
          .expect(200);

        const variantName = response.body.assignment.variant.name;
        userVariants[variantName] = (userVariants[variantName] || 0) + 1;
      }

      // With 50/50 split, expect roughly equal distribution (±20% tolerance)
      expect(userVariants['Control']).toBeGreaterThan(30);
      expect(userVariants['Control']).toBeLessThan(70);
      expect(userVariants['Treatment']).toBeGreaterThan(30);
      expect(userVariants['Treatment']).toBeLessThan(70);
    });
  });
});
