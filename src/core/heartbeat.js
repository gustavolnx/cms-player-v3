/**
 * Heartbeat Manager - Sistema de heartbeat e status
 * Mantém comunicação constante com o CMS e monitora saúde do player
 */

const axios = require('axios');
const os = require('os');
const Logger = require('../utils/logger');
const Config = require('./config');
const AuthManager = require('./auth');

const log = Logger.create('heartbeat');

class HeartbeatManager {
  constructor(authManager = null) {
    this.isInitialized = false;
    this.config = null;
    this.auth = authManager;
    this.httpClient = null;
    
    // Estado do heartbeat
    this.heartbeatTimer = null;
    this.healthCheckTimer = null;
    this.isOnline = false;
    this.lastHeartbeat = null;
    this.heartbeatFailures = 0;
    this.maxFailures = 5;
    
    // Status do player
    this.playerStatus = {
      status: 'initializing',
      currentMedia: null,
      playlistId: null,
      uptime: process.uptime(),
      version: '3.0.0',
      lastActivity: new Date(),
      errors: [],
      performance: {
        memory: 0,
        cpu: 0,
        fps: 0
      }
    };
    
    // Métricas de sistema
    this.systemMetrics = {
      startTime: Date.now(),
      totalMemory: os.totalmem(),
      freeMemory: os.freemem(),
      cpuUsage: 0,
      networkStatus: 'unknown'
    };
    
    // Event handlers
    this.eventHandlers = new Map();
  }

  /**
   * Inicializar heartbeat manager
   */
  async initialize() {
    try {
      if (this.isInitialized) {
        return;
      }

      log.info('💓 Inicializando sistema de heartbeat...');

      // Obter dependências
      this.config = Config.getInstance();
      
      // Usar AuthManager fornecido ou criar novo se não fornecido
      if (!this.auth) {
        this.auth = new AuthManager();
        // Inicializar autenticação se necessário
        if (!this.auth.isInitialized) {
          await this.auth.initialize();
        }
      }

      // Configurar cliente HTTP
      this.setupHttpClient();

      // Inicializar monitoramento de sistema
      this.initializeSystemMonitoring();

      // Configurar heartbeat automático
      this.setupHeartbeat();

      // Configurar health checks
      this.setupHealthChecks();

      this.isInitialized = true;
      log.info('✅ Sistema de heartbeat inicializado');

    } catch (error) {
      log.error('❌ Erro ao inicializar heartbeat:', error);
      throw error;
    }
  }

  /**
   * Configurar cliente HTTP
   */
  setupHttpClient() {
    const connectionConfig = this.config.get('connection');
    
    this.httpClient = axios.create({
      baseURL: connectionConfig.cmsUrl,
      timeout: Math.min(connectionConfig.timeout, 10000), // Max 10s para heartbeat
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'CMS-Player-V3/3.0.0'
      }
    });

    // Interceptor para adicionar autenticação
    this.httpClient.interceptors.request.use((config) => {
      const authHeaders = this.auth.getAuthHeaders();
      config.headers = { ...config.headers, ...authHeaders };
      return config;
    });

