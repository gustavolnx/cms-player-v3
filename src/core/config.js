/**
 * Configuration Manager - Gerenciamento de configurações
 * Utiliza electron-store para persistência segura
 */

const Store = require('electron-store');
const path = require('path');
const { app } = require('electron');

class ConfigManager {
  constructor() {
    this.store = null;
    this.isInitialized = false;
    this.defaultConfig = this.getDefaultConfig();
    
    // Cache de configurações para performance
    this.cache = new Map();
    this.cacheTimeout = 5 * 60 * 1000; // 5 minutos
  }

  /**
   * Obter instância singleton
   */
  static getInstance() {
    if (!ConfigManager.instance) {
      ConfigManager.instance = new ConfigManager();
    }
    return ConfigManager.instance;
  }

  /**
   * Inicializar configuração
   */
  async initialize() {
    try {
      if (this.isInitialized) {
        return;
      }

      // Configurar store
      this.store = new Store({
        name: 'cms-player-v3-config',
        cwd: app.getPath('userData'),
        fileExtension: 'json',
        clearInvalidConfig: true,
        schema: this.getConfigSchema(),
        defaults: this.defaultConfig,
        // Versão da configuração atual
        projectVersion: '3.0.0'
      });

      // Validar configuração existente
      this.validateConfig();

      // Limpar cache
      this.cache.clear();

      this.isInitialized = true;
      console.log('✅ ConfigManager inicializado');

    } catch (error) {
      console.error('❌ Erro ao inicializar ConfigManager:', error);
      throw error;
    }
  }

  /**
   * Obter configuração padrão
   */
  getDefaultConfig() {
    return {
      // Configurações do aplicativo
      app: {
        version: '3.0.0',
        firstRun: true,
        autoStart: true,
        autoUpdate: true,
        language: 'pt-BR'
      },

      // Configurações de conexão
      connection: {
        cmsUrl: 'https://cms.combosmart.com',
        timeout: 30000,
        retryAttempts: 3,
        retryDelay: 5000
      },

      // Configurações do player
      player: {
        id: null,
        name: null,
        hardwareId: null,
        authToken: null,
        autoPlay: true,
        loop: true
      },

      // Configurações da janela
      window: {
        width: 1920,
        height: 1080,
        fullscreen: true,
        kiosk: false,
        alwaysOnTop: true,
        hideCursor: true,
        disableSelection: true
      },

      // Configurações de interface
      ui: {
        showInfoBar: true,
        showSystemStatus: true,
        infoBarPosition: 'bottom',
        fadeTransitions: true,
        transitionDuration: 500
      },

      // Configurações de cache
      cache: {
        enabled: true,
        maxSize: 1024, // MB
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 dias
        preloadEnabled: true,
        cleanupInterval: 60 * 60 * 1000 // 1 hora
      },

      // Configurações de memória
      memory: {
        maxUsage: 512, // MB
        gcInterval: 5 * 60 * 1000, // 5 minutos
        monitorInterval: 30 * 1000, // 30 segundos
        warningThreshold: 0.8 // 80%
      },

      // Configurações de agendamento
      scheduler: {
        enabled: true,
        checkInterval: 60 * 1000, // 1 minuto
        timezone: 'America/Sao_Paulo',
        preloadMinutes: 5
      },

      // Configurações de logs
      logging: {
        level: 'info',
        maxFiles: 10,
        maxSize: 10 * 1024 * 1024, // 10MB
        rotateDaily: true
      },

      // Configurações de rede
      network: {
        heartbeatInterval: 30 * 1000, // 30 segundos
        healthCheckInterval: 60 * 1000, // 1 minuto
        offline: {
          enabled: true,
          cacheDuration: 24 * 60 * 60 * 1000 // 24 horas
        }
      },

      // Configurações de debug
      debug: {
        enabled: false,
        showFps: false,
        showMemory: false,
        logLevel: 'debug'
      }
    };
  }

  /**
   * Schema de validação
   */
  getConfigSchema() {
    return {
      app: {
        type: 'object',
        properties: {
          version: { type: 'string' },
          firstRun: { type: 'boolean' },
          autoStart: { type: 'boolean' },
          autoUpdate: { type: 'boolean' },
          language: { type: 'string' }
        }
      },
      connection: {
        type: 'object',
        properties: {
          cmsUrl: { type: 'string' },
          timeout: { type: 'number', minimum: 1000 },
          retryAttempts: { type: 'number', minimum: 0 },
          retryDelay: { type: 'number', minimum: 1000 }
        }
      },
      window: {
        type: 'object',
        properties: {
          width: { type: 'number', minimum: 800 },
          height: { type: 'number', minimum: 600 },
          fullscreen: { type: 'boolean' },
          kiosk: { type: 'boolean' }
        }
      },
      cache: {
        type: 'object',
        properties: {
          maxSize: { type: 'number', minimum: 100 },
          maxAge: { type: 'number', minimum: 60000 }
        }
      }
    };
  }

  /**
   * Obter configuração
   */
  get(keyPath, defaultValue) {
    if (!this.isInitialized) {
      throw new Error('ConfigManager não foi inicializado');
    }

    // Verificar cache primeiro
    const cacheKey = `get:${keyPath}`;
    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < this.cacheTimeout) {
      return cached.value;
    }

