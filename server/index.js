import dotenv from 'dotenv';
import app from './app.js';
import Database from './db/database.js';
import PostHogQueryService from './services/posthog-query.js';
import ConversionAggregator from './services/conversion-aggregator.js';
import AssignmentService from './services/assignment.js';
import StatisticsService from './services/statistics.js';
import { PostHog } from 'posthog-node';

dotenv.config();

const PORT = process.env.PORT || 3000;
const DB_PATH = process.env.DATABASE_PATH || './data/ab-testing.db';

// Initialize database
const db = new Database(DB_PATH);
db.initialize();

// Initialize PostHog client (if credentials provided)
let posthogClient = null;
if (process.env.POSTHOG_API_KEY && process.env.POSTHOG_PROJECT_ID) {
  posthogClient = new PostHog(process.env.POSTHOG_API_KEY, {
    host: process.env.POSTHOG_HOST || 'https://app.posthog.com'
  });
  console.log('PostHog client initialized');
}

// Initialize services
const posthogQueryService = new PostHogQueryService(posthogClient, db);
const conversionAggregator = new ConversionAggregator();
const assignmentService = new AssignmentService();
const statisticsService = new StatisticsService();

// Make services available to routes
app.locals.db = db;
app.locals.posthog = posthogClient;
app.locals.posthogQueryService = posthogQueryService;
app.locals.conversionAggregator = conversionAggregator;
app.locals.assignmentService = assignmentService;
app.locals.statisticsService = statisticsService;

// Start server
const server = app.listen(PORT, () => {
  console.log('================================');
  console.log('A/B Testing Platform Server');
  console.log('================================');
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`Database: ${DB_PATH}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log('================================');
  console.log('API Endpoints:');
  console.log(`  POST   http://localhost:${PORT}/api/tests`);
  console.log(`  GET    http://localhost:${PORT}/api/tests`);
  console.log(`  GET    http://localhost:${PORT}/api/tests/:id`);
  console.log(`  GET    http://localhost:${PORT}/api/tests/:id/results`);
  console.log(`  GET    http://localhost:${PORT}/api/tests/:id/snippet`);
  console.log(`  POST   http://localhost:${PORT}/api/tests/:id/assign`);
  console.log(`  PATCH  http://localhost:${PORT}/api/tests/:id`);
  console.log(`  DELETE http://localhost:${PORT}/api/tests/:id`);
  console.log(`  GET    http://localhost:${PORT}/api/audit-logs/:testId`);
  console.log(`  GET    http://localhost:${PORT}/health`);
  console.log('================================');
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM signal received: closing HTTP server');
  server.close(() => {
    console.log('HTTP server closed');
    db.close();
    if (posthogClient) {
      posthogClient.shutdown();
    }
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('\nSIGINT signal received: closing HTTP server');
  server.close(() => {
    console.log('HTTP server closed');
    db.close();
    if (posthogClient) {
      posthogClient.shutdown();
    }
    process.exit(0);
  });
});
