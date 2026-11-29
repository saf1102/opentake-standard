import assert from 'node:assert/strict';
import test from 'node:test';
import {
  defaultConnection,
  connectionReadyForFilm,
  connectionDefinition,
  type ConnectionView,
} from '../shared/agent-connections.ts';
import { filmAgentId, filmAgentArgs } from './general/agent-adapter.ts';

test('Windows Claude 可选出片，未启用或未接通时拦住', () => {
  const desc = Object.getOwnPropertyDescriptor(process, 'platform')!;
  try {
    Object.defineProperty(process, 'platform', { value: 'win32' });
    const view = {
      ...defaultConnection('claude'),
      ...connectionDefinition('claude'),
      enabled: true,
      connected: true,
      heavySupported: false,
      cliInstalled: true,
      filmUnavailableReason: '通用出片受限',
    } as ConnectionView;

    assert.ok(!connectionReadyForFilm(view));
    const ready={ ...view, heavySupported: true, filmUnavailableReason: undefined };
    assert.ok(connectionReadyForFilm(ready));
    assert.ok(!connectionReadyForFilm({ ...ready, enabled: false }));
    assert.equal(filmAgentId({ agent: 'claude' }), 'claude');
    const args = filmAgentArgs(
      { agent: 'claude', model: 'default', effort: 'medium', executable: 'fixture' },
      { model: 'default', effort: 'medium', work: 'fixture', lastMessage: 'fixture', network: false },
    );
    assert.ok(args.includes('--safe-mode'));
  } finally {
    Object.defineProperty(process, 'platform', desc);
  }
});
