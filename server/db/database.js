import DatabaseConstructor from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

class Database {
  constructor(dbPath = './data/ab-testing.db') {
    this.dbPath = dbPath;
    this.db = null;
  }

  initialize() {
    // Ensure data directory exists
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    this.db = new DatabaseConstructor(this.dbPath);
    this.db.pragma('foreign_keys = ON');

    this.createTables();
  }

  createTables() {
    // Tests table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS tests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        hypothesis TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('draft', 'running', 'stopped', 'completed')),
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        deleted_at TEXT DEFAULT NULL,
        url_targeting TEXT DEFAULT NULL
      )
    `);

    // Variants table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS variants (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        test_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        is_control INTEGER NOT NULL DEFAULT 0,
        traffic_allocation REAL NOT NULL DEFAULT 0.5,
        config TEXT DEFAULT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (test_id) REFERENCES tests(id) ON DELETE CASCADE,
        UNIQUE(test_id, name)
      )
    `);

    // Success metrics table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS success_metrics (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        test_id INTEGER NOT NULL,
        event_name TEXT NOT NULL,
        metric_type TEXT NOT NULL CHECK(metric_type IN ('primary', 'secondary')),
        goal_type TEXT NOT NULL CHECK(goal_type IN ('increase', 'decrease', 'maintain')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (test_id) REFERENCES tests(id) ON DELETE CASCADE
      )
    `);

    // Assignments table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS assignments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        test_id INTEGER NOT NULL,
        variant_id INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        assigned_at TEXT NOT NULL,
        FOREIGN KEY (test_id) REFERENCES tests(id) ON DELETE CASCADE,
        FOREIGN KEY (variant_id) REFERENCES variants(id) ON DELETE CASCADE,
        UNIQUE(test_id, user_id)
      )
    `);

    // Audit log table
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        test_id INTEGER NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id INTEGER NOT NULL,
        action TEXT NOT NULL CHECK(action IN ('CREATE', 'UPDATE', 'DELETE')),
        user_id TEXT NOT NULL,
        before_state TEXT DEFAULT NULL,
        after_state TEXT DEFAULT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (test_id) REFERENCES tests(id) ON DELETE CASCADE
      )
    `);

    // Create indexes
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_tests_status ON tests(status) WHERE deleted_at IS NULL;
      CREATE INDEX IF NOT EXISTS idx_assignments_user ON assignments(user_id);
      CREATE INDEX IF NOT EXISTS idx_assignments_test ON assignments(test_id);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_test ON audit_logs(test_id);
    `);
  }

  // Test CRUD operations
  createTest({ name, hypothesis, status, created_by, url_targeting = null }) {
    const stmt = this.db.prepare(`
      INSERT INTO tests (name, hypothesis, status, created_by, url_targeting)
      VALUES (?, ?, ?, ?, ?)
    `);

    const result = stmt.run(name, hypothesis, status, created_by, url_targeting);
    const test = this.getTest(result.lastInsertRowid);

    // Log to audit trail
    this.logAudit({
      test_id: test.id,
      entity_type: 'test',
      entity_id: test.id,
      action: 'CREATE',
      user_id: created_by,
      after_state: JSON.stringify(test)
    });

    return test;
  }

  getTest(id) {
    const stmt = this.db.prepare(`
      SELECT * FROM tests WHERE id = ? AND deleted_at IS NULL
    `);
    return stmt.get(id) || null;
  }

  listTests() {
    const stmt = this.db.prepare(`
      SELECT * FROM tests WHERE deleted_at IS NULL ORDER BY created_at DESC
    `);
    return stmt.all();
  }

  updateTest(id, updates) {
    const before = this.getTest(id);
    if (!before) throw new Error('Test not found');

    const allowedFields = ['name', 'hypothesis', 'status', 'url_targeting'];
    const fields = Object.keys(updates).filter(k => allowedFields.includes(k));

    if (fields.length === 0) return before;

    const setClause = fields.map(f => `${f} = ?`).join(', ');
    const values = fields.map(f => updates[f]);

    const stmt = this.db.prepare(`
      UPDATE tests
      SET ${setClause}, updated_at = datetime('now')
      WHERE id = ?
    `);

    stmt.run(...values, id);
    const after = this.getTest(id);

    // Log to audit trail
    this.logAudit({
      test_id: id,
      entity_type: 'test',
      entity_id: id,
      action: 'UPDATE',
      user_id: before.created_by, // In production, this should be current user
      before_state: JSON.stringify(before),
      after_state: JSON.stringify(after)
    });

    return after;
  }

  deleteTest(id) {
    const test = this.getTest(id);
    if (!test) throw new Error('Test not found');

    const stmt = this.db.prepare(`
      UPDATE tests SET deleted_at = datetime('now') WHERE id = ?
    `);
    stmt.run(id);

    // Log to audit trail
    this.logAudit({
      test_id: id,
      entity_type: 'test',
      entity_id: id,
      action: 'DELETE',
      user_id: test.created_by,
      before_state: JSON.stringify(test)
    });
  }

  // Variant operations
  createVariant({ test_id, name, is_control, traffic_allocation, config = null }) {
    const stmt = this.db.prepare(`
      INSERT INTO variants (test_id, name, is_control, traffic_allocation, config)
      VALUES (?, ?, ?, ?, ?)
    `);

    const result = stmt.run(test_id, name, is_control ? 1 : 0, traffic_allocation, config);

    const variant = this.db.prepare('SELECT * FROM variants WHERE id = ?').get(result.lastInsertRowid);
    // Convert SQLite integer to boolean
    variant.is_control = Boolean(variant.is_control);
    return variant;
  }

  getVariantsByTestId(testId) {
    const stmt = this.db.prepare(`
      SELECT * FROM variants WHERE test_id = ? ORDER BY is_control DESC, created_at ASC
    `);
    const variants = stmt.all(testId);
    // Convert SQLite integers to booleans
    return variants.map(v => ({ ...v, is_control: Boolean(v.is_control) }));
  }

  // Metrics operations
  createMetric({ test_id, event_name, metric_type, goal_type }) {
    const stmt = this.db.prepare(`
      INSERT INTO success_metrics (test_id, event_name, metric_type, goal_type)
      VALUES (?, ?, ?, ?)
    `);

    const result = stmt.run(test_id, event_name, metric_type, goal_type);

    return this.db.prepare('SELECT * FROM success_metrics WHERE id = ?').get(result.lastInsertRowid);
  }

  getMetricsByTestId(testId) {
    const stmt = this.db.prepare(`
      SELECT * FROM success_metrics WHERE test_id = ? ORDER BY metric_type ASC
    `);
    return stmt.all(testId);
  }

  // Assignment operations
  createAssignment({ test_id, variant_id, user_id, assigned_at }) {
    const stmt = this.db.prepare(`
      INSERT INTO assignments (test_id, variant_id, user_id, assigned_at)
      VALUES (?, ?, ?, ?)
    `);

    const result = stmt.run(test_id, variant_id, user_id, assigned_at);

    return this.db.prepare('SELECT * FROM assignments WHERE id = ?').get(result.lastInsertRowid);
  }

  getAssignment(testId, userId) {
    const stmt = this.db.prepare(`
      SELECT * FROM assignments WHERE test_id = ? AND user_id = ?
    `);
    return stmt.get(testId, userId) || null;
  }

  // Audit log operations
  logAudit({ test_id, entity_type, entity_id, action, user_id, before_state = null, after_state = null }) {
    const stmt = this.db.prepare(`
      INSERT INTO audit_logs (test_id, entity_type, entity_id, action, user_id, before_state, after_state)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(test_id, entity_type, entity_id, action, user_id, before_state, after_state);
  }

  getAuditLogs(testId) {
    const stmt = this.db.prepare(`
      SELECT * FROM audit_logs WHERE test_id = ? ORDER BY created_at DESC, id DESC
    `);
    return stmt.all(testId);
  }

  deleteAuditLog(id) {
    throw new Error('Audit logs are immutable and cannot be deleted');
  }

  close() {
    if (this.db) {
      this.db.close();
    }
  }
}

export default Database;
