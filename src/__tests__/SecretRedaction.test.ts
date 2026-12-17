import Diagnostics from '../Diagnostics';
import ErrorBoundary from '../ErrorBoundary';
import OutputLogger from '../OutputLogger';
import StatsigFetcher from '../utils/StatsigFetcher';
import { redactText } from '../utils/redactSecrets';

describe('server key redaction', () => {
  const key = 'secret-a+b/!';
  const url = `https://example.test/v1/download_config_specs/${encodeURIComponent(key)}.json`;

  beforeEach(() => Diagnostics.initialize({ logger: {} as any }));
  afterEach(() => OutputLogger.resetLogger());

  it('redacts exact, encoded, repeated and unknown DCS keys', () => {
    const result = redactText(
      `${key} ${encodeURIComponent(key)} ${key} /download_config_specs/other.json`,
      key,
    );
    expect(result).not.toContain(key);
    expect(result).not.toContain(encodeURIComponent(key));
    expect(result).toContain('/download_config_specs/[REDACTED].json');
  });

  it.each([0, 12345])(
    'preserves the fallback request after a transport error at sinceTime %i',
    async (sinceTime) => {
      const warn = jest.fn();
      const fetch = jest
        .fn()
        .mockRejectedValueOnce(new Error(`timeout ${url} ${key}`))
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          headers: { get: () => null },
        });
      const fetcher = new StatsigFetcher(
        key,
        {
          networkOverrideFunc: fetch,
          fallbackToStatsigAPI: true,
          apiForDownloadConfigSpecs: 'https://custom.example/v1',
          logger: { warn },
        } as any,
        new ErrorBoundary(key, {}, 'session'),
        'session',
      );
      try {
        const response = await fetcher.downloadConfigSpecs(sinceTime);
        expect(response.status).toBe(200);
        expect(fetch).toHaveBeenCalledTimes(2);
        const suffix = sinceTime ? `?sinceTime=${sinceTime}` : '';
        const path = `/download_config_specs/${key}.json${suffix}`;
        expect(fetch.mock.calls[0][0]).toBe(`https://custom.example/v1${path}`);
        expect(fetch.mock.calls[1][0]).toContain(
          `api.statsigcdn.com/v1${path}`,
        );
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0][0]).toContain('timeout');
        expect(JSON.stringify(warn.mock.calls)).not.toContain(key);
        expect(JSON.stringify(warn.mock.calls)).not.toContain(
          encodeURIComponent(key),
        );
      } finally {
        fetcher.shutdown();
      }
    },
  );

  it('redacts fallback warnings while preserving the retry destinations', async () => {
    const warn = jest.fn();
    const fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        headers: { get: () => null },
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => null },
      });
    const boundary = new ErrorBoundary(key, {}, 'session');
    const fetcher = new StatsigFetcher(
      key,
      {
        networkOverrideFunc: fetch,
        fallbackToStatsigAPI: true,
        apiForDownloadConfigSpecs: 'https://custom.example/v1',
        logger: { warn },
      } as any,
      boundary,
      'session',
    );
    const response = await fetcher.downloadConfigSpecs(0);
    expect(response.status).toBe(200);
    expect(fetch.mock.calls[0][0]).toContain('custom.example');
    expect(fetch.mock.calls[1][0]).toContain('api.statsigcdn.com');
    expect(JSON.stringify(warn.mock.calls)).not.toContain(key);
    fetcher.shutdown();
  });
});
