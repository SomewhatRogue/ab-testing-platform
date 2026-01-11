import express from 'express';
import { z } from 'zod';
import { validateUrlTargeting } from '../utils/url-targeting.js';

const router = express.Router();

// Validation schemas
const variantSchema = z.object({
  name: z.string().min(1).max(100),
  is_control: z.boolean(),
  traffic_allocation: z.number().min(0).max(1).optional()
});

const metricSchema = z.object({
  event_name: z.string().min(1).max(200),
  metric_type: z.enum(['primary', 'secondary']),
  goal_type: z.enum(['increase', 'decrease', 'maintain'])
});

const urlTargetingSchema = z.object({
  enabled: z.boolean(),
  matchType: z.enum(['exact', 'wildcard', 'regex', 'contains']),
  includePatterns: z.array(z.string()),
  excludePatterns: z.array(z.string()).optional(),
  caseSensitive: z.boolean().optional()
}).optional();

const createTestSchema = z.object({
  name: z.string().min(1).max(200),
  hypothesis: z.string().min(1).max(500),
  status: z.enum(['draft', 'running', 'stopped', 'completed']).default('draft'),
  created_by: z.string().min(1),
  variants: z.array(variantSchema).min(2).max(5).optional(),
  metrics: z.array(metricSchema).max(4).optional(),
  url_targeting: urlTargetingSchema
});

const updateTestSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  hypothesis: z.string().min(1).max(500).optional(),
  status: z.enum(['draft', 'running', 'stopped', 'completed']).optional(),
  url_targeting: urlTargetingSchema
});

