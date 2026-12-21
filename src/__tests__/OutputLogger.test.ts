import { Response } from 'node-fetch';

import Statsig from '..';
import {
  StatsigInitializeFromNetworkError,
  StatsigInitializeIDListsError,
} from '../Errors';
import LogEvent from '../LogEvent';
import OutputLogger from '../OutputLogger';
import StatsigInstanceUtils from '../StatsigInstanceUtils';
import { LoggerInterface } from '../StatsigOptions';
import StatsigTestUtils from './StatsigTestUtils';

const logLevels = ['none', 'error'] as const;
describe('Output Logger Interface', () => {
  afterEach(() => StatsigInstanceUtils.setInstance(null));

  it('keeps unreadable adapter errors from breaking debug logging', () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    expect(OutputLogger.sanitizeError(proxy)).toBe('[REDACTED]');
  });

  const config = JSON.stringify({
    time: 12345,
    has_updates: true,
    feature_gates: [],
    dynamic_configs: [],
    layer_configs: [],
  });

  it.each(['await', 'lazy'] as const)(
    'continues initialization when an ID-list error has a non-string message (%s)',
    async (strategy) => {
      const error = jest.fn();
      const lists = new Response('{}');
      jest.spyOn(lists, 'json').mockRejectedValue({ message: 429 });
      try {
        const result = await Statsig.initialize('secret-id-lists', {
          logger: { warn: jest.fn(), error, logLevel: 'error' },
          initStrategyForIDLists: strategy,
          networkOverrideFunc: jest
            .fn()
            .mockResolvedValueOnce(new Response(config))
            .mockResolvedValueOnce(lists),
        });
        expect(result.success).toBe(true);
        // Lazy ID-list initialization runs in the next timer turn.
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(error).toHaveBeenCalledWith(expect.stringContaining('[REDACTED]'));
      } finally {
        await Statsig.shutdownAsync();
      }
    },
  );

  it('keeps polling when a custom Error formatter throws during debug logging', async () => {
    const key = 'secret-polling';
    const debug = jest.fn();
    const failure = new Error(`failed ${key}`);
    failure.toString = () => {
      throw new Error(`cannot format ${key}`);
    };
    const refresh = new Response('{}');
    jest.spyOn(refresh, 'text').mockRejectedValue(failure);
    try {
      await Statsig.initialize(key, {
        logger: { debug, warn: jest.fn(), error: jest.fn(), logLevel: 'debug' },
        initStrategyForIDLists: 'none',
        networkOverrideFunc: jest
          .fn()
          .mockResolvedValueOnce(new Response(config))
          .mockResolvedValueOnce(refresh),
      });
      const store = StatsigTestUtils.getEvaluator().store;
      await expect(store.syncConfigSpecs()).resolves.toBeUndefined();
      expect(debug).toHaveBeenCalledWith(expect.stringContaining('[REDACTED]'));
      expect(JSON.stringify(debug.mock.calls)).not.toContain(key);
    } finally {
      await Statsig.shutdownAsync();
    }
  });

  it('redacts proxy failures during initialization and the next config sync', async () => {
    const key = 'secret-test-proxy';
    const warn = jest.fn();
    const requests: string[] = [];
    const network = jest.fn().mockImplementation(async (url: string) => {
      if (!url.includes('/download_config_specs/')) return new Response('{}');
      requests.push(url);
      if (url.startsWith('https://proxy.example/')) {
        throw new Error(`timeout at ${url}`);
      }
      return new Response(
        JSON.stringify({
          time: 12345,
          has_updates: true,
          feature_gates: [],
          dynamic_configs: [],
          layer_configs: [],
        }),
      );
    });
    try {
      await Statsig.initialize(key, {
        logger: { warn, error: jest.fn(), logLevel: 'warn' },
        networkOverrideFunc: network,
        apiForDownloadConfigSpecs: 'https://proxy.example/v1',
        fallbackToStatsigAPI: true,
      });
      await StatsigTestUtils.getEvaluator().store.syncConfigSpecs();
      const path = `/v1/download_config_specs/${key}.json`;
      expect(requests).toEqual([
        `https://proxy.example${path}`,
        `https://api.statsigcdn.com${path}`,
        `https://proxy.example${path}?sinceTime=12345`,
        `https://api.statsigcdn.com${path}?sinceTime=12345`,
      ]);
      const warnings = warn.mock.calls.map(([message]) => String(message));
      expect(
        warnings.filter((message) => message.includes('timeout')),
      ).toHaveLength(2);
      expect(warnings.join(' ')).not.toContain(key);
    } finally {
      await Statsig.shutdownAsync();
    }
  });

  it.each(logLevels)(
    'verify calls to logger with log level %s',
    async (level) => {
      const warnings: unknown[] = [];
      const errors: unknown[] = [];
      const customLogger: LoggerInterface = {
        warn: (message?: any, ...optionalParams: any[]) => {
          warnings.push(message);
        },
        error: (message?: any, ...optionalParams: any[]) => {
          errors.push(message);
        },
        logLevel: level,
      };
      const secretKey = 'secret-key';
      await Statsig.initialize(secretKey, {
        logger: customLogger,
        networkOverrideFunc: jest
          .fn()
          .mockResolvedValue(new Response(null, { status: 401 })),
      });
      // @ts-ignore
      Statsig.logEvent({ userID: '123' }, null);
      expect(errors.length).toEqual(level === 'error' ? 3 : 0);
      if (level === 'error') {
        expect(errors).toContainEqual(
          'statsigSDK> EventName needs to be a string of non-zero length.',
        );
        expect(errors).toContainEqual(
          new StatsigInitializeFromNetworkError(
            new Error(
              `Request to https://api.statsigcdn.com/v1/download_config_specs/[REDACTED].json failed with status 401`,
            ),
          ).toString(),
        );
        expect(errors).toContainEqual(
          new StatsigInitializeIDListsError(
            new Error(
              'Request to https://statsigapi.net/v1/get_id_lists failed with status 401',
            ),
          ).toString(),
        );
      }
      // @ts-ignore
      let event = new LogEvent(null);
      expect(errors.length).toEqual(level === 'error' ? 4 : 0);
      await Statsig.shutdownAsync();
      // @ts-ignore
      event = new LogEvent(null);
      expect(errors.length).toEqual(level === 'error' ? 4 : 0);
    },
  );
});
