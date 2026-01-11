import express from 'express';

const router = express.Router();

// GET /api/audit-logs/:testId - Retrieve audit logs for a test
router.get('/:testId', (req, res) => {
  try {
    const { testId } = req.params;
    const { action, user_id } = req.query;
    const db = req.app.locals.db;

    let logs = db.getAuditLogs(parseInt(testId));

    // Apply filters
    if (action) {
      logs = logs.filter(log => log.action === action);
    }

    if (user_id) {
      logs = logs.filter(log => log.user_id === user_id);
    }

    res.json({
      success: true,
      logs: logs
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// DELETE /api/audit-logs/:id - Prevent deletion (immutability)
router.delete('/:id', (req, res) => {
  res.status(403).json({
    success: false,
    error: 'Audit logs are immutable and cannot be deleted'
  });
});

// PATCH /api/audit-logs/:id - Prevent modification (immutability)
router.patch('/:id', (req, res) => {
  res.status(403).json({
    success: false,
    error: 'Audit logs are immutable and cannot be modified'
  });
});

export default router;
