import Database from './database.js';
import dotenv from 'dotenv';

dotenv.config();

const dbPath = process.env.DATABASE_PATH || './data/ab-testing.db';

console.log('Initializing database at:', dbPath);

const db = new Database(dbPath);
db.initialize();

console.log('✓ Database initialized successfully');
console.log('✓ Tables created: tests, variants, success_metrics, assignments, audit_logs');
console.log('✓ Indexes created for optimal performance');

db.close();
