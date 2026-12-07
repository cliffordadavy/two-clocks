import { describe, expect, it } from 'vitest';
import pkgText from '../package.json?raw';
import changelog from '../CHANGELOG.md?raw';
import readme from '../README.md?raw';
import guide from '../docs/guide.md?raw';
import { VERSION } from '../src/version';

describe('version', () => {
  it('matches package.json and has a changelog entry', () => {
    expect(VERSION).toBe(JSON.parse(pkgText).version);
    expect(changelog).toContain(`## ${VERSION} `);
  });

  it('shows the same version in the README and the guide', () => {
    expect(readme).toContain(`Version ${VERSION} ·`);
    expect(guide).toContain(`Version ${VERSION} ·`);
  });
});
