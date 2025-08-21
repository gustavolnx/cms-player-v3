/**
 * Playlist Manager - Processamento inteligente de playlists
 * Integração completa com scheduler e gerenciamento de reprodução
 */

const Logger = require('../utils/logger');
const Config = require('./config');
const SyncManager = require('./sync');
const SchedulerManager = require('./scheduler');
const MediaManager = require('./media/manager');

const log = Logger.create('playlist');

class PlaylistManager {
  constructor() {
    this.isInitialized = false;
    this.config = null;
    this.syncManager = null;
    this.schedulerManager = null;
    this.mediaManager = null;
    
    // Estado da playlist
    this.currentPlaylist = null;
    this.processedPlaylist = null;
    this.activeItems = [];
    this.currentItemIndex = 0;
    this.isPlaying = false;
    this.isPaused = false;
    
    // Controle de reprodução
    this.playbackTimer = null;
    this.currentItemStartTime = null;
    this.currentItemDuration = 0;
    this.autoAdvance = true;
    this.loopPlaylist = true;
    
    // Estatísticas
    this.playbackStats = {
      totalItemsPlayed: 0,
      totalPlaybackTime: 0,
      playlistLoops: 0,
      errors: 0,
      lastError: null
    };
    
    // Event handlers
    this.eventHandlers = new Map();
  }

  /**
   * Inicializar playlist manager
   */
  async initialize() {
    try {
      if (this.isInitialized) {
        return;
      }

      log.info('🎵 Inicializando gerenciador de playlist...');

      // Obter dependências
      this.config = Config.getInstance();
      
      // Inicializar sync manager
      this.syncManager = new SyncManager();
      if (!this.syncManager.isInitialized) {
        await this.syncManager.initialize();
      }
      
      // Inicializar scheduler
      this.schedulerManager = new SchedulerManager();
      if (!this.schedulerManager.isInitialized) {
        await this.schedulerManager.initialize();
      }

      // Configurar listeners
      this.setupEventListeners();

      // Carregar configurações
      this.loadPlaylistConfig();

      this.isInitialized = true;
      log.info('✅ Gerenciador de playlist inicializado');

    } catch (error) {
      log.error('❌ Erro ao inicializar playlist manager:', error);
      throw error;
    }
  }

  /**
   * Configurar listeners de eventos
   */
  setupEventListeners() {
    // Listener para atualizações de playlist
    this.syncManager.on('playlist-updated', (playlist) => {
      this.handlePlaylistUpdate(playlist);
    });

    // Listener para mudanças de agendamento
    this.schedulerManager.on('schedule-updated', (scheduleData) => {
      this.handleScheduleUpdate(scheduleData);
    });

    // Listener para itens ativados/desativados
    this.schedulerManager.on('item-activated', (item) => {
      this.handleItemActivated(item);
    });

    this.schedulerManager.on('item-deactivated', (item) => {
      this.handleItemDeactivated(item);
    });
  }

  /**
   * Carregar configurações da playlist
   */
  loadPlaylistConfig() {
    const playerConfig = this.config.get('player');
    
    this.autoAdvance = playerConfig.autoPlay !== false;
    this.loopPlaylist = playerConfig.loop !== false;
    
    log.debug('Configurações da playlist carregadas:', {
      autoAdvance: this.autoAdvance,
      loopPlaylist: this.loopPlaylist
    });
  }

