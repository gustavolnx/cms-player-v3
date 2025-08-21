/**
 * Authentication Manager - Gerenciamento de autenticação JWT
 * Sistema seguro de autenticação com o CMS
 */

const axios = require('axios');
const crypto = require('crypto');
const os = require('os');
const Logger = require('../utils/logger');
const Config = require('./config');
const EventManager = require('./events');

const log = Logger.create('auth');

class AuthManager {
  constructor() {
    this.isInitialized = false;
    this.httpClient = null;
    this.config = null;
    this.authToken = null;
    this.tokenExpiresAt = null;
    this.refreshTimer = null;
    this.playerId = null;
    this.playerName = null;
    this.hardwareId = null;
    this.isAuthenticated = false;
    this.events = new EventManager();
    
    // Configurações de retry
    this.retryAttempts = 0;
    this.maxRetryAttempts = 5;
    this.baseRetryDelay = 1000;
  }

  /**
   * Inicializar sistema de autenticação
   */
  async initialize() {
    try {
      if (this.isInitialized) {
        return;
      }

      log.info('🔐 Inicializando sistema de autenticação...');

      // Obter configurações
      this.config = Config.getInstance();
      
      // Gerar/obter hardware ID único
      await this.initializeHardwareId();

      // Configurar cliente HTTP
      this.setupHttpClient();

      // Tentar restaurar autenticação salva
      await this.restoreStoredAuth();

      this.isInitialized = true;
      log.info('✅ Sistema de autenticação inicializado');

    } catch (error) {
      log.error('❌ Erro ao inicializar autenticação:', error);
      throw error;
    }
  }

  /**
   * Inicializar Hardware ID único
   */
  async initializeHardwareId() {
    try {
      // Verificar se já temos um hardware ID salvo
      let hardwareId = this.config.get('player.hardwareId');
      
      if (!hardwareId) {
        // Gerar novo hardware ID baseado em características únicas da máquina
        const networkInterfaces = os.networkInterfaces();
        const hostname = os.hostname();
        const arch = os.arch();
        const platform = os.platform();
        
        // Extrair MACs das interfaces de rede
        const macs = [];
        Object.values(networkInterfaces).forEach(interfaces => {
          interfaces.forEach(iface => {
            if (!iface.internal && iface.mac !== '00:00:00:00:00:00') {
              macs.push(iface.mac);
            }
          });
        });
        
        // Criar string única
        const uniqueString = JSON.stringify({
          hostname,
          arch,
          platform,
          macs: macs.sort(),
          // Adicionar timestamp para garantir unicidade
          created: Date.now()
        });
        
        // Gerar hash SHA-256
        hardwareId = crypto
          .createHash('sha256')
          .update(uniqueString)
          .digest('hex')
          .substring(0, 32);
        
        // Salvar hardware ID
        this.config.set('player.hardwareId', hardwareId);
        log.info(`💻 Novo Hardware ID gerado: ${hardwareId}`);
      }
      
      this.hardwareId = hardwareId;
      log.debug(`Hardware ID: ${this.hardwareId}`);

    } catch (error) {
      log.error('Erro ao inicializar Hardware ID:', error);
      // Fallback para UUID simples
      this.hardwareId = crypto.randomUUID().replace(/-/g, '');
      this.config.set('player.hardwareId', this.hardwareId);
    }
  }

  /**
   * Configurar cliente HTTP
   */
  setupHttpClient() {
    const connectionConfig = this.config.get('connection');
    
    // Log da URL sendo usada para debug
    log.info(`🌐 Configurando cliente HTTP para: ${connectionConfig.cmsUrl}`);
    
    this.httpClient = axios.create({
      baseURL: connectionConfig.cmsUrl,
      timeout: connectionConfig.timeout,
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'CMS-Player-V3/3.0.0'
      },
      // Configurações de retry automático
      retries: connectionConfig.retryAttempts,
      retryDelay: connectionConfig.retryDelay
    });

    // Interceptor para adicionar token automaticamente
    this.httpClient.interceptors.request.use((config) => {
      if (this.authToken) {
        config.headers.Authorization = `Bearer ${this.authToken}`;
      }
      return config;
    });

