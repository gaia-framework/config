import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fixture } from '../support/fixtures.js';

const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const commit = '1'.repeat(40);

function run(script: string, args: string[], directory: string) {
  return spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      GITHUB_ACTIONS: 'true',
      GITHUB_REPOSITORY: 'gaia-framework/config',
      GITHUB_EVENT_NAME: 'workflow_dispatch',
      GITHUB_REF: 'refs/heads/main',
      GITHUB_SHA: commit,
      GITHUB_WORKFLOW_REF: 'gaia-framework/config/.github/workflows/publish.yml@refs/heads/main',
      RELEASE_COMMIT: commit,
      RELEASE_VERSION: version,
      RELEASE_DRY_RUN: script === 'scripts/github-release.ts' ? 'false' : 'true',
      NPM_TRUSTED_PUBLISHING_ENABLED: 'true',
      RUNNER_TEMP: directory
    },
    timeout: 10000
  });
}

describe('Release workflow input boundaries', () => {
  it('checks only the two protection responses produced by the workflow', () => {
    const files = fixture();
    try {
      const environment = files.write(
        'npm-environment.json',
        JSON.stringify({
          name: 'npm',
          can_admins_bypass: false,
          protection_rules: [{ type: 'required_reviewers', reviewers: [{ id: 1 }] }],
          deployment_branch_policy: { protected_branches: false, custom_branch_policies: true }
        })
      );
      const policies = files.write(
        'npm-branches.json',
        JSON.stringify({
          branch_policies: [{ name: 'main', type: 'branch' }]
        })
      );
      const check = (first: string, second: string) =>
        run('scripts/release.ts', ['protection', first, second], files.directory);
      const result = check(environment, policies);
      assert.equal(result.status, 0, result.stderr);
      assert.match(
        check('../npm-environment.json', policies).stderr,
        /Unexpected environment file/
      );
      assert.match(
        check(environment, '../npm-branches.json').stderr,
        /Unexpected branch-policy file/
      );
    } finally {
      files.dispose();
    }
  });

  it('rejects alternate archives before registry or GitHub access', () => {
    for (const [script, ...args] of [
      ['scripts/release.ts', 'publish', '--help'],
      ['scripts/release.ts', 'registry', '../package.tgz'],
      ['scripts/github-release.ts', '--repo=another/project']
    ] as const) {
      const result = run(script, args, process.cwd());
      assert.equal(result.status, 1);
      assert.match(result.stderr, /Expected the workflow release archive/);
    }
  });
});