  /**
   * Processar playlist completa
   */
  async processPlaylist(playlist) {
    try {
      if (!playlist) {
        log.warn('Tentativa de processar playlist nula');
        return null;
      }

      log.info(`🎵 Processando playlist: ${playlist.name}`);

      // Validar estrutura da playlist
      const validatedPlaylist = this.validatePlaylist(playlist);
      
      // Aplicar agendamento aos itens
      const scheduledItems = this.schedulerManager.processPlaylistWithScheduling(validatedPlaylist);
      
      // Filtrar itens válidos e ativos
      const activeItems = this.filterActiveItems(scheduledItems);
      
      // Criar playlist processada
      const processedPlaylist = {
        id: validatedPlaylist.id,
        name: validatedPlaylist.name,
        description: validatedPlaylist.description,
        originalItemCount: validatedPlaylist.items.length,
        activeItemCount: activeItems.length,
        contentHash: validatedPlaylist.contentHash,
        version: validatedPlaylist.version,
        lastModified: validatedPlaylist.lastModified,
        processedAt: new Date(),
        items: activeItems
      };

      // Atualizar estado interno
      this.currentPlaylist = validatedPlaylist;
      this.processedPlaylist = processedPlaylist;
      this.activeItems = activeItems;
      
      // Reset índice se necessário
      if (this.currentItemIndex >= activeItems.length) {
        this.currentItemIndex = 0;
      }

      // Emitir evento de atualização
      this.emit('playlist-processed', processedPlaylist);

      log.info(`✅ Playlist processada: ${activeItems.length}/${validatedPlaylist.items.length} itens ativos`);
      
      return processedPlaylist;

    } catch (error) {
      log.error('Erro ao processar playlist:', error);
      this.playbackStats.errors++;
      this.playbackStats.lastError = error.message;
      return null;
    }
  }

  /**
   * Validar estrutura da playlist
   */
  validatePlaylist(playlist) {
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
      log.warn('Playlist sem itens válidos, criando array vazio');
      playlist.items = [];
    }

    // Validar itens individuais
    playlist.items = playlist.items.filter((item, index) => {
      try {
        return this.validatePlaylistItem(item, index);
      } catch (error) {
        log.warn(`Item ${index} inválido removido:`, error.message);
        return false;
      }
    });

