import { describe, expect, it } from 'vitest';
import { connectionHint } from '../../src/db/cli';

const wrapped = (message: string) => new Error('Failed query: select 1', { cause: new Error(message) });

describe('database command errors', () => {
  it('explains connection problems', () => {
    expect(connectionHint(wrapped('(ECIRCUITBREAKER) too many authentication failures, new connections are temporarily blocked'))).toMatch(/wait 2 minutes/);
    expect(connectionHint(wrapped('password authentication failed for user "x"'))).toMatch(/Wrong database password/);
    expect(connectionHint(new Error('getaddrinfo ENOTFOUND db'))).toMatch(/Could not reach/);
  });
  it('leaves other errors as they are', () => {
    expect(connectionHint(wrapped('relation "x" does not exist'))).toBeNull();
  });
});
