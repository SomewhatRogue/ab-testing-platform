import { useState, useEffect } from 'react'
import './App.css'
import { getChangeTypeConfig, isValidChangeValue } from './utils/validation.js'

const API_URL = 'http://localhost:3000/api'

function App() {
  const [tests, setTests] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [selectedTestResults, setSelectedTestResults] = useState(null)
  const [loadingResults, setLoadingResults] = useState(false)
  const [formData, setFormData] = useState({
    name: '',
    hypothesis: '',
    created_by: 'user@example.com',
    variants: [
      {
        name: 'Control',
        is_control: true,
        traffic_allocation: 0.5,
        config: { changes: [] }
      },
      {
        name: 'Treatment',
        is_control: false,
        traffic_allocation: 0.5,
        config: { changes: [] }
      }
    ],
    metrics: [
      { event_name: 'conversion', metric_type: 'primary', goal_type: 'increase' }
    ],
    url_targeting: {
      enabled: false,
      matchType: 'exact',
      includePatterns: [],
      excludePatterns: [],
      caseSensitive: false
    }
  })
  const [validationErrors, setValidationErrors] = useState({})

  useEffect(() => {
    fetchTests()
  }, [])

  const fetchTests = async () => {
    try {
      setLoading(true)
      const response = await fetch(`${API_URL}/tests`)
      const data = await response.json()
      setTests(data.tests || [])
      setError(null)
    } catch (err) {
      setError('Failed to fetch tests: ' + err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleCreateTest = async (e) => {
    e.preventDefault()
    try {
      setLoading(true)
      const response = await fetch(`${API_URL}/tests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      })
      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to create test')
      }
      const data = await response.json()
      await fetchTests() // Refresh the list
      setShowCreateForm(false)
      setFormData({
        name: '',
        hypothesis: '',
        created_by: 'user@example.com',
        variants: [
          {
            name: 'Control',
            is_control: true,
            traffic_allocation: 0.5,
            config: { changes: [] }
          },
          {
            name: 'Treatment',
            is_control: false,
            traffic_allocation: 0.5,
            config: { changes: [] }
          }
        ],
        metrics: [
          { event_name: 'conversion', metric_type: 'primary', goal_type: 'increase' }
        ],
        url_targeting: {
          enabled: false,
          matchType: 'exact',
          includePatterns: [],
          excludePatterns: [],
          caseSensitive: false
        }
      })
      setError(null)
    } catch (err) {
      setError('Failed to create test: ' + err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleDeleteTest = async (id) => {
    if (!confirm('Are you sure you want to delete this test?')) return
    try {
      await fetch(`${API_URL}/tests/${id}`, { method: 'DELETE' })
      setTests(tests.filter(t => t.id !== id))
    } catch (err) {
      setError('Failed to delete test: ' + err.message)
    }
  }

  const [showWebflowGuide, setShowWebflowGuide] = useState(null)

  const handleGetSnippet = async (testId) => {
    try {
      const response = await fetch(`${API_URL}/tests/${testId}/snippet`)
      const scriptCode = await response.text()

      // Show Webflow deployment guide
      setShowWebflowGuide({
        testId,
        scriptCode,
        scriptUrl: `${window.location.origin}/api/tests/${testId}/snippet`
      })
    } catch (err) {
      setError('Failed to get snippet: ' + err.message)
    }
  }

  const handleToggleStatus = async (id, currentStatus) => {
    const newStatus = currentStatus === 'running' ? 'stopped' : 'running'
    try {
      const response = await fetch(`${API_URL}/tests/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus })
      })
      if (!response.ok) {
        throw new Error('Failed to update status')
      }
      await fetchTests() // Refresh the list
    } catch (err) {
      setError('Failed to update test status: ' + err.message)
    }
  }

  const handleViewResults = async (test) => {
    try {
      setLoadingResults(true)
      const response = await fetch(`${API_URL}/tests/${test.id}/results`)
      if (!response.ok) {
        throw new Error('Failed to fetch results')
      }
      const data = await response.json()
      setSelectedTestResults({ ...data, testName: test.name })
      setError(null)
    } catch (err) {
      setError('Failed to fetch results: ' + err.message)
    } finally {
      setLoadingResults(false)
    }
  }

  const formatPercentage = (value) => {
    return (value * 100).toFixed(2) + '%'
  }

  const formatNumber = (value) => {
    return value.toLocaleString()
  }

  const handleAddChange = (variantIdx) => {
    const newVariants = [...formData.variants]
    newVariants[variantIdx].config.changes.push({
      selector: '',
      changeType: 'text',
      value: ''
    })
    setFormData({...formData, variants: newVariants})
  }

  const handleRemoveChange = (variantIdx, changeIdx) => {
    const newVariants = [...formData.variants]
    newVariants[variantIdx].config.changes.splice(changeIdx, 1)
    setFormData({...formData, variants: newVariants})
  }

  const handleChangeUpdate = (variantIdx, changeIdx, field, value) => {
    const newVariants = [...formData.variants]
    newVariants[variantIdx].config.changes[changeIdx][field] = value
    setFormData({...formData, variants: newVariants})

    // Validate the value if it's the 'value' field
    if (field === 'value') {
      const change = newVariants[variantIdx].config.changes[changeIdx]
      const errorKey = `${variantIdx}-${changeIdx}-value`
      const newErrors = {...validationErrors}

      if (value && !isValidChangeValue(change.changeType, value)) {
        const config = getChangeTypeConfig(change.changeType)
        newErrors[errorKey] = config.errorMessage
      } else {
        delete newErrors[errorKey]
      }

      setValidationErrors(newErrors)
    }
  }

  const handleAddUrlPattern = (type) => {
    const newTargeting = {...formData.url_targeting}
    if (type === 'include') {
      newTargeting.includePatterns = [...newTargeting.includePatterns, '']
    } else {
      newTargeting.excludePatterns = [...newTargeting.excludePatterns, '']
    }
    setFormData({...formData, url_targeting: newTargeting})
  }

  const handleRemoveUrlPattern = (type, idx) => {
    const newTargeting = {...formData.url_targeting}
    if (type === 'include') {
      newTargeting.includePatterns.splice(idx, 1)
    } else {
      newTargeting.excludePatterns.splice(idx, 1)
    }
    setFormData({...formData, url_targeting: newTargeting})
  }

  const handleUpdateUrlPattern = (type, idx, value) => {
    const newTargeting = {...formData.url_targeting}
    if (type === 'include') {
      newTargeting.includePatterns[idx] = value
    } else {
      newTargeting.excludePatterns[idx] = value
    }
    setFormData({...formData, url_targeting: newTargeting})
  }

  const getUrlPlaceholder = (matchType) => {
    switch(matchType) {
      case 'exact': return '/pricing'
      case 'wildcard': return '/blog/*'
      case 'regex': return '^/products/[0-9]+$'
      case 'contains': return 'checkout'
      default: return ''
    }
  }

  return (
    <div className="container">
      <header>
        <h1>🧪 A/B Testing Platform</h1>
        <p className="subtitle">Automated experimentation with PostHog integration</p>
      </header>

      {error && (
        <div className="error-banner">
          ⚠️ {error}
          <button onClick={() => setError(null)}>×</button>
        </div>
      )}

      <div className="actions">
        <button
          className="btn-primary"
          onClick={() => setShowCreateForm(!showCreateForm)}
        >
          {showCreateForm ? 'Cancel' : '+ Create New Test'}
        </button>
        <button className="btn-secondary" onClick={fetchTests} disabled={loading}>
          🔄 Refresh
        </button>
      </div>

      {showCreateForm && (
        <div className="card form-card">
          <h2>Create A/B Test</h2>
          <form onSubmit={handleCreateTest}>
            <div className="form-group">
              <label>Test Name *</label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({...formData, name: e.target.value})}
                placeholder="e.g., Homepage CTA Button Test"
                required
              />
            </div>

            <div className="form-group">
              <label>Hypothesis *</label>
              <textarea
                value={formData.hypothesis}
                onChange={(e) => setFormData({...formData, hypothesis: e.target.value})}
                placeholder="e.g., Changing the CTA button from blue to green will increase conversions by 10%"
                rows="3"
                required
              />
            </div>

            <div className="form-group">
              <label>Variants & Variant Changes</label>
              <p className="form-help">Configure what each variant should look like on your website</p>
              {formData.variants.map((variant, variantIdx) => (
                <div key={variantIdx} className="variant-config-card">
                  <div className="variant-header">
                    <input
                      type="text"
                      value={variant.name}
                      onChange={(e) => {
                        const newVariants = [...formData.variants]
                        newVariants[variantIdx].name = e.target.value
                        setFormData({...formData, variants: newVariants})
                      }}
                      placeholder="Variant name"
                      className="variant-name-input"
                    />
                    <div className="traffic-input">
                      <input
                        type="number"
                        value={Math.round(variant.traffic_allocation * 100)}
                        onChange={(e) => {
                          const newVariants = [...formData.variants]
                          newVariants[variantIdx].traffic_allocation = parseInt(e.target.value) / 100
                          setFormData({...formData, variants: newVariants})
                        }}
                        min="0"
                        max="100"
                        placeholder="%"
                      />
                      <span>% traffic</span>
                    </div>
                  </div>

                  <div className="variant-changes">
                    <h4>Variant Changes for {variant.name}</h4>
                    {variant.config.changes.map((change, changeIdx) => {
                      const config = getChangeTypeConfig(change.changeType)
                      const errorKey = `${variantIdx}-${changeIdx}-value`
                      const hasError = validationErrors[errorKey]
                      const isValid = change.value && !hasError

                      return (
                        <div key={changeIdx} className="change-row">
                          {config.needsSelector && (
                            <input
                              type="text"
                              value={change.selector}
                              onChange={(e) => handleChangeUpdate(variantIdx, changeIdx, 'selector', e.target.value)}
                              placeholder="CSS Selector (e.g., #my-button, .cta-btn)"
                              className="change-selector"
                            />
                          )}
                          {!config.needsSelector && (
                            <div className="selector-note">
                              {config.note}
                            </div>
                          )}
                          <select
                            value={change.changeType}
                            onChange={(e) => handleChangeUpdate(variantIdx, changeIdx, 'changeType', e.target.value)}
                            className="change-type"
                          >
                            <option value="text">Text Content</option>
                            <option value="backgroundColor">Background Color</option>
                            <option value="color">Text Color</option>
                            <option value="href">Link URL</option>
                            <option value="display">Show/Hide</option>
                            <option value="className">CSS Class</option>
                            <option value="pageRedirect">Page Redirect</option>
                          </select>
                          <div className="change-value-container">
                            {config.inputType === 'select' ? (
                              <select
                                value={change.value}
                                onChange={(e) => handleChangeUpdate(variantIdx, changeIdx, 'value', e.target.value)}
                                className={`change-value ${hasError ? 'change-input-invalid' : isValid ? 'change-input-valid' : ''}`}
                              >
                                <option value="">Select...</option>
                                {config.options.map(opt => (
                                  <option key={opt} value={opt}>{opt}</option>
                                ))}
                              </select>
                            ) : config.inputType === 'color' ? (
                              <div className="color-input-wrapper">
                                <input
                                  type="color"
                                  value={change.value || '#000000'}
                                  onChange={(e) => handleChangeUpdate(variantIdx, changeIdx, 'value', e.target.value)}
                                  className="color-picker"
                                />
                                <input
                                  type="text"
                                  value={change.value}
                                  onChange={(e) => handleChangeUpdate(variantIdx, changeIdx, 'value', e.target.value)}
                                  placeholder={config.placeholder}
                                  className={`change-value ${hasError ? 'change-input-invalid' : isValid ? 'change-input-valid' : ''}`}
                                />
                              </div>
                            ) : (
                              <input
                                type={config.inputType}
                                value={change.value}
                                onChange={(e) => handleChangeUpdate(variantIdx, changeIdx, 'value', e.target.value)}
                                placeholder={config.placeholder}
                                className={`change-value ${hasError ? 'change-input-invalid' : isValid ? 'change-input-valid' : ''}`}
                              />
                            )}
                            {hasError && (
                              <div className="validation-error">{validationErrors[errorKey]}</div>
                            )}
                            {isValid && (
                              <div className="validation-success">✓</div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveChange(variantIdx, changeIdx)}
                            className="btn-icon btn-danger-icon"
                          >
                            ×
                          </button>
                        </div>
                      )
                    })}
                    <button
                      type="button"
                      onClick={() => handleAddChange(variantIdx)}
                      className="btn-small btn-secondary"
                    >
                      + Add Variant Change
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="form-group">
              <label>Success Metric</label>
              <input
                type="text"
                value={formData.metrics[0].event_name}
                onChange={(e) => {
                  const newMetrics = [...formData.metrics]
                  newMetrics[0].event_name = e.target.value
                  setFormData({...formData, metrics: newMetrics})
                }}
                placeholder="PostHog event name (e.g., conversion, click, signup)"
              />
            </div>

            <div className="form-group">
              <label>URL Targeting (Optional)</label>
              <p className="form-help">
                Limit this test to specific pages. Leave disabled to run on all pages.
              </p>

              <div className="url-targeting-config">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={formData.url_targeting.enabled}
                    onChange={(e) => {
                      const newTargeting = {...formData.url_targeting}
                      newTargeting.enabled = e.target.checked
                      // Add a default pattern if enabling and none exist
                      if (e.target.checked && newTargeting.includePatterns.length === 0) {
                        newTargeting.includePatterns = ['']
                      }
                      setFormData({...formData, url_targeting: newTargeting})
                    }}
                  />
                  Enable URL targeting
                </label>

                {formData.url_targeting.enabled && (
                  <>
                    <div className="form-field">
                      <label>Match Type</label>
                      <select
                        value={formData.url_targeting.matchType}
                        onChange={(e) => {
                          const newTargeting = {...formData.url_targeting}
                          newTargeting.matchType = e.target.value
                          setFormData({...formData, url_targeting: newTargeting})
                        }}
                      >
                        <option value="exact">Exact Match</option>
                        <option value="wildcard">Wildcard (* pattern)</option>
                        <option value="regex">Regular Expression</option>
                        <option value="contains">Contains</option>
                      </select>
                    </div>

                    <div className="form-field">
                      <label>Include Patterns</label>
                      {formData.url_targeting.includePatterns.map((pattern, idx) => (
                        <div key={idx} className="pattern-row">
                          <input
                            type="text"
                            value={pattern}
                            onChange={(e) => handleUpdateUrlPattern('include', idx, e.target.value)}
                            placeholder={getUrlPlaceholder(formData.url_targeting.matchType)}
                            className="pattern-input"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveUrlPattern('include', idx)}
                            className="btn-icon btn-danger-icon"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => handleAddUrlPattern('include')}
                        className="btn-small btn-secondary"
                      >
                        + Add Pattern
                      </button>
                    </div>

                    <div className="form-field">
                      <label>Exclude Patterns (Optional)</label>
                      {formData.url_targeting.excludePatterns.map((pattern, idx) => (
                        <div key={idx} className="pattern-row">
                          <input
                            type="text"
                            value={pattern}
                            onChange={(e) => handleUpdateUrlPattern('exclude', idx, e.target.value)}
                            placeholder={getUrlPlaceholder(formData.url_targeting.matchType)}
                            className="pattern-input"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveUrlPattern('exclude', idx)}
                            className="btn-icon btn-danger-icon"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => handleAddUrlPattern('exclude')}
                        className="btn-small btn-secondary"
                      >
                        + Add Pattern
                      </button>
                    </div>

                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={formData.url_targeting.caseSensitive}
                        onChange={(e) => {
                          const newTargeting = {...formData.url_targeting}
                          newTargeting.caseSensitive = e.target.checked
                          setFormData({...formData, url_targeting: newTargeting})
                        }}
                      />
                      Case sensitive matching
                    </label>
                  </>
                )}
              </div>
            </div>

            <div className="form-actions">
              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? 'Creating...' : 'Create Test'}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setShowCreateForm(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="tests-section">
        <h2>Active Tests ({tests.length})</h2>

        {loading && <p>Loading tests...</p>}

        {!loading && tests.length === 0 && (
          <div className="empty-state">
            <p>No tests created yet. Click "Create New Test" to get started!</p>
          </div>
        )}

        <div className="tests-grid">
          {tests.map(test => (
            <div key={test.id} className="card test-card">
              <div className="test-header">
                <h3>{test.name}</h3>
                <span className={`status-badge status-${test.status}`}>
                  {test.status}
                </span>
              </div>

              <p className="hypothesis">{test.hypothesis}</p>

              <div className="test-meta">
                <div className="meta-item">
                  <strong>Variants:</strong>
                  <div className="variants-list">
                    {test.variants?.map((v, idx) => (
                      <span key={idx} className="variant-chip">
                        {v.name} ({Math.round(v.traffic_allocation * 100)}%)
                      </span>
                    ))}
                  </div>
                </div>

                <div className="meta-item">
                  <strong>Metrics:</strong>
                  <div className="metrics-list">
                    {test.metrics?.map((m, idx) => (
                      <span key={idx} className="metric-chip">
                        {m.event_name} ({m.goal_type})
                      </span>
                    ))}
                  </div>
                </div>

                {test.url_targeting && test.url_targeting.enabled && (
                  <div className="meta-item">
                    <strong>URL Targeting:</strong>
                    <div className="url-targeting-display">
                      <span className="targeting-type-badge">
                        {test.url_targeting.matchType}
                      </span>
                      <div className="targeting-patterns">
                        {test.url_targeting.includePatterns.map((p, idx) => (
                          <span key={idx} className="pattern-badge pattern-include">
                            + {p}
                          </span>
                        ))}
                        {test.url_targeting.excludePatterns && test.url_targeting.excludePatterns.map((p, idx) => (
                          <span key={idx} className="pattern-badge pattern-exclude">
                            - {p}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <div className="meta-item">
                  <strong>Created:</strong> {new Date(test.created_at).toLocaleDateString()}
                </div>
              </div>

              <div className="test-actions">
                <button
                  className={`btn-small ${test.status === 'running' ? 'btn-danger' : 'btn-primary'}`}
                  onClick={() => handleToggleStatus(test.id, test.status)}
                >
                  {test.status === 'running' ? '⏸ Stop Test' : '▶ Start Test'}
                </button>
                <button
                  className="btn-small btn-secondary"
                  onClick={() => handleViewResults(test)}
                  disabled={loadingResults}
                >
                  📊 View Results
                </button>
                <button
                  className="btn-small btn-secondary"
                  onClick={() => handleGetSnippet(test.id)}
                >
                  📋 Get Code
                </button>
                <button
                  className="btn-small btn-danger"
                  onClick={() => handleDeleteTest(test.id)}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {showWebflowGuide && (
        <div className="modal-overlay" onClick={() => setShowWebflowGuide(null)}>
          <div className="modal-content webflow-guide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>🚀 Webflow Deployment Guide</h2>
              <button className="close-btn" onClick={() => setShowWebflowGuide(null)}>×</button>
            </div>

            <div className="guide-content">
              <div className="guide-section">
                <h3>📋 Step 1: Copy the Script URL</h3>
                <div className="code-block">
                  <code>{showWebflowGuide.scriptUrl}</code>
                  <button
                    className="btn-small btn-secondary copy-btn"
                    onClick={() => {
                      navigator.clipboard.writeText(showWebflowGuide.scriptUrl)
                      alert('Script URL copied!')
                    }}
                  >
                    Copy URL
                  </button>
                </div>
              </div>

              <div className="guide-section">
                <h3>🌐 Step 2: Open Webflow Project Settings</h3>
                <ol className="guide-steps">
                  <li>Go to your <strong>Webflow Dashboard</strong></li>
                  <li>Select your project</li>
                  <li>Click <strong>Project Settings</strong> (gear icon)</li>
                  <li>Navigate to <strong>Custom Code</strong> tab</li>
                </ol>
              </div>

              <div className="guide-section">
                <h3>📝 Step 3: Add to Footer Code</h3>
                <p>In the <strong>"Footer Code"</strong> section, paste this:</p>
                <div className="code-block">
                  <pre>{`<script src="${showWebflowGuide.scriptUrl}" async></script>`}</pre>
                  <button
                    className="btn-small btn-secondary copy-btn"
                    onClick={() => {
                      navigator.clipboard.writeText(`<script src="${showWebflowGuide.scriptUrl}" async></script>`)
                      alert('Embed code copied!')
                    }}
                  >
                    Copy Code
                  </button>
                </div>
                <p className="guide-note">
                  ℹ️ <strong>Why Footer?</strong> This ensures the script loads after your page content, preventing any flicker or delays.
                </p>
              </div>

              <div className="guide-section">
                <h3>✅ Step 4: Publish Your Site</h3>
                <ol className="guide-steps">
                  <li>Click <strong>Save Changes</strong> in Project Settings</li>
                  <li>Click <strong>Publish</strong> (top right)</li>
                  <li>Select your publishing target (Webflow hosting or custom domain)</li>
                  <li>Click <strong>Publish to Selected Domains</strong></li>
                </ol>
              </div>

              <div className="guide-section highlight-section">
                <h3>🎯 Using CSS Selectors in Webflow</h3>
                <p>When configuring visual changes, use these Webflow-specific selectors:</p>
                <ul className="selector-examples">
                  <li><code>.button</code> - All buttons with Webflow's default button class</li>
                  <li><code>#cta-button</code> - Element with ID "cta-button" (add via Settings → Element Settings → ID)</li>
                  <li><code>[data-w-id="..."]</code> - Webflow's auto-generated ID (copy from Element Settings)</li>
                  <li><code>.section-hero .cta</code> - CTA inside hero section</li>
                </ul>
                <p className="guide-note">
                  💡 <strong>Tip:</strong> In Webflow Designer, click an element → Settings (⚙️) → set a custom ID or class for easier targeting
                </p>
              </div>

              <div className="guide-section">
                <h3>🧪 Step 5: Test It Works</h3>
                <ol className="guide-steps">
                  <li>Visit your published Webflow site</li>
                  <li>Open browser console (F12)</li>
                  <li>Look for: <code className="inline-code">ABTestVariant</code> in console</li>
                  <li>Your visual changes should be applied automatically!</li>
                </ol>
              </div>

              <div className="guide-section alert-section">
                <h3>⚠️ Important Notes</h3>
                <ul>
                  <li><strong>Test in Preview First:</strong> Use Webflow's Preview mode to test before publishing</li>
                  <li><strong>Cache Issues:</strong> Clear browser cache or use Incognito to see changes</li>
                  <li><strong>Mobile:</strong> Script works on mobile too - test on different devices!</li>
                  <li><strong>PostHog:</strong> Make sure PostHog is installed if you want automatic event tracking</li>
                </ul>
              </div>

              <div className="guide-section">
                <h3>🔧 Alternative: Embed via HTML Embed Element</h3>
                <p>If you want page-specific testing:</p>
                <ol className="guide-steps">
                  <li>Drag an <strong>HTML Embed</strong> element onto your page</li>
                  <li>Paste the script code (click button below)</li>
                  <li>Publish the page</li>
                </ol>
                <div className="code-block">
                  <button
                    className="btn-primary"
                    onClick={() => {
                      navigator.clipboard.writeText(`<script src="${showWebflowGuide.scriptUrl}" async></script>`)
                      alert('Embed code copied! Paste it into an HTML Embed element in Webflow.')
                    }}
                  >
                    Copy HTML Embed Code
                  </button>
                </div>
              </div>
            </div>

            <div className="modal-footer">
              <button className="btn-primary" onClick={() => setShowWebflowGuide(null)}>
                Got it, thanks!
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedTestResults && (
        <div className="modal-overlay" onClick={() => setSelectedTestResults(null)}>
          <div className="modal-content results-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>📊 Test Results: {selectedTestResults.testName}</h2>
              <button className="close-btn" onClick={() => setSelectedTestResults(null)}>×</button>
            </div>

            <div className="results-summary">
              <div className="summary-card">
                <div className="summary-label">Total Users</div>
                <div className="summary-value">{formatNumber(selectedTestResults.results.summary.total_users)}</div>
              </div>
              <div className="summary-card">
                <div className="summary-label">Total Conversions</div>
                <div className="summary-value">{formatNumber(selectedTestResults.results.summary.total_conversions)}</div>
              </div>
              <div className="summary-card">
                <div className="summary-label">Overall Conv. Rate</div>
                <div className="summary-value">{formatPercentage(selectedTestResults.results.summary.overall_conversion_rate)}</div>
              </div>
            </div>

            {selectedTestResults.results.variants.length === 0 ? (
              <div className="empty-state">
                <p>No data yet. Users need to be assigned to this test and complete conversion events.</p>
              </div>
            ) : (
              <>
                <div className="results-table">
                  <table>
                    <thead>
                      <tr>
                        <th>Variant</th>
                        <th>Users</th>
                        <th>Conversions</th>
                        <th>Conv. Rate</th>
                        <th>Difference</th>
                        <th>Significance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedTestResults.results.variants.map((variant) => {
                        const control = selectedTestResults.results.variants.find(v => v.variant_name === 'Control')
                        const difference = control && variant.variant_name !== 'Control'
                          ? variant.conversion_rate - control.conversion_rate
                          : null

                        // Find statistical analysis for this variant
                        const variantStats = selectedTestResults.statistical_analysis?.variant_analyses?.find(
                          v => v.variant_id === variant.variant_id
                        )

                        return (
                          <tr key={variant.variant_id}>
                            <td>
                              <strong>{variant.variant_name}</strong>
                              {variant.variant_name === 'Control' && <span className="badge-control">Control</span>}
                            </td>
                            <td>{formatNumber(variant.total_users)}</td>
                            <td>{formatNumber(variant.conversions)}</td>
                            <td><strong>{formatPercentage(variant.conversion_rate)}</strong></td>
                            <td>
                              {difference !== null && (
                                <span className={difference > 0 ? 'positive' : 'negative'}>
                                  {difference > 0 ? '+' : ''}{formatPercentage(difference)}
                                </span>
                              )}
                            </td>
                            <td>
                              {variantStats?.hypothesis_test && (
                                <span className={`significance-badge ${variantStats.hypothesis_test.isSignificant ? 'significant' : 'not-significant'}`}>
                                  {variantStats.hypothesis_test.isSignificant ? '✓ Significant' : '✗ Not Significant'}
                                </span>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Statistical Analysis Section */}
                {selectedTestResults.statistical_analysis && (
                  <div className="statistical-analysis-section">
                    <h3>Statistical Analysis</h3>

                    {/* Sample Size Progress */}
                    {selectedTestResults.statistical_analysis.sample_size_progress && (
                      <div className="analysis-card">
                        <h4>Sample Size Progress</h4>
                        <div className="progress-bar-container">
                          <div
                            className="progress-bar"
                            style={{
                              width: `${Math.min(100, selectedTestResults.statistical_analysis.sample_size_progress.percent_complete)}%`
                            }}
                          />
                        </div>
                        <p className="progress-text">
                          <strong>{formatNumber(selectedTestResults.statistical_analysis.sample_size_progress.current_per_variant)}</strong> of{' '}
                          <strong>{formatNumber(selectedTestResults.statistical_analysis.sample_size_progress.required_per_variant)}</strong> users per variant{' '}
                          ({selectedTestResults.statistical_analysis.sample_size_progress.percent_complete}% complete)
                        </p>
                        {!selectedTestResults.statistical_analysis.sample_size_progress.is_sufficient && (
                          <p className="warning-text">⚠️ Sample size not yet reached. Results may not be reliable.</p>
                        )}
                      </div>
                    )}

                    {/* Variant Analyses */}
                    {selectedTestResults.statistical_analysis.variant_analyses?.map((variantAnalysis) => (
                      <div key={variantAnalysis.variant_id} className="analysis-card variant-analysis">
                        <h4>{variantAnalysis.variant_name} vs Control</h4>

                        <div className="stats-grid">
                          {/* P-Value */}
                          <div className="stat-item">
                            <span className="stat-label">P-Value:</span>
                            <span className="stat-value">{variantAnalysis.hypothesis_test.pValue.toFixed(4)}</span>
                          </div>

                          {/* Confidence Interval */}
                          <div className="stat-item">
                            <span className="stat-label">95% CI:</span>
                            <span className="stat-value">
                              [{formatPercentage(variantAnalysis.hypothesis_test.ciLower)}, {formatPercentage(variantAnalysis.hypothesis_test.ciUpper)}]
                            </span>
                          </div>

                          {/* Relative Lift */}
                          <div className="stat-item">
                            <span className="stat-label">Relative Lift:</span>
                            <span className={`stat-value ${variantAnalysis.effect_size.relativeLift > 0 ? 'positive' : 'negative'}`}>
                              {variantAnalysis.effect_size.relativeLift !== null
                                ? `${(variantAnalysis.effect_size.relativeLift * 100).toFixed(1)}%`
                                : 'N/A'}
                            </span>
                          </div>

                          {/* Cohen's h */}
                          <div className="stat-item">
                            <span className="stat-label">Cohen's h:</span>
                            <span className="stat-value">{variantAnalysis.effect_size.cohensH.toFixed(3)}</span>
                          </div>
                        </div>

                        {/* Bonferroni Correction */}
                        {variantAnalysis.bonferroni_correction && (
                          <div className="bonferroni-info">
                            <small>
                              Bonferroni-adjusted p-value: <strong>{variantAnalysis.bonferroni_correction.adjustedPValue.toFixed(4)}</strong>{' '}
                              (α = {variantAnalysis.bonferroni_correction.adjustedAlpha.toFixed(4)})
                            </small>
                          </div>
                        )}

                        {/* Practical Significance Warning */}
                        {variantAnalysis.practical_significance.warning && (
                          <div className="practical-significance-warning">
                            <p>⚠️ {variantAnalysis.practical_significance.warning}</p>
                          </div>
                        )}
                      </div>
                    ))}

                    {/* Multiple Testing Note */}
                    {selectedTestResults.statistical_analysis.multiple_testing?.note && (
                      <div className="analysis-card multiple-testing-note">
                        <p><strong>Multiple Testing:</strong> {selectedTestResults.statistical_analysis.multiple_testing.note}</p>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            <div className="modal-footer">
              <small>Date range: {new Date(selectedTestResults.date_range.from).toLocaleDateString()} - {new Date(selectedTestResults.date_range.to).toLocaleDateString()}</small>
            </div>
          </div>
        </div>
      )}

      <footer>
        <p>Backend API: <a href="http://localhost:3000/health" target="_blank">http://localhost:3000</a></p>
      </footer>
    </div>
  )
}

export default App