    return playlist;
  }

  /**
   * Validar item individual da playlist
   */
  validatePlaylistItem(item, index) {
    if (!item || typeof item !== 'object') {
      throw new Error(`Item ${index} não é um objeto válido`);
    }

    if (!item.id && !item._id) {
      throw new Error(`Item ${index} sem ID`);
    }

    if (!item.type) {
      throw new Error(`Item ${index} sem tipo`);
    }

    // Normalizar ID
    item.id = item.id || item._id;

    // Manter duração original do CMS - não sobrescrever!

    // Definir ordem se não especificada
    if (typeof item.order !== 'number') {
      item.order = index;
    }

    return true;
  }

  /**
   * Filtrar itens ativos baseado no agendamento
   */
  filterActiveItems(scheduledItems) {
    return scheduledItems.filter(item => {
      // Verificar se item está ativo no agendamento
      if (item.schedulingInfo && !item.schedulingInfo.isActive) {
        return false;
      }

      // Verificar se item tem dados necessários para reprodução
      if (!this.isItemPlayable(item)) {
        log.warn(`Item não reproduzível removido: ${item.name || item.id}`);
        return false;
      }

      return true;
    });
  }

  /**
   * Verificar se item pode ser reproduzido
   */
  isItemPlayable(item) {
    switch (item.type) {
      case 'media':
        return item.mediaId && item.url;
      
      case 'video':
      case 'image':
      case 'html':
        // Tipos de mídia específicos - verificar se tem URL
        return item.url || item.file_path;
      
      case 'rss':
        return item.rssId && item.url;
      
      case 'news':
        return item.newsConfig && item.url;
      
      default:
        log.warn(`Tipo de item desconhecido: ${item.type}`);
        return false;
    }
  }

  /**
   * Iniciar reprodução da playlist
   */
  async startPlayback() {
    try {
      if (!this.processedPlaylist || this.activeItems.length === 0) {
        throw new Error('Nenhuma playlist válida para reprodução');
      }

      if (this.isPlaying) {
        log.debug('Playlist já está em reprodução');
        return;
      }

      log.info('▶️ Iniciando reprodução da playlist');

      this.isPlaying = true;
      this.isPaused = false;
      this.currentItemStartTime = new Date();

      // Reproduzir item atual
      await this.playCurrentItem();

      this.emit('playback-started', {
        playlist: this.processedPlaylist,
        item: this.getCurrentItem()
      });

    } catch (error) {
      log.error('Erro ao iniciar reprodução:', error);
      this.playbackStats.errors++;
      this.playbackStats.lastError = error.message;
      this.emit('playback-error', error);
    }
  }

  /**
   * Parar reprodução da playlist
   */
  async stopPlayback() {
    try {
      if (!this.isPlaying) {
        log.debug('Playlist já está parada');
        return;
      }

      log.info('⏹️ Parando reprodução da playlist');

      this.isPlaying = false;
      this.isPaused = false;

      // Parar timer de reprodução
      if (this.playbackTimer) {
        clearTimeout(this.playbackTimer);
        this.playbackTimer = null;
      }

      // Atualizar estatísticas
      if (this.currentItemStartTime) {
        const playbackDuration = Date.now() - this.currentItemStartTime.getTime();
        this.playbackStats.totalPlaybackTime += playbackDuration;
      }

      this.emit('playback-stopped', {
        stats: this.playbackStats
      });

    } catch (error) {
      log.error('Erro ao parar reprodução:', error);
    }
  }

  /**
   * Pausar/retomar reprodução
   */
  async pausePlayback() {
    if (!this.isPlaying) {
      return;
    }

    this.isPaused = !this.isPaused;

    if (this.isPaused) {
      log.info('⏸️ Reprodução pausada');
      if (this.playbackTimer) {
        clearTimeout(this.playbackTimer);
        this.playbackTimer = null;
      }
      this.emit('playback-paused');
    } else {
      log.info('▶️ Reprodução retomada');
      await this.scheduleNextItem();
      this.emit('playback-resumed');
    }
  }

  /**
   * Reproduzir item atual
   */
  async playCurrentItem() {
    try {
      const currentItem = this.getCurrentItem();
      if (!currentItem) {
        throw new Error('Nenhum item atual para reproduzir');
      }

      log.info(`🎵 Reproduzindo: ${currentItem.name || currentItem.id}`);

      // Preparar dados do item
      const itemData = await this.prepareItemForPlayback(currentItem);

      // Usar duração original do CMS
      this.currentItemDuration = currentItem.duration;
      this.currentItemStartTime = new Date();

      // Emitir evento de início do item
      this.emit('item-started', {
        item: currentItem,
        data: itemData,
        index: this.currentItemIndex,
        total: this.activeItems.length
      });

      // Agendar próximo item se auto-advance estiver ativo
      if (this.autoAdvance) {
        await this.scheduleNextItem();
      }

      // Atualizar estatísticas
      this.playbackStats.totalItemsPlayed++;

    } catch (error) {
      log.error('Erro ao reproduzir item atual:', error);
      this.playbackStats.errors++;
      this.playbackStats.lastError = error.message;
      
      // Tentar avançar para o próximo item
      if (this.autoAdvance) {
        await this.nextItem();
      }
    }
  }

  /**
   * Preparar dados do item para reprodução
   */
  async prepareItemForPlayback(item) {
    const itemData = {
      id: item.id,
      type: item.type,
      name: item.name,
      duration: item.duration,
      url: item.url,
      schedulingInfo: item.schedulingInfo
    };

    // Dados específicos por tipo
    switch (item.type) {
      case 'media':
        itemData.mediaId = item.mediaId;
        itemData.sizeMode = item.sizeMode || 'contain';
        itemData.mimeType = item.mimeType;
        break;

      case 'rss':
        itemData.rssId = item.rssId;
        break;

      case 'news':
        itemData.newsConfig = item.newsConfig;
        break;
    }

    return itemData;
  }

  /**
   * Agendar próximo item
   */
  async scheduleNextItem() {
    if (this.playbackTimer) {
      clearTimeout(this.playbackTimer);
    }

    if (!this.isPlaying || this.isPaused) {
      return;
    }

    this.playbackTimer = setTimeout(async () => {
      await this.nextItem();
    }, this.currentItemDuration);

    log.debug(`⏰ Próximo item agendado em ${this.currentItemDuration}ms`);
  }

  /**
   * Avançar para próximo item
   */
  async nextItem() {
    try {
      if (!this.isPlaying) {
        return;
      }

      // Finalizar item atual
      await this.finishCurrentItem();

      // Avançar índice
      this.currentItemIndex++;

      // Verificar se chegou ao fim da playlist
      if (this.currentItemIndex >= this.activeItems.length) {
        await this.handlePlaylistEnd();
        return;
      }

      // Reproduzir próximo item
      await this.playCurrentItem();

    } catch (error) {
      log.error('Erro ao avançar para próximo item:', error);
      this.playbackStats.errors++;
    }
  }

  /**
   * Voltar para item anterior
   */
  async previousItem() {
    try {
      if (!this.isPlaying) {
        return;
      }

      // Finalizar item atual
      await this.finishCurrentItem();

      // Voltar índice
      this.currentItemIndex--;

      // Verificar se voltou antes do início
      if (this.currentItemIndex < 0) {
        this.currentItemIndex = this.loopPlaylist ? this.activeItems.length - 1 : 0;
      }

      // Reproduzir item
      await this.playCurrentItem();

    } catch (error) {
      log.error('Erro ao voltar para item anterior:', error);
      this.playbackStats.errors++;
    }
  }

  /**
   * Pular para item específico
   */
  async goToItem(index) {
    try {
      if (index < 0 || index >= this.activeItems.length) {
        throw new Error('Índice de item inválido');
      }

      // Finalizar item atual se estiver reproduzindo
      if (this.isPlaying) {
        await this.finishCurrentItem();
      }

      // Definir novo índice
      this.currentItemIndex = index;

      // Reproduzir item se estiver em reprodução
      if (this.isPlaying) {
        await this.playCurrentItem();
      }

      this.emit('item-changed', {
        item: this.getCurrentItem(),
        index: this.currentItemIndex
      });

    } catch (error) {
      log.error('Erro ao pular para item:', error);
      this.playbackStats.errors++;
    }
  }

  /**
   * Finalizar item atual
   */
  async finishCurrentItem() {
    const currentItem = this.getCurrentItem();
    
    if (this.playbackTimer) {
      clearTimeout(this.playbackTimer);
      this.playbackTimer = null;
    }

    // Atualizar estatísticas de tempo
    if (this.currentItemStartTime) {
      const playbackDuration = Date.now() - this.currentItemStartTime.getTime();
      this.playbackStats.totalPlaybackTime += playbackDuration;
    }

    // Emitir evento de fim do item
    this.emit('item-finished', {
      item: currentItem,
      index: this.currentItemIndex
    });
  }

  /**
   * Tratar fim da playlist
   */
  async handlePlaylistEnd() {
    log.info('📃 Fim da playlist atingido');
    
    this.playbackStats.playlistLoops++;

    if (this.loopPlaylist && this.activeItems.length > 0) {
      log.info('🔄 Reiniciando playlist (loop)');
      this.currentItemIndex = 0;
      await this.playCurrentItem();
      
      this.emit('playlist-looped', {
        loops: this.playbackStats.playlistLoops
      });
    } else {
      log.info('⏹️ Parando reprodução (sem loop)');
      await this.stopPlayback();
      
      this.emit('playlist-finished', {
        stats: this.playbackStats
      });
    }
  }

  /**
   * Tratar atualização de playlist
   */
  async handlePlaylistUpdate(playlist) {
    log.info('📝 Playlist atualizada recebida');
    
    const wasPlaying = this.isPlaying;
    const currentItemId = this.getCurrentItem()?.id;
    
    // Processar nova playlist
    const processedPlaylist = await this.processPlaylist(playlist);
    
    if (!processedPlaylist) {
      log.warn('Falha ao processar playlist atualizada');
      return;
    }

    // Se estava reproduzindo, tentar manter o item atual
    if (wasPlaying && currentItemId) {
      const newIndex = this.activeItems.findIndex(item => item.id === currentItemId);
      if (newIndex >= 0) {
        this.currentItemIndex = newIndex;
      } else {
        // Item atual não existe mais, resetar
        this.currentItemIndex = 0;
      }
    }

    this.emit('playlist-updated', processedPlaylist);
  }

  /**
   * Tratar atualização de agendamento
   */
  handleScheduleUpdate(scheduleData) {
    log.info('📅 Agendamento atualizado');
    
    // Reprocessar playlist com novo agendamento
    if (this.currentPlaylist) {
      this.processPlaylist(this.currentPlaylist);
    }
  }

  /**
   * Tratar item ativado
   */
  handleItemActivated(item) {
    log.info(`📅 Item ativado: ${item.name || item.id}`);
    
    // Reprocessar lista de itens ativos
    if (this.currentPlaylist) {
      this.processPlaylist(this.currentPlaylist);
    }
  }

  /**
   * Tratar item desativado
   */
  handleItemDeactivated(item) {
    log.info(`📅 Item desativado: ${item.name || item.id}`);
    
    // Se o item atual foi desativado, avançar
    const currentItem = this.getCurrentItem();
    if (currentItem && currentItem.id === item.id && this.isPlaying) {
      this.nextItem();
    }
    
    // Reprocessar lista de itens ativos
    if (this.currentPlaylist) {
      this.processPlaylist(this.currentPlaylist);
    }
  }

  /**
   * Obter item atual
   */
  getCurrentItem() {
    if (this.currentItemIndex >= 0 && this.currentItemIndex < this.activeItems.length) {
      return this.activeItems[this.currentItemIndex];
    }
    return null;
  }

  /**
   * Obter playlist atual
   */
  getCurrentPlaylist() {
    return this.processedPlaylist;
  }

  /**
   * Obter status da reprodução
   */
  getPlaybackStatus() {
    const currentItem = this.getCurrentItem();
    
    return {
      isPlaying: this.isPlaying,
      isPaused: this.isPaused,
      currentItem,
      currentItemIndex: this.currentItemIndex,
      totalItems: this.activeItems.length,
      playlist: this.processedPlaylist,
      stats: this.playbackStats,
      timeRemaining: this.getTimeRemaining(),
      progress: this.getPlaybackProgress()
    };
  }

  /**
   * Obter tempo restante do item atual
   */
  getTimeRemaining() {
    if (!this.isPlaying || !this.currentItemStartTime) {
      return 0;
    }

    const elapsed = Date.now() - this.currentItemStartTime.getTime();
    return Math.max(0, this.currentItemDuration - elapsed);
  }

  /**
   * Obter progresso da reprodução
   */
  getPlaybackProgress() {
    if (!this.isPlaying || !this.currentItemStartTime || this.currentItemDuration === 0) {
      return 0;
    }

    const elapsed = Date.now() - this.currentItemStartTime.getTime();
    return Math.min(100, (elapsed / this.currentItemDuration) * 100);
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
      // Parar reprodução
      if (this.isPlaying) {
        this.stopPlayback();
      }

      // Limpar timers
      if (this.playbackTimer) {
        clearTimeout(this.playbackTimer);
        this.playbackTimer = null;
      }

      // Limpar eventos
      this.eventHandlers.clear();

      // Reset estado
      this.currentPlaylist = null;
      this.processedPlaylist = null;
      this.activeItems = [];
      this.currentItemIndex = 0;
      this.isInitialized = false;

      log.info('🧹 PlaylistManager limpo');
    } catch (error) {
      log.error('Erro ao limpar PlaylistManager:', error);
    }
  }
}

module.exports = PlaylistManager;