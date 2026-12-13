import { describe, expect, it } from 'vitest';
import { readContent } from './helpers.js';

const schema = JSON.parse(readContent('schemas/verdict.json'));

const approach = () => {
  const node = schema.properties.approach;
  return node?.$ref
    ? node.$ref
        .split('/')
        .slice(1)
        .reduce((n: any, k: string) => n[k], schema)
    : node;
};

describe('verdict schema approach', () => {
  it('requires a top-level approach', () => {
    expect(schema.required).toContain('approach');
  });

  it('is an object with no other properties', () => {
    expect(approach()).toBeDefined();
    expect(approach().type).toBe('object');
    expect(approach().additionalProperties).toBe(false);
  });

  it('requires an advice of patch, replan or none and a why string', () => {
    expect(approach()).toBeDefined();
    expect([...approach().required].sort()).toEqual(['advice', 'why']);
    expect(approach().properties.advice.enum.slice().sort()).toEqual(['none', 'patch', 'replan']);
    expect(approach().properties.why.type).toBe('string');
  });
});