    try {
      let value;
      
      if (keyPath) {
        value = this.store.get(keyPath, defaultValue);
      } else {
        value = this.store.store;
      }

      // Armazenar no cache
      this.cache.set(cacheKey, {
        value,
        timestamp: Date.now()
      });

      return value;
    } catch (error) {
      console.error('Erro ao obter configuração:', error);
      return defaultValue;
    }
  }

  /**
   * Definir configuração
   */
  set(keyPath, value) {
    if (!this.isInitialized) {
      throw new Error('ConfigManager não foi inicializado');
    }

    try {
      // Validar valor se possível
      this.validateValue(keyPath, value);

      // Definir no store
      this.store.set(keyPath, value);

      // Limpar cache relacionado
      this.clearCacheForKey(keyPath);

      console.log(`Configuração definida: ${keyPath} =`, value);
      return true;
    } catch (error) {
      console.error('Erro ao definir configuração:', error);
      throw error;
    }
  }

  /**
   * Verificar se chave existe
   */
  has(keyPath) {
    if (!this.isInitialized) {
      return false;
    }

    return this.store.has(keyPath);
  }

  /**
   * Deletar configuração
   */
  delete(keyPath) {
    if (!this.isInitialized) {
      throw new Error('ConfigManager não foi inicializado');
    }

    try {
      this.store.delete(keyPath);
      this.clearCacheForKey(keyPath);
      console.log(`Configuração removida: ${keyPath}`);
      return true;
    } catch (error) {
      console.error('Erro ao remover configuração:', error);
      return false;
    }
  }

  /**
   * Obter todas as configurações
   */
  getAll() {
    return this.get();
  }

  /**
   * Resetar para padrões
   */
  reset() {
    if (!this.isInitialized) {
      throw new Error('ConfigManager não foi inicializado');
    }

    try {
      this.store.clear();
      this.cache.clear();
      
      // Recriar com valores padrão
      Object.entries(this.defaultConfig).forEach(([key, value]) => {
        this.store.set(key, value);
      });

      console.log('✅ Configuração resetada para valores padrão');
      console.log(`🌐 Nova URL do CMS: ${this.defaultConfig.connection.cmsUrl}`);
      return true;
    } catch (error) {
      console.error('Erro ao resetar configuração:', error);
      return false;
    }
  }

  /**
   * Obter caminho do arquivo de configuração
   */
  getConfigPath() {
    return this.store ? this.store.path : null;
  }

  /**
   * Validar configuração atual
   */
  validateConfig() {
    try {
      const config = this.store.store;
      
      // Validações básicas
      if (!config.app || !config.app.version) {
        this.store.set('app.version', this.defaultConfig.app.version);
      }

      // Migrar configurações obsoletas se necessário
      this.migrateObsoleteSettings(config);

    } catch (error) {
      console.warn('Erro na validação de configuração:', error);
    }
  }

  /**
   * Validar valor específico
   */
  validateValue(keyPath, value) {
    // Validações específicas por tipo de configuração
    const validators = {
      'connection.cmsUrl': (val) => {
        if (typeof val !== 'string' || !val.match(/^https?:\/\//)) {
          throw new Error('URL do CMS deve ser uma URL válida');
        }
      },
      'connection.timeout': (val) => {
        if (typeof val !== 'number' || val < 1000) {
          throw new Error('Timeout deve ser um número >= 1000');
        }
      },
      'cache.maxSize': (val) => {
        if (typeof val !== 'number' || val < 100) {
          throw new Error('Tamanho máximo do cache deve ser >= 100MB');
        }
      },
      'window.width': (val) => {
        if (typeof val !== 'number' || val < 800) {
          throw new Error('Largura da janela deve ser >= 800');
        }
      },
      'window.height': (val) => {
        if (typeof val !== 'number' || val < 600) {
          throw new Error('Altura da janela deve ser >= 600');
        }
      }
    };

    const validator = validators[keyPath];
    if (validator) {
      validator(value);
    }
  }

  /**
   * Migrar de versão v2
   */
  migrateFromV2(store) {
    // Implementar migração se houver dados do v2
    console.log('Verificando migração do Player V2...');
  }

  /**
   * Migrar configurações obsoletas
   */
  migrateObsoleteSettings(config) {
    const migrations = [
      // Exemplo de migração
      {
        from: 'oldSettingName',
        to: 'newSettingName',
        transform: (value) => value
      }
    ];

    migrations.forEach(({ from, to, transform }) => {
      if (this.store.has(from)) {
        const oldValue = this.store.get(from);
        const newValue = transform ? transform(oldValue) : oldValue;
        this.store.set(to, newValue);
        this.store.delete(from);
        console.log(`Migrado: ${from} -> ${to}`);
      }
    });
  }

  /**
   * Limpar cache para chave específica
   */
  clearCacheForKey(keyPath) {
    const keysToDelete = [];
    
    for (const [cacheKey] of this.cache) {
      if (cacheKey.includes(keyPath)) {
        keysToDelete.push(cacheKey);
      }
    }
    
    keysToDelete.forEach(key => this.cache.delete(key));
  }

  /**
   * Limpar todo o cache
   */
  clearCache() {
    this.cache.clear();
  }

  /**
   * Observar mudanças em configuração
   */
  onDidChange(keyPath, callback) {
    if (!this.isInitialized) {
      throw new Error('ConfigManager não foi inicializado');
    }

    return this.store.onDidChange(keyPath, callback);
  }

  /**
   * Observar qualquer mudança
   */
  onDidAnyChange(callback) {
    if (!this.isInitialized) {
      throw new Error('ConfigManager não foi inicializado');
    }

    return this.store.onDidAnyChange(callback);
  }

  /**
   * Limpeza de recursos
   */
  cleanup() {
    try {
      this.clearCache();
      this.isInitialized = false;
      console.log('ConfigManager limpo');
    } catch (error) {
      console.error('Erro ao limpar ConfigManager:', error);
    }
  }
}

module.exports = ConfigManager;