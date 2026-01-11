/**
 * Validation utilities for A/B test variant changes
 * Phase 1: Enhanced Variant Configuration UI
 */

/**
 * Validates hex color format (#RRGGBB)
 * @param {string} value - The color value to validate
 * @returns {boolean} True if valid hex color
 */
export function validateColor(value) {
  if (!value || typeof value !== 'string') return false;
  const hexColorRegex = /^#[0-9A-F]{6}$/i;
  return hexColorRegex.test(value);
}

/**
 * Validates URL format (must start with http:// or https://)
 * @param {string} value - The URL to validate
 * @returns {boolean} True if valid URL
 */
export function validateUrl(value) {
  if (!value || typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Validates CSS class name format
 * Must start with letter or underscore, can contain letters, numbers, hyphens, underscores
 * @param {string} value - The class name to validate
 * @returns {boolean} True if valid CSS class name
 */
export function validateClassName(value) {
  if (!value || typeof value !== 'string') return false;
  const classNameRegex = /^[a-zA-Z_][a-zA-Z0-9_-]*$/;
  return classNameRegex.test(value);
}

/**
 * Validates non-empty string (excluding whitespace-only strings)
 * @param {string} value - The value to validate
 * @returns {boolean} True if non-empty
 */
export function validateNonEmpty(value) {
  if (typeof value !== 'string') return false;
  return value.trim().length > 0;
}

/**
 * Configuration for each change type including validation, input type, and metadata
 */
const CHANGE_TYPE_CONFIG = {
  text: {
    label: 'Text Content',
    inputType: 'text',
    placeholder: 'Enter new text content',
    needsSelector: true,
    validate: validateNonEmpty,
    errorMessage: 'Text content cannot be empty'
  },
  backgroundColor: {
    label: 'Background Color',
    inputType: 'color',
    placeholder: '#00ff00',
    needsSelector: true,
    validate: validateColor,
    errorMessage: 'Must be hex format: #RRGGBB'
  },
  color: {
    label: 'Text Color',
    inputType: 'color',
    placeholder: '#ffffff',
    needsSelector: true,
    validate: validateColor,
    errorMessage: 'Must be hex format: #RRGGBB'
  },
  href: {
    label: 'Link URL',
    inputType: 'url',
    placeholder: 'https://example.com/new-page',
    needsSelector: true,
    validate: validateUrl,
    errorMessage: 'Must start with http:// or https://'
  },
  display: {
    label: 'Show/Hide',
    inputType: 'select',
    placeholder: '',
    needsSelector: true,
    options: ['none', 'block', 'flex', 'inline', 'inline-block', 'grid'],
    validate: (value) => {
      return ['none', 'block', 'flex', 'inline', 'inline-block', 'grid'].includes(value);
    },
    errorMessage: 'Must select a valid display value'
  },
  className: {
    label: 'CSS Class',
    inputType: 'text',
    placeholder: 'my-custom-class',
    needsSelector: true,
    validate: validateClassName,
    errorMessage: 'Must be valid CSS class (letters, numbers, hyphens, underscores)'
  },
  pageRedirect: {
    label: 'Page Redirect',
    inputType: 'url',
    placeholder: 'https://example.com/variant-page',
    needsSelector: false,
    note: 'This change applies to the entire page',
    validate: validateUrl,
    errorMessage: 'Must start with http:// or https://'
  }
};

/**
 * Gets configuration object for a given change type
 * @param {string} changeType - The type of change
 * @returns {object} Configuration object with validation, input type, etc.
 */
export function getChangeTypeConfig(changeType) {
  return CHANGE_TYPE_CONFIG[changeType] || {
    label: 'Custom',
    inputType: 'text',
    placeholder: 'Enter value',
    needsSelector: true,
    validate: validateNonEmpty,
    errorMessage: 'Value cannot be empty'
  };
}

/**
 * Validates a value based on its change type
 * @param {string} changeType - The type of change
 * @param {string} value - The value to validate
 * @returns {boolean} True if valid for the given change type
 */
export function isValidChangeValue(changeType, value) {
  const config = getChangeTypeConfig(changeType);
  return config.validate(value);
}

/**
 * Gets validation error message for a change type
 * @param {string} changeType - The type of change
 * @returns {string} Error message
 */
export function getValidationErrorMessage(changeType) {
  const config = getChangeTypeConfig(changeType);
  return config.errorMessage || 'Invalid value';
}
