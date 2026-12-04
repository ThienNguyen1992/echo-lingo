import type { ComponentHealth } from '@echo-lingo/contracts';

import { computeOverallStatus } from './aggregated-health.service';

const gateway: ComponentHealth = { service: 'api-gateway', status: 'up' };
const backend = (statuses: ComponentHealth['status'][]): ComponentHealth[] => {
  const names = ['user-svc', 'conversation-svc', 'media-svc', 'speech-svc', 'pronunciation-svc'];
  return statuses.map((status, i) => ({ service: names[i], status }) as ComponentHealth);
};

// data-model.md AggregatedHealth.status transitions
describe('computeOverallStatus', () => {
  it('is healthy when every component is up', () => {
    expect(computeOverallStatus([gateway, ...backend(['up', 'up', 'up', 'up', 'up'])])).toBe(
      'healthy',
    );
  });

  it('is degraded when one component is down', () => {
    expect(computeOverallStatus([gateway, ...backend(['up', 'up', 'down', 'up', 'up'])])).toBe(
      'degraded',
    );
  });

  it('is degraded when one component is still starting', () => {
    expect(computeOverallStatus([gateway, ...backend(['up', 'up', 'up', 'starting', 'up'])])).toBe(
      'degraded',
    );
  });

  it('is degraded when several but not all backend services are down', () => {
    expect(
      computeOverallStatus([gateway, ...backend(['down', 'down', 'down', 'down', 'up'])]),
    ).toBe('degraded');
  });

  it('is down when every backend service is down (the gateway itself still answers)', () => {
    expect(
      computeOverallStatus([gateway, ...backend(['down', 'down', 'down', 'down', 'down'])]),
    ).toBe('down');
  });
});
