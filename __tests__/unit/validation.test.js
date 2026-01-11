/**
 * Tests for variant change validation utilities
 * Phase 1: Enhanced Variant Configuration UI
 */

import { describe, it, expect } from '@jest/globals';
import {
  validateColor,
  validateUrl,
  validateClassName,
  validateNonEmpty,
  getChangeTypeConfig,
  isValidChangeValue
} from '../../client/src/utils/validation.js';

describe('Color Validation', () => {
  it('should accept valid hex colors', () => {
    expect(validateColor('#000000')).toBe(true);
    expect(validateColor('#ffffff')).toBe(true);
    expect(validateColor('#00ff00')).toBe(true);
    expect(validateColor('#ABC123')).toBe(true);
  });

  it('should reject invalid hex colors', () => {
    expect(validateColor('#zzz')).toBe(false);
    expect(validateColor('red')).toBe(false);
    expect(validateColor('#00ff0')).toBe(false); // Only 5 chars
    expect(validateColor('#00ff000')).toBe(false); // 7 chars
    expect(validateColor('00ff00')).toBe(false); // Missing #
    expect(validateColor('')).toBe(false);
  });
});

describe('URL Validation', () => {
  it('should accept valid URLs with http or https', () => {
    expect(validateUrl('http://example.com')).toBe(true);
    expect(validateUrl('https://example.com')).toBe(true);
    expect(validateUrl('https://example.com/path')).toBe(true);
    expect(validateUrl('http://localhost:3000')).toBe(true);
    expect(validateUrl('https://sub.example.com/path?query=1')).toBe(true);
  });

  it('should reject invalid URLs', () => {
    expect(validateUrl('example.com')).toBe(false);
    expect(validateUrl('ftp://example.com')).toBe(false);
    expect(validateUrl('not a url')).toBe(false);
    expect(validateUrl('')).toBe(false);
    expect(validateUrl('javascript:alert(1)')).toBe(false);
  });
});

describe('CSS Class Name Validation', () => {
  it('should accept valid CSS class names', () => {
    expect(validateClassName('my-class')).toBe(true);
    expect(validateClassName('myClass')).toBe(true);
    expect(validateClassName('my_class')).toBe(true);
    expect(validateClassName('class123')).toBe(true);
    expect(validateClassName('my-class-name-123')).toBe(true);
  });

  it('should reject invalid CSS class names', () => {
    expect(validateClassName('123class')).toBe(false); // Can't start with number
    expect(validateClassName('my class')).toBe(false); // No spaces
    expect(validateClassName('my@class')).toBe(false); // No special chars except - and _
    expect(validateClassName('')).toBe(false); // Empty
  });
});

describe('Non-Empty Validation', () => {
  it('should accept non-empty strings', () => {
    expect(validateNonEmpty('text')).toBe(true);
    expect(validateNonEmpty('a')).toBe(true);
    expect(validateNonEmpty(' text ')).toBe(true);
  });

  it('should reject empty strings', () => {
    expect(validateNonEmpty('')).toBe(false);
    expect(validateNonEmpty('   ')).toBe(false); // Only whitespace
  });
});

