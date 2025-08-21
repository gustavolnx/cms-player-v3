/**
 * Sync Manager - Sincronização com CMS
 * Gerencia download e sincronização de playlists e mídias
 */

const axios = require('axios');
const crypto = require('crypto');
const Logger = require('../utils/logger');
const Config = require('./config');
const AuthManager = require('./auth');

const log = Logger.create('sync');

class SyncManager {
  constructor(authManager = null) {
    this.isInitialized = false;
    this.config = null;
    this.auth = authManager;
    this.httpClient = null;
    
    // Estado da sincronização
    this.currentPlaylist = null;
    this.lastSync = null;
    this.syncInProgress = false;
    this.syncInterval = null;
    this.retryCount = 0;
    this.maxRetries = 3;
    
    // Cache de hash para detecção de mudanças
    this.lastPlaylistHash = null;
    
    // Event listeners
    this.eventHandlers = new Map();
  }

  /**
   * Inicializar sync manager
   */
  async initialize() {
    try {
      if (this.isInitialized) {
        return;
      }

      log.info('🔄 Inicializando sistema de sincronização...');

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

      // Configurar sincronização automática
      this.setupAutoSync();

      this.isInitialized = true;
      log.info('✅ Sistema de sincronização inicializado');

    } catch (error) {
      log.error('❌ Erro ao inicializar sincronização:', error);
      throw error;
    }
  }

  /**
   * Configurar cliente HTTP para sincronização
   */
  setupHttpClient() {
    const connectionConfig = this.config.get('connection');
    
    this.httpClient = axios.create({
      baseURL: connectionConfig.cmsUrl,
      timeout: connectionConfig.timeout,
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'CMS-Player-V3/3.0.0'
      },
      // Retry automático para requests de sincronização
      retry: {
        retries: connectionConfig.retryAttempts,
        retryDelay: (retryCount) => {
          return Math.min(1000 * Math.pow(2, retryCount), 30000); // Exponential backoff
        }
      }
    });

    // Interceptor para adicionar autenticação
    this.httpClient.interceptors.request.use((config) => {
      const authHeaders = this.auth.getAuthHeaders();
      config.headers = { ...config.headers, ...authHeaders };
      return config;
    });

