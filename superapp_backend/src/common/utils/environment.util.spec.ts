import {
  isLocalDevelopmentRuntime,
  isProductionRuntime,
} from './environment.util';

describe('environment.util', () => {
  it('treats production by NODE_ENV or ENVIRONMENT as production', () => {
    expect(isProductionRuntime({ NODE_ENV: 'production' }, 'DEV')).toBe(true);
    expect(isProductionRuntime({ NODE_ENV: 'development' }, 'PROD')).toBe(true);
    expect(isProductionRuntime({}, 'production')).toBe(true);
  });

  it('recognises local/development runtimes', () => {
    expect(isLocalDevelopmentRuntime({ NODE_ENV: 'development' }, 'DEV')).toBe(true);
    expect(isLocalDevelopmentRuntime({ NODE_ENV: 'local' })).toBe(true);
    expect(isLocalDevelopmentRuntime({ NODE_ENV: 'test' }, 'DEV')).toBe(true);
  });

  it('never treats production as local/development', () => {
    expect(isLocalDevelopmentRuntime({ NODE_ENV: 'production' }, 'DEV')).toBe(false);
    expect(isLocalDevelopmentRuntime({ NODE_ENV: 'development' }, 'PROD')).toBe(false);
  });
});