describe('Change Type Configuration', () => {
  it('should return config for text change type', () => {
    const config = getChangeTypeConfig('text');
    expect(config).toBeDefined();
    expect(config.label).toBe('Text Content');
    expect(config.inputType).toBe('text');
    expect(config.needsSelector).toBe(true);
    expect(config.placeholder).toBeTruthy();
  });

  it('should return config for backgroundColor change type', () => {
    const config = getChangeTypeConfig('backgroundColor');
    expect(config).toBeDefined();
    expect(config.label).toBe('Background Color');
    expect(config.inputType).toBe('color');
    expect(config.needsSelector).toBe(true);
  });

  it('should return config for color change type', () => {
    const config = getChangeTypeConfig('color');
    expect(config).toBeDefined();
    expect(config.label).toBe('Text Color');
    expect(config.inputType).toBe('color');
    expect(config.needsSelector).toBe(true);
  });

  it('should return config for href change type', () => {
    const config = getChangeTypeConfig('href');
    expect(config).toBeDefined();
    expect(config.label).toBe('Link URL');
    expect(config.inputType).toBe('url');
    expect(config.needsSelector).toBe(true);
  });

  it('should return config for display change type', () => {
    const config = getChangeTypeConfig('display');
    expect(config).toBeDefined();
    expect(config.label).toBe('Show/Hide');
    expect(config.inputType).toBe('select');
    expect(config.needsSelector).toBe(true);
    expect(config.options).toEqual(['none', 'block', 'flex', 'inline', 'inline-block', 'grid']);
  });

  it('should return config for className change type', () => {
    const config = getChangeTypeConfig('className');
    expect(config).toBeDefined();
    expect(config.label).toBe('CSS Class');
    expect(config.inputType).toBe('text');
    expect(config.needsSelector).toBe(true);
  });

  it('should return config for pageRedirect change type', () => {
    const config = getChangeTypeConfig('pageRedirect');
    expect(config).toBeDefined();
    expect(config.label).toBe('Page Redirect');
    expect(config.inputType).toBe('url');
    expect(config.needsSelector).toBe(false);
    expect(config.note).toBeTruthy();
  });

  it('should return default config for unknown change type', () => {
    const config = getChangeTypeConfig('unknown');
    expect(config).toBeDefined();
    expect(config.inputType).toBe('text');
  });
});

describe('Integrated Validation by Change Type', () => {
  it('should validate backgroundColor values correctly', () => {
    expect(isValidChangeValue('backgroundColor', '#00ff00')).toBe(true);
    expect(isValidChangeValue('backgroundColor', 'red')).toBe(false);
  });

  it('should validate color values correctly', () => {
    expect(isValidChangeValue('color', '#ffffff')).toBe(true);
    expect(isValidChangeValue('color', 'blue')).toBe(false);
  });

  it('should validate href values correctly', () => {
    expect(isValidChangeValue('href', 'https://example.com')).toBe(true);
    expect(isValidChangeValue('href', 'example.com')).toBe(false);
  });

  it('should validate pageRedirect values correctly', () => {
    expect(isValidChangeValue('pageRedirect', 'https://example.com')).toBe(true);
    expect(isValidChangeValue('pageRedirect', 'example.com')).toBe(false);
  });

  it('should validate className values correctly', () => {
    expect(isValidChangeValue('className', 'my-class')).toBe(true);
    expect(isValidChangeValue('className', '123invalid')).toBe(false);
  });

  it('should validate text values correctly', () => {
    expect(isValidChangeValue('text', 'Some text')).toBe(true);
    expect(isValidChangeValue('text', '')).toBe(false);
  });

  it('should validate display values correctly', () => {
    expect(isValidChangeValue('display', 'block')).toBe(true);
    expect(isValidChangeValue('display', 'flex')).toBe(true);
    expect(isValidChangeValue('display', 'none')).toBe(true);
    expect(isValidChangeValue('display', 'invalid')).toBe(false);
    expect(isValidChangeValue('display', '')).toBe(false);
  });
});

describe('Validation Error Messages', () => {
  it('should return appropriate error message for invalid color', () => {
    const config = getChangeTypeConfig('backgroundColor');
    expect(config.errorMessage).toBe('Must be hex format: #RRGGBB');
  });

  it('should return appropriate error message for invalid URL', () => {
    const config = getChangeTypeConfig('href');
    expect(config.errorMessage).toBe('Must start with http:// or https://');
  });

  it('should return appropriate error message for invalid className', () => {
    const config = getChangeTypeConfig('className');
    expect(config.errorMessage).toBe('Must be valid CSS class (letters, numbers, hyphens, underscores)');
  });
});