    // Interceptor para tratar respostas de autenticação
    this.httpClient.interceptors.response.use(
      (response) => response,
      async (error) => {
        // Se token expirou, apenas limpar e seguir em frente
        if (error.response?.status === 401 && this.authToken) {
          log.warn('Token inválido, limpando autenticação...');
          this.clearAuth();
        }
        
        return Promise.reject(error);
      }
    );
  }

  /**
   * Restaurar autenticação salva
   */
  async restoreStoredAuth() {
    try {
      const storedToken = this.config.get('player.authToken');
      const storedPlayerId = this.config.get('player.id');
      const storedPlayerName = this.config.get('player.name');
      
      if (storedToken && storedPlayerId) {
        this.authToken = storedToken;
        this.playerId = storedPlayerId;
        this.playerName = storedPlayerName;
        
        // Verificar se token ainda é válido
        const isValid = await this.verifyToken();
        
        if (isValid) {
          this.isAuthenticated = true;
          this.startTokenRefresh();
          log.info(`🔑 Autenticação restaurada para player: ${this.playerName} (${this.playerId})`);
        } else {
          log.warn('Token salvo é inválido, limpando...');
          this.clearAuth();
        }
      }
    } catch (error) {
      log.warn('Não foi possível restaurar autenticação:', error.message);
      this.clearAuth();
    }
  }

  /**
   * Registrar novo player
   */
  async registerPlayer(playerName) {
    try {
      log.info(`📝 Registrando novo player: ${playerName}`);
      
      const registrationData = {
        name: playerName,
        hardware_id: this.hardwareId,
        platform: os.platform(),
        arch: os.arch(),
        version: '3.0.0'
      };

      const response = await this.httpClient.post('/api/players/register', registrationData);
      
      if (response.data && response.data.success) {
        const playerData = response.data.player;
        
        this.playerId = playerData.player_id || playerData._id;
        this.playerName = playerData.name;
        this.authToken = playerData.token || response.data.token;
        
        // Salvar dados do player
        this.config.set('player.id', this.playerId);
        this.config.set('player.name', this.playerName);
        this.config.set('player.authToken', this.authToken);
        
        this.isAuthenticated = true;
        this.startTokenRefresh();
        
        log.info(`✅ Player registrado com sucesso: ${this.playerName} (${this.playerId})`);
        return { success: true, player: playerData };
        
      } else {
        throw new Error(response.data?.message || 'Resposta inválida do servidor');
      }
      
    } catch (error) {
      log.error('❌ Erro ao registrar player:', error);
      
      if (error.response?.status === 409) {
        // Player já existe, tentar autenticar
        log.info('Player já registrado, tentando autenticar...');
        return await this.authenticatePlayer();
      }
      
      throw error;
    }
  }

  /**
   * Autenticar player existente
   */
  async authenticatePlayer() {
    try {
      log.info('🔐 Autenticando player...');
      
      const authData = {
        hardware_id: this.hardwareId,
        player_id: this.playerId,
        version: '3.0.0'
      };

      const response = await this.httpClient.post('/api/players/auth', authData);
      
      if (response.data && response.data.success) {
        const playerData = response.data.player;
        const token = response.data.token;
        
        this.playerId = playerData.player_id || playerData._id;
        this.playerName = playerData.name;
        this.authToken = token;
        
        // Atualizar dados salvos
        this.config.set('player.id', this.playerId);
        this.config.set('player.name', this.playerName);
        this.config.set('player.authToken', this.authToken);
        
        // Decodificar token para obter expiração
        this.parseTokenExpiration();
        
        this.isAuthenticated = true;
        this.startTokenRefresh();
        
        log.info(`✅ Player autenticado: ${this.playerName} (${this.playerId})`);
        return { success: true, player: playerData };
        
      } else {
        throw new Error(response.data?.message || 'Falha na autenticação');
      }
      
    } catch (error) {
      log.error('❌ Erro na autenticação:', error);
      
      // Se player não foi encontrado, registrar novo
      if (error.response?.status === 404) {
        log.info('Player não encontrado, registrando novo...');
        const playerName = this.config.get('player.name') || `Player-${this.hardwareId.substring(0, 8)}`;
        return await this.registerPlayer(playerName);
      }
      
      throw error;
    }
  }

  /**
   * Verificar se token é válido
   */
  async verifyToken() {
    try {
      if (!this.authToken) {
        return false;
      }

      const response = await this.httpClient.get('/api/players/verify');
      return response.data && response.data.success;
      
    } catch (error) {
      log.debug('Token inválido:', error.message);
      return false;
    }
  }

  /**
   * Renovar token
   */
  async refreshToken() {
    try {
      if (!this.authToken || !this.playerId) {
        throw new Error('Sem dados de autenticação para renovar');
      }

      const response = await this.httpClient.post('/api/players/refresh', {
        player_id: this.playerId
      });
      
      if (response.data && response.data.token) {
        this.authToken = response.data.token;
        this.config.set('player.authToken', this.authToken);
        
        this.parseTokenExpiration();
        
        log.info('🔄 Token renovado com sucesso');
        return true;
      }
      
      throw new Error('Resposta inválida ao renovar token');
      
    } catch (error) {
      log.error('Erro ao renovar token:', error);
      throw error;
    }
  }

  /**
   * Analisar expiração do token JWT
   */
  parseTokenExpiration() {
    try {
      if (!this.authToken) return;
      
      // Decodificar payload do JWT (sem verificar assinatura)
      const payload = this.authToken.split('.')[1];
      const decodedPayload = JSON.parse(Buffer.from(payload, 'base64').toString());
      
      if (decodedPayload.exp) {
        this.tokenExpiresAt = new Date(decodedPayload.exp * 1000);
        log.debug(`Token expira em: ${this.tokenExpiresAt.toISOString()}`);
      }
    } catch (error) {
      log.warn('Não foi possível analisar expiração do token:', error.message);
    }
  }

  /**
   * Iniciar renovação automática do token
   */
  startTokenRefresh() {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
    }

    // Renovar token a cada 30 minutos ou 10 minutos antes da expiração
    const refreshInterval = this.tokenExpiresAt 
      ? Math.min(30 * 60 * 1000, Math.max(10 * 60 * 1000, this.tokenExpiresAt.getTime() - Date.now() - 10 * 60 * 1000))
      : 30 * 60 * 1000;

    this.refreshTimer = setInterval(async () => {
      try {
        await this.refreshToken();
      } catch (error) {
        log.error('Erro na renovação automática do token:', error);
        
        // Se falhar muito, tentar reautenticar
        if (++this.retryAttempts >= this.maxRetryAttempts) {
          log.warn('Muitas falhas de renovação, tentando reautenticar...');
          this.retryAttempts = 0;
          try {
            await this.authenticatePlayer();
          } catch (authError) {
            log.error('Falha total de autenticação:', authError);
            this.clearAuth();
          }
        }
      }
    }, refreshInterval);

    log.debug(`Renovação automática configurada para ${Math.round(refreshInterval / 1000 / 60)} minutos`);
  }

  /**
   * Limpar dados de autenticação
   */
  clearAuth() {
    this.authToken = null;
    this.tokenExpiresAt = null;
    this.playerId = null;
    this.playerName = null;
    this.isAuthenticated = false;
    this.retryAttempts = 0;
    
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
    
    // Limpar APENAS authToken, PRESERVAR chave de ativação como new-player
    this.config.delete('player.authToken');
    // NÃO apagar player.activationKey - ela deve persistir!
    
    log.info('🧹 Dados de autenticação limpos (chave preservada)');
  }

  /**
   * Fazer logout
   */
  async logout() {
    try {
      if (this.authToken && this.playerId) {
        await this.httpClient.post('/api/players/logout', {
          player_id: this.playerId
        });
      }
    } catch (error) {
      log.warn('Erro ao fazer logout no servidor:', error.message);
    } finally {
      this.clearAuth();
      log.info('✅ Logout realizado');
    }
  }

  /**
   * Obter dados do player autenticado
   */
  getPlayerData() {
    return {
      id: this.playerId,
      name: this.playerName,
      hardwareId: this.hardwareId,
      isAuthenticated: this.isAuthenticated,
      token: this.authToken,
      tokenExpiresAt: this.tokenExpiresAt
    };
  }

  /**
   * Verificar se está autenticado
   */
  isPlayerAuthenticated() {
    return this.isAuthenticated && this.authToken && this.playerId;
  }

  /**
   * Obter token de autorização
   */
  getAuthToken() {
    return this.authToken;
  }

  /**
   * Obter headers de autenticação
   */
  getAuthHeaders() {
    return this.authToken ? {
      'Authorization': `Bearer ${this.authToken}`
    } : {};
  }

  /**
   * Limpeza de recursos
   */
  cleanup() {
    try {
      if (this.refreshTimer) {
        clearInterval(this.refreshTimer);
        this.refreshTimer = null;
      }
      
      this.isInitialized = false;
      log.info('🧹 AuthManager limpo');
    } catch (error) {
      log.error('Erro ao limpar AuthManager:', error);
    }
  }

  /**
   * Adicionar listener de evento
   */
  on(event, handler) {
    this.events.on(event, handler);
  }

  /**
   * Emitir evento
   */
  emit(event, data) {
    this.events.emit(event, data);
  }
}

module.exports = AuthManager;