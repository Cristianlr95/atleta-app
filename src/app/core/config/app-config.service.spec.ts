import { AppConfigService } from './app-config.service';

describe('AppConfigService', () => {
  let service: AppConfigService;
  let fetchSpy: jasmine.Spy<typeof fetch>;

  beforeEach(() => {
    service = new AppConfigService();
    fetchSpy = spyOn(window, 'fetch');
  });

  const betaConfig = {
    environmentName: 'beta', apiBaseUrl: 'https://beta.example.test/api/v1/',
    storagePrefix: 'atleta.beta', uploadsEnabled: false,
  };

  it('loads the complete runtime config without changing its provider reference', async () => {
    const reference = service.getConfig();
    fetchSpy.and.resolveTo(new Response(JSON.stringify(betaConfig)));
    await service.load();
    expect(service.getConfig()).toBe(reference);
    expect(reference.apiBaseUrl).toBe('https://beta.example.test/api/v1');
    expect(reference.storagePrefix).toBe('atleta.beta');
    expect(reference.uploadsEnabled).toBeFalse();
  });

  it('rejects unavailable config instead of silently using a different backend', async () => {
    fetchSpy.and.resolveTo(new Response('', { status: 503 }));
    await expectAsync(service.load()).toBeRejected();
  });

  it('rejects a malformed JSON body', async () => {
    fetchSpy.and.resolveTo(new Response('<html>error</html>'));
    await expectAsync(service.load()).toBeRejected();
  });

  it('rejects a missing backend URL or storage namespace instead of using bundled defaults', async () => {
    for (const config of [
      { environmentName: 'beta', storagePrefix: 'atleta.beta' },
      { environmentName: 'beta', apiBaseUrl: betaConfig.apiBaseUrl },
      { ...betaConfig, environmentName: '' },
      { ...betaConfig, uploadsEnabled: 'false' },
    ]) {
      fetchSpy.and.resolveTo(new Response(JSON.stringify(config)));
      await expectAsync(service.load()).toBeRejected();
    }
  });

  it('rejects credentials, invalid URL or an insecure hosted beta API', async () => {
    for (const apiBaseUrl of [
      'https://name:secret@beta.example.test/api/v1', 'https://', 'https://beta.example.test/?query=unexpected',
      'http://beta.example.test/api/v1',
    ]) {
      fetchSpy.and.resolveTo(new Response(JSON.stringify({ ...betaConfig, apiBaseUrl })));
      await expectAsync(service.load()).toBeRejected();
    }
  });

  it('defaults beta uploads to disabled when the flag is absent', async () => {
    fetchSpy.and.resolveTo(new Response(JSON.stringify({
      environmentName: 'beta', apiBaseUrl: betaConfig.apiBaseUrl, storagePrefix: betaConfig.storagePrefix,
    })));
    await service.load();
    expect(service.getConfig().uploadsEnabled).toBeFalse();
  });

  it('retains explicit HTTP development support', async () => {
    fetchSpy.and.resolveTo(new Response(JSON.stringify({
      environmentName: 'development', apiBaseUrl: 'http://localhost:8080/api/v1', storagePrefix: 'atleta.dev',
    })));
    await service.load();
    expect(service.getConfig().apiBaseUrl).toBe('http://localhost:8080/api/v1');
  });
});
