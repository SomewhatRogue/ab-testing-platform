# Automated A/B Testing Platform

A TDD-first automated A/B testing platform with PostHog integration.

## Project Status

### Completed (52 tests passing):

#### Batch 1.1 - Foundation & Authentication
- **Database Schema & Models** (17 tests passing)
  - SQLite database with 5 core tables (tests, variants, success_metrics, assignments, audit_logs)
  - Full CRUD operations with audit trail
  - Soft delete support
  - Foreign key constraints and indexes

- **PostHog Authentication & Connection** (12 tests passing)
  - API key configuration and validation
  - Connection status tracking
  - Event tracking capabilities
  - User property management
  - Error handling and retry logic

- **Audit Trail Infrastructure** (10 tests passing)
  - Immutable audit logs for all test changes
  - Before/after state tracking
  - API endpoints for audit log retrieval
  - Filtering by action type and user

#### Batch 1.2 - Test Configuration & Metrics (13 tests passing)
- **Test Creation** (REQ-001)
  - Hypothesis validation (max 500 chars)
  - 2-5 variant support (Control + 1-4 treatments)
  - Required field validation

- **Success Metrics Configuration** (REQ-002)
  - Primary metric selection
  - 0-3 secondary metrics
  - Goal type specification (increase/decrease/maintain)

- **Traffic Allocation Configuration** (REQ-003)
  - Custom allocation percentages
  - Automatic equal distribution
  - Validation (must sum to 100% ±1%)

#### Batch 1.3 - Assignment & Tracking
- **Assignment Algorithm**
  - MurmurHash3 implementation for deterministic assignment
  - Consistent variant assignment (same user → same variant)
  - Traffic allocation respect (±2% at scale)
  - Performance optimized (<10ms per assignment)

### In Progress:
- Client-side assignment script generation
- Assignment event tracking to PostHog
- Conversion event collection

### Technology Stack

**Backend:**
- Node.js with Express.js
- better-sqlite3 (database)
- posthog-node (analytics)
- Zod (validation)

**Testing:**
- Jest (unit & integration tests)
- Supertest (API testing)
- 80%+ code coverage target

**Frontend (Planned):**
- React with TypeScript
- Vite (build tool)

## Quick Start

### Installation

```bash
cd ab-testing-platform
npm install
```

### Database Setup

```bash
npm run migrate
```

### Running Tests

```bash
# Run all tests
npm test

# Run specific test file
npm test -- database.test.js

# Watch mode
npm run test:watch

# Coverage report
npm run test:coverage
```

### Development Server

#### Local Development
```bash
npm run dev
```

Server runs on http://localhost:3000

#### Server Setup with Tailscale (Colby Server)

When running on a remote server accessed via Tailscale, you need to bind the server to the Tailscale network interface so you can access it from your browser:

1. **Find your Tailscale IP address:**
   ```bash
   tailscale ip -4
   ```
   This will return something like `100.x.x.x`

2. **Start the server bound to all interfaces:**
   ```bash
   # Modify server/index.js to bind to 0.0.0.0 instead of localhost
   # Or use environment variable:
   HOST=0.0.0.0 npm run dev
   ```

3. **Access from your browser:**
   ```
   http://100.x.x.x:3000
   ```
   Replace `100.x.x.x` with your actual Tailscale IP address

**Important:** On the Colby server, **DO NOT use `localhost:3000`** - you must use the Tailscale IP address to access the application from your browser.

## API Endpoints

### Tests
- `POST /api/tests` - Create a new test
- `GET /api/tests` - List all tests
- `GET /api/tests/:id` - Get specific test
- `PATCH /api/tests/:id` - Update test
- `DELETE /api/tests/:id` - Soft delete test

### Audit Logs
- `GET /api/audit-logs/:testId` - Get audit logs for a test
- `GET /api/audit-logs/:testId?action=UPDATE` - Filter by action
- `GET /api/audit-logs/:testId?user_id=user-123` - Filter by user

### Health Check
- `GET /health` - Server health status

## Database Schema

### tests
- id, name, hypothesis, status (draft/running/stopped/completed)
- created_by, created_at, updated_at, deleted_at

### variants
- id, test_id, name, is_control, traffic_allocation, config

### success_metrics
- id, test_id, event_name, metric_type (primary/secondary)
- goal_type (increase/decrease/maintain)

### assignments
- id, test_id, variant_id, user_id, assigned_at
- Unique constraint on (test_id, user_id)

### audit_logs
- id, test_id, entity_type, entity_id, action (CREATE/UPDATE/DELETE)
- user_id, before_state, after_state, created_at
- Immutable (no updates or deletes allowed)

## Example: Creating a Test

```bash
curl -X POST http://localhost:3000/api/tests \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Homepage CTA Test",
    "hypothesis": "Changing button color to green will increase conversions by 10%",
    "status": "draft",
    "created_by": "user-123",
    "variants": [
      { "name": "Control", "is_control": true, "traffic_allocation": 0.5 },
      { "name": "Green Button", "is_control": false, "traffic_allocation": 0.5 }
    ],
    "metrics": [
      { "event_name": "signup_completed", "metric_type": "primary", "goal_type": "increase" },
      { "event_name": "page_load_time", "metric_type": "secondary", "goal_type": "decrease" }
    ]
  }'
```

## Project Structure

```
ab-testing-platform/
├── server/
│   ├── db/
│   │   ├── database.js          # Database layer
│   │   └── migrate.js            # Migration script
│   ├── routes/
│   │   ├── tests.js              # Test API endpoints
│   │   └── audit.js              # Audit log endpoints
│   ├── services/
│   │   ├── posthog.js            # PostHog integration
│   │   └── assignment.js         # Assignment algorithm
│   ├── app.js                    # Express app
│   └── index.js                  # Server entry point
├── __tests__/
│   ├── unit/
│   │   ├── database.test.js      # Database tests
│   │   ├── posthog.test.js       # PostHog tests
│   │   └── assignment.test.js    # Assignment tests
│   └── integration/
│       ├── audit-trail.test.js   # Audit API tests
│       └── test-creation.test.js # Test creation tests
├── data/                          # SQLite database files
├── package.json
├── jest.config.js
└── README.md
```

## Requirements Implemented

- **REQ-001**: Test creation with hypothesis and variants ✅
- **REQ-002**: Success metrics configuration ✅
- **REQ-003**: Traffic allocation configuration ✅
- **REQ-007**: PostHog authentication ✅
- **REQ-008**: Event tracking (in progress)
- **REQ-013**: Variant assignment algorithm ✅
- **REQ-014**: Event data collection (in progress)
- **REQ-026**: Audit trail system ✅

## Next Steps

1. Complete Phase 1.3 - Assignment & Tracking
   - Client-side assignment script
   - PostHog event tracking integration
   - Conversion event collection

2. Phase 1.5 - Statistical Analysis
   - Sample size calculator
   - Hypothesis testing engine
   - Effect size calculation

3. Phase 1.6 - Dashboard & Reporting
   - Real-time dashboard
   - Test result summaries
   - CSV export

## Testing Philosophy

This project follows strict TDD principles:
1. **RED**: Write failing tests first
2. **GREEN**: Write minimal code to pass
3. **REFACTOR**: Clean up while keeping tests green
4. **VERIFY**: Run full suite to ensure no regressions

Current test coverage: 52 passing tests across 4 test suites.

## License

MIT