    // Interceptor para lidar com respostas
    this.httpClient.interceptors.response.use(
      (response) => response,
      (error) => {
        log.error('Erro HTTP na sincronização:', {
          status: error.response?.status,
          message: error.message,
          url: error.config?.url
        });
        return Promise.reject(error);
      }
    );
  }

  /**
   * Configurar sincronização automática
   */
  setupAutoSync() {
    const syncConfig = this.config.get('scheduler');
    
    if (syncConfig.enabled && syncConfig.checkInterval) {
      this.syncInterval = setInterval(() => {
        if (!this.syncInProgress) {
          this.syncPlaylist();
        }
      }, syncConfig.checkInterval);

      log.info(`⏰ Sincronização automática configurada (${syncConfig.checkInterval / 1000}s)`);
    }
  }

  /**
   * Sincronizar playlist do CMS
   */
  async syncPlaylist() {
    if (this.syncInProgress) {
      log.debug('Sincronização já em andamento, pulando...');
      return;
    }

    try {
      this.syncInProgress = true;
      log.info('🔄 Iniciando sincronização da playlist...');

      // Verificar se está autenticado
      if (!this.auth.isPlayerAuthenticated()) {
        log.warn('Player não autenticado, tentando autenticar...');
        await this.auth.authenticatePlayer();
      }

      const playerData = this.auth.getPlayerData();
      
      // Baixar playlist atual
      const playlist = await this.downloadPlaylist(playerData.id);
      
      // Verificar se houve mudanças
      if (this.hasPlaylistChanged(playlist)) {
        log.info('📝 Playlist atualizada detectada');
        
        // Processar playlist
        const processedPlaylist = await this.processPlaylist(playlist);
        
        // Atualizar playlist atual
        this.currentPlaylist = processedPlaylist;
        this.lastPlaylistHash = this.calculatePlaylistHash(playlist);
        this.lastSync = new Date();
        
        // Disparar evento de atualização
        this.emit('playlist-updated', processedPlaylist);
        
        log.info(`✅ Playlist sincronizada: ${processedPlaylist.name} (${processedPlaylist.items.length} itens)`);
      } else {
        log.debug('Playlist sem alterações');
      }

      // Reset retry count on success
      this.retryCount = 0;

    } catch (error) {
      log.error('❌ Erro na sincronização:', error);
      
      this.retryCount++;
      
      if (this.retryCount <= this.maxRetries) {
        const delay = Math.min(1000 * Math.pow(2, this.retryCount), 30000);
        log.info(`⏳ Tentativa ${this.retryCount}/${this.maxRetries} em ${delay}ms`);
        
        setTimeout(() => {
          this.syncPlaylist();
        }, delay);
      } else {
        log.error('❌ Máximo de tentativas de sincronização atingido');
        this.emit('sync-error', error);
      }
      
    } finally {
      this.syncInProgress = false;
    }
  }

  /**
   * Baixar playlist do servidor
   */
  async downloadPlaylist(playerId) {
    try {
      const response = await this.httpClient.get(`/api/players/${playerId}/playlist`);
      
      if (response.data && response.data.success && response.data.playlist) {
        const playlist = response.data.playlist;
        
        log.debug('Playlist baixada:', {
          id: playlist.id,
          name: playlist.name,
          itemCount: playlist.items?.length || 0,
          hash: playlist.contentHash,
          version: playlist.version,
          lastModified: playlist.lastModified
        });
        
        return playlist;
      } else {
        throw new Error('Resposta inválida do servidor');
      }
      
    } catch (error) {
      if (error.response?.status === 404) {
        log.warn('Nenhuma playlist encontrada para este player');
        return null;
      }
      throw error;
    }
  }

  /**
   * Processar playlist baixada
   */
  async processPlaylist(playlist) {
    if (!playlist) return null;

    try {
      log.info(`📋 Processando playlist: ${playlist.name}`);
      
      // Validar estrutura da playlist
      const validatedPlaylist = this.validatePlaylistStructure(playlist);
      
      // Processar itens da playlist
      const processedItems = await this.processPlaylistItems(validatedPlaylist.items);
      
      // Criar playlist processada
      const processedPlaylist = {
        id: validatedPlaylist.id,
        name: validatedPlaylist.name,
        description: validatedPlaylist.description,
        contentHash: validatedPlaylist.contentHash,
        version: validatedPlaylist.version,
        lastModified: new Date(validatedPlaylist.lastModified),
        items: processedItems,
        processedAt: new Date()
      };
      
      // Salvar no cache local se configurado
      await this.cachePlaylist(processedPlaylist);
      
      return processedPlaylist;
      
    } catch (error) {
      log.error('Erro ao processar playlist:', error);
      throw error;
    }
  }

  /**
   * Validar estrutura da playlist
   */
  validatePlaylistStructure(playlist) {
    if (!playlist || typeof playlist !== 'object') {
      throw new Error('Playlist inválida');
    }
    
    if (!playlist.id) {
      throw new Error('Playlist sem ID');
    }
    
    if (!playlist.name) {
      throw new Error('Playlist sem nome');
    }
    
    if (!Array.isArray(playlist.items)) {
      log.warn('Playlist sem itens ou itens inválidos');
      playlist.items = [];
    }
    
    return playlist;
  }

  /**
   * Processar itens da playlist
   */
  async processPlaylistItems(items) {
    if (!Array.isArray(items) || items.length === 0) {
      return [];
    }

    const processedItems = [];
    
    for (const item of items) {
      try {
        const processedItem = await this.processPlaylistItem(item);
        if (processedItem) {
          processedItems.push(processedItem);
        }
      } catch (error) {
        log.error(`Erro ao processar item da playlist:`, error, item);
      }
    }
    
    // Ordenar itens por ordem
    return processedItems.sort((a, b) => a.order - b.order);
  }

  /**
   * Processar item individual da playlist
   */
  async processPlaylistItem(item) {
    if (!item || typeof item !== 'object') {
      throw new Error('Item inválido');
    }

    // Estrutura base do item processado
    const processedItem = {
      id: item.id || item._id,
      type: item.type || 'unknown',
      order: item.order || 0,
      duration: (item.duration * 1000), // Converter segundos para milissegundos
      
      // Dados de agendamento
      startDateTime: item.startDateTime ? new Date(item.startDateTime) : null,
      endDateTime: item.endDateTime ? new Date(item.endDateTime) : null,
      
      // Agendamento recorrente
      recurringType: item.recurringType || 'none',
      recurringDays: item.recurringDays || [],
      recurringStartTime: item.recurringStartTime,
      recurringEndTime: item.recurringEndTime,
      recurringStartDate: item.recurringStartDate ? new Date(item.recurringStartDate) : null,
      recurringEndDate: item.recurringEndDate ? new Date(item.recurringEndDate) : null,
      
      // Metadados
      parentPlaylist: item.parentPlaylist,
      fromSubPlaylist: item.fromSubPlaylist,
      subPlaylistName: item.subPlaylistName
    };

    // Processar baseado no tipo
    switch (item.type) {
      case 'media':
        return this.processMediaItem(item, processedItem);
      case 'video':
      case 'image':
      case 'html':
        // Tipos de mídia específicos - processar como item de mídia
        return this.processMediaItem(item, processedItem);
      case 'rss':
        return this.processRssItem(item, processedItem);
      case 'news':
        return this.processNewsItem(item, processedItem);
      default:
        log.warn(`Tipo de item desconhecido: ${item.type}`);
        return null;
    }
  }

  /**
   * Processar item de mídia
   */
  processMediaItem(item, processedItem) {
    // Para tipos específicos (video, image, html), verificar se tem URL ou file_path
    if (item.type === 'video' || item.type === 'image' || item.type === 'html') {
      if (!item.url && !item.file_path) {
        throw new Error('Item de mídia sem URL ou file_path');
      }
    } else if (!item.media_id || !item.url) {
      throw new Error('Item de mídia sem dados necessários');
    }

    return {
      ...processedItem,
      mediaId: item.media_id || item.id,
      name: item.name,
      url: item.url || item.file_path,
      sizeMode: item.sizeMode || 'contain',
      mimeType: this.inferMimeType(item.name, item.url || item.file_path)
    };
  }

  /**
   * Processar item RSS
   */
  processRssItem(item, processedItem) {
    if (!item.rss || !item.url) {
      throw new Error('Item RSS sem dados necessários');
    }

    return {
      ...processedItem,
      rssId: item.rss,
      name: item.name,
      url: item.url
    };
  }

  /**
   * Processar item de notícias
   */
  processNewsItem(item, processedItem) {
    if (!item.newsConfig || !item.url) {
      throw new Error('Item de notícias sem dados necessários');
    }

    return {
      ...processedItem,
      newsConfig: item.newsConfig,
      name: item.name,
      url: item.url
    };
  }

  /**
   * Inferir tipo MIME baseado no nome/URL
   */
  inferMimeType(name, url) {
    const ext = (name || url).split('.').pop()?.toLowerCase();
    
    const mimeTypes = {
      // Imagens
      'jpg': 'image/jpeg',
      'jpeg': 'image/jpeg',
      'png': 'image/png',
      'gif': 'image/gif',
      'webp': 'image/webp',
      
      // Vídeos
      'mp4': 'video/mp4',
      'avi': 'video/avi',
      'mov': 'video/quicktime',
      'mkv': 'video/x-matroska',
      'webm': 'video/webm',
      
      // HTML
      'html': 'text/html',
      'htm': 'text/html'
    };
    
    return mimeTypes[ext] || 'application/octet-stream';
  }

  /**
   * Verificar se playlist mudou
   */
  hasPlaylistChanged(playlist) {
    if (!playlist) return false;
    
    const currentHash = this.calculatePlaylistHash(playlist);
    return currentHash !== this.lastPlaylistHash;
  }

  /**
   * Calcular hash da playlist
   */
  calculatePlaylistHash(playlist) {
    if (!playlist) return null;
    
    // Usar hash do servidor se disponível
    if (playlist.contentHash) {
      return playlist.contentHash;
    }
    
    // Calcular hash local baseado em conteúdo relevante
    const hashContent = JSON.stringify({
      id: playlist.id,
      version: playlist.version,
      lastModified: playlist.lastModified,
      itemCount: playlist.items?.length || 0,
      items: playlist.items?.map(item => ({
        id: item.id,
        type: item.type,
        order: item.order,
        url: item.url
      })) || []
    });
    
    return crypto
      .createHash('md5')
      .update(hashContent)
      .digest('hex');
  }

  /**
   * Cache da playlist no armazenamento local
   */
  async cachePlaylist(playlist) {
    try {
      // Implementar cache local se necessário
      // Por enquanto apenas log
      log.debug('Playlist cacheada localmente');
    } catch (error) {
      log.warn('Erro ao cachear playlist:', error);
    }
  }

  /**
   * Forçar sincronização manual
   */
  async forcSync() {
    log.info('🔄 Sincronização manual solicitada');
    this.retryCount = 0; // Reset retry count
    return await this.syncPlaylist();
  }

  /**
   * Obter playlist atual
   */
  getCurrentPlaylist() {
    return this.currentPlaylist;
  }

  /**
   * Obter status da sincronização
   */
  getSyncStatus() {
    return {
      lastSync: this.lastSync,
      syncInProgress: this.syncInProgress,
      retryCount: this.retryCount,
      lastPlaylistHash: this.lastPlaylistHash,
      hasPlaylist: !!this.currentPlaylist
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
      if (this.syncInterval) {
        clearInterval(this.syncInterval);
        this.syncInterval = null;
      }
      
      this.eventHandlers.clear();
      this.isInitialized = false;
      
      log.info('🧹 SyncManager limpo');
    } catch (error) {
      log.error('Erro ao limpar SyncManager:', error);
    }
  }
}

module.exports = SyncManager;