// POST /api/tests - Create a new test
router.post('/', (req, res) => {
  try {
    const validated = createTestSchema.parse(req.body);
    const db = req.app.locals.db;

    // Validate URL targeting if provided
    if (validated.url_targeting) {
      const validation = validateUrlTargeting(validated.url_targeting);
      if (!validation.valid) {
        return res.status(400).json({
          success: false,
          error: validation.error
        });
      }
    }

    // Create the test
    const test = db.createTest({
      name: validated.name,
      hypothesis: validated.hypothesis,
      status: validated.status,
      created_by: validated.created_by,
      url_targeting: validated.url_targeting ? JSON.stringify(validated.url_targeting) : null
    });

    // Create variants if provided
    if (validated.variants && validated.variants.length > 0) {
      const variants = validated.variants;

      // Calculate traffic allocation if not provided
      const hasAllocation = variants.every(v => v.traffic_allocation !== undefined);

      if (hasAllocation) {
        // Validate allocation sums to ~1.0 (±1% tolerance)
        const totalAllocation = variants.reduce((sum, v) => sum + v.traffic_allocation, 0);
        if (Math.abs(totalAllocation - 1.0) > 0.01) {
          db.deleteTest(test.id);
          return res.status(400).json({
            success: false,
            error: `Traffic allocation must sum to 100% (±1%). Current: ${(totalAllocation * 100).toFixed(1)}%`
          });
        }
      }

      // Create variants with equal allocation if not specified
      const equalAllocation = 1.0 / variants.length;
      variants.forEach((variant, index) => {
        let allocation = variant.traffic_allocation;

        if (allocation === undefined) {
          // Distribute remaining allocation to avoid rounding errors
          if (index === variants.length - 1) {
            const allocatedSoFar = (variants.length - 1) * Math.floor(equalAllocation * 1000) / 1000;
            allocation = 1.0 - allocatedSoFar;
          } else {
            allocation = Math.floor(equalAllocation * 1000) / 1000;
          }
        }

        db.createVariant({
          test_id: test.id,
          name: variant.name,
          is_control: variant.is_control,
          traffic_allocation: allocation,
          config: variant.config ? JSON.stringify(variant.config) : null
        });
      });
    }

    // Create metrics if provided
    if (validated.metrics && validated.metrics.length > 0) {
      validated.metrics.forEach(metric => {
        db.createMetric({
          test_id: test.id,
          event_name: metric.event_name,
          metric_type: metric.metric_type,
          goal_type: metric.goal_type
        });
      });
    }

    res.status(201).json({
      success: true,
      test: test
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        error: 'Validation error',
        details: error.errors
      });
    }

    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// GET /api/tests - List all tests
router.get('/', (req, res) => {
  try {
    const db = req.app.locals.db;
    const tests = db.listTests();

    // Attach variants and metrics to each test
    const testsWithDetails = tests.map(test => {
      // Parse url_targeting JSON if it exists
      let url_targeting = null;
      if (test.url_targeting) {
        try {
          url_targeting = JSON.parse(test.url_targeting);
        } catch (e) {
          console.error('Failed to parse url_targeting for test', test.id, e);
        }
      }

      return {
        ...test,
        url_targeting,
        variants: db.getVariantsByTestId(test.id),
        metrics: db.getMetricsByTestId(test.id)
      };
    });

    res.json({
      success: true,
      tests: testsWithDetails
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// GET /api/tests/:id - Get a specific test
router.get('/:id', (req, res) => {
  try {
    const db = req.app.locals.db;
    const test = db.getTest(parseInt(req.params.id));

    if (!test) {
      return res.status(404).json({
        success: false,
        error: 'Test not found'
      });
    }

    // Parse url_targeting JSON if it exists
    let url_targeting = null;
    if (test.url_targeting) {
      try {
        url_targeting = JSON.parse(test.url_targeting);
      } catch (e) {
        console.error('Failed to parse url_targeting for test', test.id, e);
      }
    }

    res.json({
      success: true,
      test: {
        ...test,
        url_targeting
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// PATCH /api/tests/:id - Update a test
router.patch('/:id', (req, res) => {
  try {
    const validated = updateTestSchema.parse(req.body);
    const db = req.app.locals.db;

    // Validate URL targeting if provided
    if (validated.url_targeting) {
      const validation = validateUrlTargeting(validated.url_targeting);
      if (!validation.valid) {
        return res.status(400).json({
          success: false,
          error: validation.error
        });
      }
    }

    // Prepare updates with JSON stringified url_targeting
    const updates = { ...validated };
    if (updates.url_targeting !== undefined) {
      updates.url_targeting = updates.url_targeting ? JSON.stringify(updates.url_targeting) : null;
    }

    const test = db.updateTest(parseInt(req.params.id), updates);

    // Parse url_targeting JSON if it exists
    let url_targeting = null;
    if (test.url_targeting) {
      try {
        url_targeting = JSON.parse(test.url_targeting);
      } catch (e) {
        console.error('Failed to parse url_targeting for test', test.id, e);
      }
    }

    res.json({
      success: true,
      test: {
        ...test,
        url_targeting
      }
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        error: 'Validation error',
        details: error.errors
      });
    }

    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// DELETE /api/tests/:id - Soft delete a test
router.delete('/:id', (req, res) => {
  try {
    const db = req.app.locals.db;
    db.deleteTest(parseInt(req.params.id));

    res.json({
      success: true,
      message: 'Test deleted successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// POST /api/tests/:id/assign - Assign a user to a variant
router.post('/:id/assign', async (req, res) => {
  try {
    const testId = parseInt(req.params.id);
    const { userId } = req.body;

    if (!userId) {
      return res.status(400).json({
        success: false,
        error: 'userId is required'
      });
    }

    const db = req.app.locals.db;
    const test = db.getTest(testId);

    if (!test) {
      return res.status(404).json({
        success: false,
        error: 'Test not found'
      });
    }

    // Check if test is running
    if (test.status !== 'running') {
      return res.status(400).json({
        success: false,
        error: 'Test is not running'
      });
    }

    // Check for existing assignment
    let existingAssignment = db.getAssignment(testId, userId);
    if (existingAssignment) {
      const variant = db.db.prepare('SELECT * FROM variants WHERE id = ?').get(existingAssignment.variant_id);
      variant.is_control = Boolean(variant.is_control);
      // Parse config JSON if it exists
      if (variant.config) {
        try {
          variant.config = JSON.parse(variant.config);
        } catch (e) {
          variant.config = { changes: [] };
        }
      } else {
        variant.config = { changes: [] };
      }

      // Track in PostHog (for returning users)
      const posthog = req.app.locals.posthog;
      if (posthog) {
        try {
          await posthog.set(userId, {
            [`test_${testId}_variant`]: variant.name
          });
        } catch (posthogError) {
          console.error('PostHog tracking error:', posthogError.message);
        }
      }

      return res.json({
        success: true,
        assignment: {
          test_id: testId,
          variant: variant,
          assigned_at: existingAssignment.assigned_at
        }
      });
    }

    // Get variants for this test
    const variants = db.getVariantsByTestId(testId);

    if (variants.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Test has no variants configured'
      });
    }

    // Assign variant using assignment service
    const assignmentService = req.app.locals.assignmentService;
    const assignedVariant = assignmentService.assignVariant(userId, testId.toString(), variants);

    // Parse config JSON if it exists
    if (assignedVariant.config) {
      try {
        assignedVariant.config = JSON.parse(assignedVariant.config);
      } catch (e) {
        assignedVariant.config = { changes: [] };
      }
    } else {
      assignedVariant.config = { changes: [] };
    }

    // Store assignment in database
    const now = new Date().toISOString();
    db.createAssignment({
      test_id: testId,
      variant_id: assignedVariant.id,
      user_id: userId,
      assigned_at: now
    });

    // Track assignment event in PostHog
    const posthog = req.app.locals.posthog;
    if (posthog) {
      try {
        await posthog.capture({
          distinctId: userId,
          event: 'experiment_assigned',
          properties: {
            test_id: testId,
            test_name: test.name,
            variant_id: assignedVariant.id,
            variant_name: assignedVariant.name,
            assigned_at: now
          }
        });

        // Set user property for persistent variant tracking
        await posthog.set(userId, {
          [`test_${testId}_variant`]: assignedVariant.name
        });
      } catch (posthogError) {
        // Log error but don't fail the assignment
        console.error('PostHog tracking error:', posthogError.message);
      }
    }

    res.json({
      success: true,
      assignment: {
        test_id: testId,
        variant: assignedVariant,
        assigned_at: now
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// GET /api/tests/:id/results - Get conversion results for a test
router.get('/:id/results', async (req, res) => {
  try {
    const testId = parseInt(req.params.id);
    const db = req.app.locals.db;
    const test = db.getTest(testId);

    if (!test) {
      return res.status(404).json({
        success: false,
        error: 'Test not found'
      });
    }

    // Get success metrics for this test
    const metrics = db.getMetricsByTestId(testId);
    const primaryMetric = metrics.find(m => m.metric_type === 'primary');

    if (!primaryMetric) {
      return res.status(400).json({
        success: false,
        error: 'No success metrics defined for this test'
      });
    }

    // Get date range from query parameters
    const { from, to } = req.query;
    const fromDate = from || test.created_at;
    const toDate = to || new Date().toISOString();

    // Get conversion events using PostHogQueryService
    const posthogQueryService = req.app.locals.posthogQueryService;
    const conversions = await posthogQueryService.getConversionsForTest(
      testId,
      primaryMetric.event_name,
      { from: fromDate, to: toDate }
    );

    // Get all assignments for this test
    const stmt = db.db.prepare(`
      SELECT
        a.user_id,
        a.variant_id,
        v.name as variant_name
      FROM assignments a
      JOIN variants v ON a.variant_id = v.id
      WHERE a.test_id = ?
    `);
    const assignments = stmt.all(testId);

    // Aggregate results
    const conversionAggregator = req.app.locals.conversionAggregator;
    const results = conversionAggregator.aggregateResults(assignments, conversions);

    // Add statistical analysis if we have data from multiple variants
    let statisticalAnalysis = null;
    if (results.variants.length >= 2) {
      const statisticsService = req.app.locals.statisticsService;

      // Find control variant
      const controlVariant = results.variants.find(v =>
        v.variant_name === 'Control' || v.variant_name === 'control'
      ) || results.variants[0]; // Fallback to first variant

      // Calculate statistics for each treatment vs control
      const variantAnalyses = results.variants
        .filter(v => v.variant_id !== controlVariant.variant_id)
        .map(treatmentVariant => {
          const analysis = statisticsService.analyzeTest({
            controlConversions: controlVariant.conversions,
            controlTotal: controlVariant.total_users,
            treatmentConversions: treatmentVariant.conversions,
            treatmentTotal: treatmentVariant.total_users,
            alpha: 0.05,
            numberOfMetrics: metrics.length // For Bonferroni correction
          });

          return {
            variant_id: treatmentVariant.variant_id,
            variant_name: treatmentVariant.variant_name,
            ...analysis
          };
        });

      // Calculate sample size recommendation
      const sampleSizeCalc = statisticsService.calculateSampleSize({
        baselineRate: controlVariant.conversion_rate || 0.05,
        mde: 0.01, // Default 1% absolute MDE
        alpha: 0.05,
        power: 0.80
      });

      statisticalAnalysis = {
        control_variant: {
          variant_id: controlVariant.variant_id,
          variant_name: controlVariant.variant_name,
          conversion_rate: controlVariant.conversion_rate,
          total_users: controlVariant.total_users,
          conversions: controlVariant.conversions
        },
        variant_analyses: variantAnalyses,
        sample_size_progress: {
          current_per_variant: controlVariant.total_users,
          required_per_variant: sampleSizeCalc.sampleSizePerVariant,
          percent_complete: (controlVariant.total_users / sampleSizeCalc.sampleSizePerVariant * 100).toFixed(1),
          is_sufficient: controlVariant.total_users >= sampleSizeCalc.sampleSizePerVariant
        },
        multiple_testing: {
          number_of_metrics: metrics.length,
          bonferroni_alpha: 0.05 / metrics.length,
          note: metrics.length > 1
            ? `Testing ${metrics.length} metrics. Bonferroni-corrected alpha: ${(0.05 / metrics.length).toFixed(4)}`
            : null
        }
      };
    }

    res.json({
      success: true,
      test: {
        id: test.id,
        name: test.name,
        status: test.status
      },
      results: results,
      statistical_analysis: statisticalAnalysis,
      date_range: {
        from: fromDate,
        to: toDate
      }
    });
  } catch (error) {
    console.error('Error fetching results:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// GET /api/tests/:id/snippet - Generate client-side assignment script
router.get('/:id/snippet', (req, res) => {
  try {
    const testId = parseInt(req.params.id);
    const db = req.app.locals.db;
    const test = db.getTest(testId);

    if (!test) {
      return res.status(404).json({
        success: false,
        error: 'Test not found'
      });
    }

    const variants = db.getVariantsByTestId(testId);

    // Parse url_targeting JSON if it exists
    let url_targeting = null;
    if (test.url_targeting) {
      try {
        url_targeting = JSON.parse(test.url_targeting);
      } catch (e) {
        console.error('Failed to parse url_targeting for test', test.id, e);
      }
    }

    // Generate the assignment script
    const script = generateAssignmentScript(testId, test.name, variants, url_targeting);

    res.setHeader('Content-Type', 'application/javascript');
    res.send(script);
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * Generate the client-side assignment script
 * This script will be embedded on the website to assign users to variants
 */
function generateAssignmentScript(testId, testName, variants, urlTargeting) {
  // Get the assignment endpoint URL (use relative path, will work on any domain)
  const assignEndpoint = `/api/tests/${testId}/assign`;

  return `/**
 * A/B Testing Platform - Assignment Script
 * Test: ${testName}
 * Test ID: ${testId}
 *
 * Installation: Add this script to your website with async loading:
 * <script src="YOUR_PLATFORM_URL/api/tests/${testId}/snippet" async></script>
 */

(function() {
  'use strict';

  var ABTestingPlatform = {
    testId: ${testId},
    testName: '${testName.replace(/'/g, "\\'")}',
    assignEndpoint: '${assignEndpoint}',
    localStorageKey: 'ab_test_${testId}_variant',
    urlTargeting: ${urlTargeting ? JSON.stringify(urlTargeting) : 'null'},

    /**
     * Get or create user ID (PostHog distinct_id or fallback cookie)
     */
    getUserId: function() {
      // Try to get PostHog distinct_id if available
      if (typeof window.posthog !== 'undefined' && window.posthog.get_distinct_id) {
        return window.posthog.get_distinct_id();
      }

      // Fallback to cookie-based ID
      var cookieName = 'ab_test_user_id';
      var userId = this.getCookie(cookieName);

      if (!userId) {
        userId = 'user_' + Math.random().toString(36).substr(2, 9) + '_' + Date.now();
        this.setCookie(cookieName, userId, 365);
      }

      return userId;
    },

    /**
     * Get cookie value
     */
    getCookie: function(name) {
      var match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
      return match ? match[2] : null;
    },

    /**
     * Set cookie
     */
    setCookie: function(name, value, days) {
      var expires = '';
      if (days) {
        var date = new Date();
        date.setTime(date.getTime() + (days * 24 * 60 * 60 * 1000));
        expires = '; expires=' + date.toUTCString();
      }
      document.cookie = name + '=' + value + expires + '; path=/';
    },

    /**
     * Get cached variant from localStorage
     */
    getCachedVariant: function() {
      if (typeof localStorage === 'undefined') return null;

      try {
        var cached = localStorage.getItem(this.localStorageKey);
        return cached ? JSON.parse(cached) : null;
      } catch (e) {
        return null;
      }
    },

    /**
     * Cache variant in localStorage
     */
    cacheVariant: function(assignment) {
      if (typeof localStorage === 'undefined') return;

      try {
        localStorage.setItem(this.localStorageKey, JSON.stringify(assignment));
      } catch (e) {
        // Ignore localStorage errors
      }
    },

    /**
     * Call assignment API
     */
    assignVariant: function(userId, callback) {
      var xhr = new XMLHttpRequest();
      var self = this;

      xhr.onreadystatechange = function() {
        if (xhr.readyState === 4) {
          if (xhr.status === 200) {
            try {
              var response = JSON.parse(xhr.responseText);
              if (response.success) {
                callback(null, response.assignment);
              } else {
                callback(new Error(response.error || 'Assignment failed'));
              }
            } catch (e) {
              callback(e);
            }
          } else {
            callback(new Error('HTTP ' + xhr.status));
          }
        }
      };

      xhr.open('POST', window.location.origin + this.assignEndpoint, true);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.send(JSON.stringify({ userId: userId }));
    },

    /**
     * Send assignment event to PostHog
     */
    trackAssignment: function(assignment) {
      if (typeof window.posthog !== 'undefined' && window.posthog.capture) {
        window.posthog.capture('experiment_assigned', {
          test_id: this.testId,
          test_name: this.testName,
          variant_id: assignment.variant.id,
          variant_name: assignment.variant.name,
          assigned_at: assignment.assigned_at
        });

        // Set user property for variant assignment
        window.posthog.people.set({
          ['test_' + this.testId + '_variant']: assignment.variant.name
        });
      }
    },

    /**
     * Apply visual changes for assigned variant
     */
    applyChanges: function(variant) {
      if (!variant.config || !variant.config.changes || variant.config.changes.length === 0) {
        return; // No changes to apply
      }

      var changes = variant.config.changes;
      for (var i = 0; i < changes.length; i++) {
        var change = changes[i];
        try {
          var elements = document.querySelectorAll(change.selector);

          if (elements.length === 0) {
            console.warn('A/B Test: No elements found for selector "' + change.selector + '"');
            continue;
          }

          for (var j = 0; j < elements.length; j++) {
            var element = elements[j];

            switch(change.changeType) {
              case 'text':
                element.textContent = change.value;
                break;
              case 'backgroundColor':
                element.style.backgroundColor = change.value;
                break;
              case 'color':
                element.style.color = change.value;
                break;
              case 'href':
                if (element.tagName === 'A') {
                  element.href = change.value;
                }
                break;
              case 'display':
                element.style.display = change.value;
                break;
              case 'className':
                // Add class if it doesn't exist
                if (!element.classList.contains(change.value)) {
                  element.classList.add(change.value);
                }
                break;
              default:
                console.warn('A/B Test: Unknown change type "' + change.changeType + '"');
            }
          }
        } catch (e) {
          console.error('A/B Test: Error applying change', change, e);
        }
      }
    },

    /**
     * Match a single pattern against a path
     */
    matchPattern: function(path, pattern, config) {
      var testPath = path;
      var testPattern = pattern;

      if (!config.caseSensitive) {
        testPath = testPath.toLowerCase();
        testPattern = testPattern.toLowerCase();
      }

      switch(config.matchType) {
        case 'exact':
          return testPath === testPattern;

        case 'wildcard':
          // Escape special regex characters except *
          var specialChars = '.+?^$' + String.fromCharCode(123) + String.fromCharCode(125) + '()|[]' + String.fromCharCode(92);
          var regexPattern = testPattern.split('').map(function(char) {
            if (char === '*') return '.*';
            if (specialChars.indexOf(char) !== -1) return '\\\\' + char;
            return char;
          }).join('');
          try {
            return new RegExp('^' + regexPattern + '$').test(testPath);
          } catch (e) {
            console.error('A/B Test: Invalid wildcard pattern', testPattern, e);
            return false;
          }

        case 'regex':
          try {
            return new RegExp(pattern).test(path);
          } catch (e) {
            console.error('A/B Test: Invalid regex pattern', pattern, e);
            return false;
          }

        case 'contains':
          return testPath.indexOf(testPattern) !== -1;

        default:
          return false;
      }
    },

    /**
     * Check if current URL matches targeting rules
     */
    checkUrlMatch: function(urlTargeting) {
      if (!urlTargeting || !urlTargeting.enabled) {
        return true;
      }

      var currentPath = window.location.pathname;
      // Remove trailing slash unless it's root
      if (currentPath !== '/' && currentPath.endsWith('/')) {
        currentPath = currentPath.slice(0, -1);
      }

      // Check exclude patterns first
      if (urlTargeting.excludePatterns && urlTargeting.excludePatterns.length > 0) {
        for (var i = 0; i < urlTargeting.excludePatterns.length; i++) {
          if (this.matchPattern(currentPath, urlTargeting.excludePatterns[i], urlTargeting)) {
            console.log('A/B Test: URL excluded by pattern', urlTargeting.excludePatterns[i]);
            return false;
          }
        }
      }

      // Check include patterns
      if (urlTargeting.includePatterns && urlTargeting.includePatterns.length > 0) {
        for (var i = 0; i < urlTargeting.includePatterns.length; i++) {
          if (this.matchPattern(currentPath, urlTargeting.includePatterns[i], urlTargeting)) {
            console.log('A/B Test: URL matched pattern', urlTargeting.includePatterns[i]);
            return true;
          }
        }
        return false;
      }

      return false;
    },

    /**
     * Initialize the assignment
     */
    init: function() {
      // Check URL targeting FIRST
      if (!this.checkUrlMatch(this.urlTargeting)) {
        console.log('A/B Test: Skipped due to URL targeting');
        return;
      }
      var startTime = Date.now();
      var self = this;

      // Check cache first
      var cached = this.getCachedVariant();
      if (cached) {
        this.trackAssignment(cached);
        window.ABTestVariant = cached.variant;
        // Apply visual changes
        this.applyChanges(cached.variant);
        return;
      }

      // Get user ID
      var userId = this.getUserId();

      // Assign variant
      this.assignVariant(userId, function(error, assignment) {
        if (error) {
          console.error('A/B Test assignment failed:', error);
          return;
        }

        // Cache the assignment
        self.cacheVariant(assignment);

        // Track in PostHog
        self.trackAssignment(assignment);

        // Expose variant globally
        window.ABTestVariant = assignment.variant;

        // Apply visual changes
        self.applyChanges(assignment.variant);

        // Performance check
        var duration = Date.now() - startTime;
        if (duration > 100) {
          console.warn('A/B Test assignment took ' + duration + 'ms (target: <100ms)');
        }
      });
    }
  };

  // Auto-initialize when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() {
      ABTestingPlatform.init();
    });
  } else {
    ABTestingPlatform.init();
  }

  // Expose globally for debugging
  window.ABTestingPlatform = ABTestingPlatform;
})();
`;
}

export default router;