    // Interceptor simplificado para heartbeat
    this.httpClient.interceptors.response.use(
      (response) => response,
      (error) => {
        // Não fazer log de todos os erros de heartbeat
        if (error.config?.url?.includes('/ping')) {
          log.debug('Heartbeat falhou:', error.message);
        }
        return Promise.reject(error);
      }
    );
  }

  /**
   * Configurar monitoramento de sistema
   */
  initializeSystemMonitoring() {
    // Coletar métricas iniciais
    this.updateSystemMetrics();
    
    // Monitoramento periódico
    setInterval(() => {
      this.updateSystemMetrics();
    }, 30000); // A cada 30 segundos
  }

  /**
   * Configurar heartbeat automático
   */
  setupHeartbeat() {
    const networkConfig = this.config.get('network');
    
    if (networkConfig.heartbeatInterval && networkConfig.heartbeatInterval > 0) {
      this.heartbeatTimer = setInterval(() => {
        this.sendHeartbeat();
      }, networkConfig.heartbeatInterval);

      log.info(`💓 Heartbeat configurado (${networkConfig.heartbeatInterval / 1000}s)`);
    }
  }

  /**
   * Configurar health checks
   */
  setupHealthChecks() {
    const networkConfig = this.config.get('network');
    
    if (networkConfig.healthCheckInterval && networkConfig.healthCheckInterval > 0) {
      this.healthCheckTimer = setInterval(() => {
        this.performHealthCheck();
      }, networkConfig.healthCheckInterval);

      log.info(`🏥 Health checks configurados (${networkConfig.healthCheckInterval / 1000}s)`);
    }
  }

  /**
   * Enviar heartbeat para o CMS
   */
  async sendHeartbeat() {
    if (!this.auth.isPlayerAuthenticated()) {
      log.debug('Player não autenticado, pulando heartbeat');
      return;
    }

    try {
      const playerData = this.auth.getPlayerData();
      
      const heartbeatData = {
        player_id: playerData.id,
        status: this.playerStatus.status,
        timestamp: new Date().toISOString(),
        currentMedia: this.playerStatus.currentMedia,
        playlistId: this.playerStatus.playlistId,
        uptime: Math.floor(process.uptime()),
        version: this.playerStatus.version,
        system: {
          platform: os.platform(),
          arch: os.arch(),
          nodeVersion: process.version,
          memory: {
            used: Math.round((os.totalmem() - os.freemem()) / 1024 / 1024), // MB
            total: Math.round(os.totalmem() / 1024 / 1024), // MB
            usage: Math.round(((os.totalmem() - os.freemem()) / os.totalmem()) * 100) // %
          },
          cpu: {
            usage: this.systemMetrics.cpuUsage,
            loadAverage: os.loadavg()
          }
        },
        performance: this.playerStatus.performance,
        errors: this.playerStatus.errors.slice(-5), // Últimos 5 erros
        lastActivity: this.playerStatus.lastActivity
      };

      const response = await this.httpClient.post('/api/players/ping', heartbeatData);
      
      if (response.data && response.data.success) {
        this.onHeartbeatSuccess(response.data);
      } else {
        throw new Error('Resposta inválida do heartbeat');
      }

    } catch (error) {
      this.onHeartbeatFailure(error);
    }
  }

  /**
   * Heartbeat bem-sucedido
   */
  onHeartbeatSuccess(responseData) {
    const wasOffline = !this.isOnline;
    
    this.isOnline = true;
    this.lastHeartbeat = new Date();
    this.heartbeatFailures = 0;

    if (wasOffline) {
      log.info('🟢 Player reconectado ao CMS');
      this.emit('online');
    }

    // Processar comandos do servidor se houver
    if (responseData.commands && Array.isArray(responseData.commands)) {
      this.processServerCommands(responseData.commands);
    }

    // Atualizar configurações se enviadas
    if (responseData.config) {
      this.updatePlayerConfig(responseData.config);
    }

    log.debug('💓 Heartbeat enviado com sucesso');
  }

  /**
   * Falha no heartbeat
   */
  onHeartbeatFailure(error) {
    this.heartbeatFailures++;
    
    if (this.isOnline && this.heartbeatFailures >= this.maxFailures) {
      this.isOnline = false;
      log.warn(`🔴 Player offline após ${this.heartbeatFailures} falhas`);
      this.emit('offline', { reason: 'heartbeat_failures', error });
    }

    log.debug(`💔 Heartbeat falhou (${this.heartbeatFailures}/${this.maxFailures}):`, error.message);
  }

  /**
   * Processar comandos do servidor
   */
  processServerCommands(commands) {
    commands.forEach(command => {
      try {
        this.processCommand(command);
      } catch (error) {
        log.error('Erro ao processar comando do servidor:', error, command);
      }
    });
  }

  /**
   * Processar comando individual
   */
  processCommand(command) {
    log.info('📨 Comando recebido do servidor:', command);

    switch (command.type) {
      case 'reload_playlist':
        this.emit('reload-playlist', command.data);
        break;
        
      case 'restart_player':
        this.emit('restart-player', command.data);
        break;
        
      case 'update_config':
        if (command.data) {
          this.updatePlayerConfig(command.data);
        }
        break;
        
      case 'clear_cache':
        this.emit('clear-cache', command.data);
        break;
        
      case 'force_sync':
        this.emit('force-sync', command.data);
        break;
        
      default:
        log.warn('Comando desconhecido:', command.type);
    }
  }

  /**
   * Atualizar configurações do player
   */
  updatePlayerConfig(configUpdates) {
    try {
      log.info('⚙️ Atualizando configurações do player');
      
      Object.entries(configUpdates).forEach(([key, value]) => {
        this.config.set(key, value);
        log.debug(`Configuração atualizada: ${key} = ${value}`);
      });
      
      this.emit('config-updated', configUpdates);
      
    } catch (error) {
      log.error('Erro ao atualizar configurações:', error);
    }
  }

  /**
   * Realizar health check
   */
  async performHealthCheck() {
    try {
      const healthData = {
        timestamp: new Date().toISOString(),
        system: this.getSystemHealth(),
        player: this.getPlayerHealth(),
        network: this.getNetworkHealth()
      };

      // Verificar se há problemas
      const issues = this.detectHealthIssues(healthData);
      
      if (issues.length > 0) {
        log.warn('⚠️ Problemas de saúde detectados:', issues);
        this.emit('health-issues', { health: healthData, issues });
      }

      // Emit health check periódico
      this.emit('health-check', healthData);

      log.debug('🏥 Health check concluído');

    } catch (error) {
      log.error('Erro no health check:', error);
    }
  }

  /**
   * Obter saúde do sistema
   */
  getSystemHealth() {
    const memoryUsage = process.memoryUsage();
    const systemMemory = {
      total: os.totalmem(),
      free: os.freemem()
    };

    return {
      uptime: Math.floor(process.uptime()),
      memory: {
        process: {
          heapUsed: memoryUsage.heapUsed,
          heapTotal: memoryUsage.heapTotal,
          rss: memoryUsage.rss,
          external: memoryUsage.external
        },
        system: systemMemory,
        usage: ((systemMemory.total - systemMemory.free) / systemMemory.total) * 100
      },
      cpu: {
        usage: this.systemMetrics.cpuUsage,
        loadAverage: os.loadavg()
      },
      platform: {
        type: os.type(),
        platform: os.platform(),
        arch: os.arch(),
        release: os.release()
      }
    };
  }

  /**
   * Obter saúde do player
   */
  getPlayerHealth() {
    return {
      status: this.playerStatus.status,
      isOnline: this.isOnline,
      lastHeartbeat: this.lastHeartbeat,
      heartbeatFailures: this.heartbeatFailures,
      currentMedia: this.playerStatus.currentMedia,
      playlistId: this.playerStatus.playlistId,
      errors: this.playerStatus.errors.length,
      performance: this.playerStatus.performance
    };
  }

  /**
   * Obter saúde da rede
   */
  getNetworkHealth() {
    return {
      isOnline: this.isOnline,
      lastSuccessfulConnection: this.lastHeartbeat,
      failures: this.heartbeatFailures,
      status: this.systemMetrics.networkStatus
    };
  }

  /**
   * Detectar problemas de saúde
   */
  detectHealthIssues(healthData) {
    const issues = [];
    const memoryThreshold = this.config.get('memory.warningThreshold', 0.8);

    // Verificar uso de memória
    if (healthData.system.memory.usage > memoryThreshold * 100) {
      issues.push({
        type: 'high_memory_usage',
        severity: 'warning',
        message: `Uso de memória alto: ${Math.round(healthData.system.memory.usage)}%`
      });
    }

    // Verificar heartbeat failures
    if (this.heartbeatFailures > 2) {
      issues.push({
        type: 'heartbeat_failures',
        severity: 'warning',
        message: `Falhas de heartbeat: ${this.heartbeatFailures}/${this.maxFailures}`
      });
    }

    // Verificar status offline
    if (!this.isOnline) {
      issues.push({
        type: 'offline',
        severity: 'critical',
        message: 'Player offline'
      });
    }

    // Verificar erros recentes
    if (this.playerStatus.errors.length > 3) {
      issues.push({
        type: 'multiple_errors',
        severity: 'warning',
        message: `Múltiplos erros recentes: ${this.playerStatus.errors.length}`
      });
    }

    return issues;
  }

  /**
   * Atualizar métricas do sistema
   */
  updateSystemMetrics() {
    try {
      this.systemMetrics.freeMemory = os.freemem();
      
      // CPU usage simples (pode ser melhorado)
      const cpuUsage = process.cpuUsage();
      this.systemMetrics.cpuUsage = Math.round((cpuUsage.user + cpuUsage.system) / 1000);
      
    } catch (error) {
      log.warn('Erro ao atualizar métricas do sistema:', error);
    }
  }

  /**
   * Atualizar status do player
   */
  updatePlayerStatus(status, data = {}) {
    this.playerStatus.status = status;
    this.playerStatus.lastActivity = new Date();
    
    Object.assign(this.playerStatus, data);
    
    log.debug(`Status atualizado: ${status}`, data);
  }

  /**
   * Adicionar erro ao log de erros
   */
  addError(error) {
    const errorData = {
      timestamp: new Date().toISOString(),
      message: error.message || error,
      stack: error.stack,
      type: error.name || 'Error'
    };
    
    this.playerStatus.errors.push(errorData);
    
    // Manter apenas os últimos 10 erros
    if (this.playerStatus.errors.length > 10) {
      this.playerStatus.errors.shift();
    }
  }

  /**
   * Atualizar métricas de performance
   */
  updatePerformance(metrics) {
    Object.assign(this.playerStatus.performance, metrics);
  }

  /**
   * Obter status completo
   */
  getFullStatus() {
    return {
      player: this.playerStatus,
      system: this.systemMetrics,
      network: {
        isOnline: this.isOnline,
        lastHeartbeat: this.lastHeartbeat,
        failures: this.heartbeatFailures
      }
    };
  }

  /**
   * Registrar listener de evento
   */
  on(event, handler) {
    if (!this.eventHandlers.has(event)) {
      this.eventHandlers.set(event, []);
    }
    this.eventHandlers.get(event).push(handler);
  }

  /**
   * Remover listener de evento
   */
  off(event, handler) {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      const index = handlers.indexOf(handler);
      if (index > -1) {
        handlers.splice(index, 1);
      }
    }
  }

  /**
   * Emitir evento
   */
  emit(event, data) {
    const handlers = this.eventHandlers.get(event);
    if (handlers) {
      handlers.forEach(handler => {
        try {
          handler(data);
        } catch (error) {
          log.error(`Erro no handler de evento ${event}:`, error);
        }
      });
    }
  }

  /**
   * Limpeza de recursos
   */
  cleanup() {
    try {
      if (this.heartbeatTimer) {
        clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
      
      if (this.healthCheckTimer) {
        clearInterval(this.healthCheckTimer);
        this.healthCheckTimer = null;
      }
      
      this.eventHandlers.clear();
      this.isInitialized = false;
      
      log.info('🧹 HeartbeatManager limpo');
    } catch (error) {
      log.error('Erro ao limpar HeartbeatManager:', error);
    }
  }
}

module.exports = HeartbeatManager;