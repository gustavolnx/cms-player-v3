/**
 * Player Core - Sistema principal integrado
 * Orquestra todos os módulos e fluxos do player
 */

const Logger = require('../utils/logger');
const Config = require('./config');
const AuthManager = require('./auth');
const SyncManager = require('./sync');
const HeartbeatManager = require('./heartbeat');
const SchedulerManager = require('./scheduler');
const PlaylistManager = require('./playlist');

const log = Logger.create('player-core');

class PlayerCore {
  constructor() {
    this.isInitialized = false;
    this.config = null;
    
    // Managers principais
    this.auth = null;
    this.sync = null;
    this.heartbeat = null;
    this.scheduler = null;
    this.playlist = null;
    
    // Estado do player
    this.playerState = {
      status: 'initializing',
      isAuthenticated: false,
      hasPlaylist: false,
      isPlaying: false,
      currentMedia: null,
      playerId: null,
      playerName: null
    };
    
    // Event handlers
    this.eventHandlers = new Map();
    
    // Flags de controle
    this.startupComplete = false;
    this.shutdownInProgress = false;
  }

  /**
   * Inicializar player core
   */
  async initialize() {
    try {
      if (this.isInitialized) {
        return;
      }

      log.info('🎯 Inicializando Player Core...');
      
      this.updateStatus('initializing', 'Inicializando sistemas...');

      // Inicializar configuração
      log.info('⚙️ Inicializando configuração do player...');
      this.config = Config.getInstance();
      if (!this.config.isInitialized) {
        await this.config.initialize();
      }
      
      const cmsUrl = this.config.get('connection.cmsUrl');
      log.info(`✅ URL do CMS configurada: ${cmsUrl}`);

      // Inicializar todos os managers
      await this.initializeManagers();

      // Configurar event listeners
      this.setupEventListeners();

      // Iniciar processo de ativação
      await this.startActivationProcess();

      this.isInitialized = true;
      log.info('✅ Player Core inicializado');

    } catch (error) {
      log.error('❌ Erro ao inicializar Player Core:', error);
      this.updateStatus('error', `Falha na inicialização: ${error.message}`);
      throw error;
    }
  }

  /**
   * Inicializar todos os managers
   */
  async initializeManagers() {
    try {
      log.info('🔧 Inicializando managers...');

      // Auth Manager
      this.auth = new AuthManager();
      await this.auth.initialize();

      // Sync Manager (passar instância do AuthManager)
      this.sync = new SyncManager(this.auth);
      await this.sync.initialize();

      // Heartbeat Manager (passar instância do AuthManager)
      this.heartbeat = new HeartbeatManager(this.auth);
      await this.heartbeat.initialize();

      // Scheduler Manager
      this.scheduler = new SchedulerManager();
      await this.scheduler.initialize();

      // Playlist Manager
      this.playlist = new PlaylistManager();
      await this.playlist.initialize();

      log.info('✅ Todos os managers inicializados');

    } catch (error) {
      log.error('❌ Erro ao inicializar managers:', error);
      throw error;
    }
  }

  /**
   * Configurar event listeners
   */
  setupEventListeners() {
    // Auth events
    this.auth.on('authenticated', (playerData) => {
      this.handleAuthenticated(playerData);
    });

    this.auth.on('authentication-failed', (error) => {
      this.handleAuthenticationFailed(error);
    });

    // Sync events
    this.sync.on('playlist-updated', (playlist) => {
      this.handlePlaylistUpdated(playlist);
    });

    this.sync.on('sync-error', (error) => {
      this.handleSyncError(error);
    });

    // Heartbeat events
    this.heartbeat.on('online', () => {
      this.handleOnline();
    });

    this.heartbeat.on('offline', (data) => {
      this.handleOffline(data);
    });

    // Playlist events
    this.playlist.on('playlist-processed', (playlist) => {
      this.handlePlaylistProcessed(playlist);
    });

    this.playlist.on('item-started', (data) => {
      this.handleItemStarted(data);
    });

    this.playlist.on('playback-error', (error) => {
      this.handlePlaybackError(error);
    });
  }

  /**
   * Iniciar processo de ativação do player
   */
  async startActivationProcess() {
    try {
      log.info('🔐 Iniciando processo de ativação...');
      
      // Verificar se player já está configurado (como new-player)
      const playerId = this.config.get('player.id');
      const activationKey = this.config.get('player.activationKey');

      if (playerId && activationKey) {
        log.info('Player já configurado com chave salva, tentando autenticar...');
        await this.authenticateExistingPlayer();
      } else {
        log.info('Player não configurado, aguardando ativação...');
        await this.waitForActivation();
      }

    } catch (error) {
      log.error('Erro no processo de ativação:', error);
      throw error;
    }
  }

  /**
   * Autenticar player existente
   */
  async authenticateExistingPlayer() {
    try {
      this.updateStatus('authenticating', 'Autenticando player...');
      
      const result = await this.auth.authenticatePlayer();
      
      if (result.success) {
        await this.onPlayerActivated(result.player);
      } else {
        log.warn('Falha na autenticação, tentando usar chave salva...');
        await this.tryReactivateWithSavedKey();
      }

    } catch (error) {
      log.error('Erro na autenticação:', error);
      await this.tryReactivateWithSavedKey();
    }
  }

  /**
   * Tentar reativar com chave salva (como new-player)
   */
  async tryReactivateWithSavedKey() {
    try {
      const savedKey = this.config.get('player.activationKey');
      
      if (savedKey) {
        log.info('🔑 Tentando reativar com chave salva...');
        await this.activatePlayerWithKey(savedKey);
      } else {
        log.warn('Sem chave salva, aguardando nova ativação...');
        await this.waitForActivation();
      }
    } catch (error) {
      log.error('Falha ao reativar com chave salva:', error);
      await this.waitForActivation();
    }
  }

  /**
   * Aguardar ativação manual
   */
  async waitForActivation() {
    this.updateStatus('waiting-activation', 'Aguardando ativação...');
    
    // Emitir evento para UI mostrar tela de ativação
    this.emit('activation-required', {
      message: 'Player precisa ser ativado',
      hardwareId: this.auth.hardwareId
    });
  }

  /**
   * Ativar player with key
   */
  async activatePlayerWithKey(activationKey) {
    try {
      log.info('🔑 Ativando player com chave:', activationKey);
      
      this.updateStatus('activating', 'Ativando player...');

      // Implementar ativação baseado na análise do CMS
      const activationData = {
        player_key: activationKey,
        hardware_id: this.auth.hardwareId
      };

      const response = await this.auth.httpClient.post('/api/players/activate-with-key', activationData);
      
      if (response.data && response.data.player_id) {
        const playerId = response.data.player_id;
        const authToken = response.data.auth_token;
        
        // Criar objeto player com dados disponíveis
        const playerData = {
          player_id: playerId,
          _id: playerId,
          name: `Player-${this.auth.hardwareId.substring(0, 8)}`,
          hardware_id: this.auth.hardwareId
        };
        
        // Salvar dados do player (incluindo chave permanente como new-player)
        this.config.set('player.id', playerId);
        this.config.set('player.name', playerData.name);
        this.config.set('player.authToken', authToken);
        this.config.set('player.activationKey', activationKey); // ← SALVAR CHAVE ORIGINAL!
        
        // Configurar auth manager
        this.auth.playerId = playerId;
        this.auth.playerName = playerData.name;
        this.auth.authToken = authToken;
        this.auth.isAuthenticated = true;
        
        await this.onPlayerActivated(playerData);
        
        return { success: true, player: playerData };
        
      } else {
        throw new Error(response.data?.message || 'Falha na ativação');
      }

    } catch (error) {
      log.error('❌ Erro na ativação:', error);
      
      let errorMessage = 'Erro na ativação do player';
      if (error.response?.status === 404) {
        errorMessage = 'Chave de ativação não encontrada';
      } else if (error.response?.status === 409) {
        errorMessage = 'Player já está ativo';
      } else if (error.response?.status === 400) {
        errorMessage = 'Chave de ativação inválida';
      }
      
      this.emit('activation-failed', { error: errorMessage });
      throw new Error(errorMessage);
    }
  }

  /**
   * Player foi ativado com sucesso
   */
  async onPlayerActivated(playerData) {
    try {
      log.info('✅ Player ativado:', playerData.name);
      
      // Atualizar estado
      this.playerState.isAuthenticated = true;
      this.playerState.playerId = playerData.player_id || playerData._id;
      this.playerState.playerName = playerData.name;
      
      this.updateStatus('authenticated', `Player ativo: ${playerData.name}`);
      
      // Iniciar heartbeat
      this.heartbeat.updatePlayerStatus('authenticated', {
        playerId: this.playerState.playerId,
        playerName: this.playerState.playerName
      });
      
      // Iniciar sincronização
      await this.startSynchronization();
      
      // Emitir evento de ativação
      this.emit('player-activated', {
        player: playerData,
        status: this.playerState
      });

    } catch (error) {
      log.error('Erro pós-ativação:', error);
    }
  }

  /**
   * Iniciar sincronização
   */
  async startSynchronization() {
    try {
      log.info('🔄 Iniciando sincronização...');
      
      this.updateStatus('synchronizing', 'Baixando playlist...');
      
      // Forçar sincronização inicial
      await this.sync.forcSync();
      
    } catch (error) {
      log.error('Erro na sincronização inicial:', error);
      this.updateStatus('sync-error', 'Erro ao sincronizar');
    }
  }

  /**
   * Playlist foi atualizada
   */
  async handlePlaylistUpdated(playlist) {
    try {
      log.info('📝 Playlist atualizada recebida');
      
      if (!playlist || !playlist.items || playlist.items.length === 0) {
        log.warn('Playlist vazia recebida');
        this.updateStatus('no-playlist', 'Nenhuma playlist disponível');
        return;
      }

      // Processar playlist com agendamento
      await this.playlist.processPlaylist(playlist);
      
    } catch (error) {
      log.error('Erro ao processar playlist atualizada:', error);
    }
  }

  /**
   * Playlist foi processada
   */
  async handlePlaylistProcessed(processedPlaylist) {
    try {
      log.info(`📋 Playlist processada: ${processedPlaylist.activeItemCount} itens ativos`);
      
      this.playerState.hasPlaylist = true;
      
      if (processedPlaylist.activeItemCount > 0) {
        this.updateStatus('ready', 'Pronto para reprodução');
        
        // Iniciar reprodução automática se configurado
        const autoStart = this.config.get('player.autoStart', true);
        if (autoStart) {
          await this.startPlayback();
        }
      } else {
        this.updateStatus('no-active-items', 'Nenhum item ativo para reprodução');
      }
      
      // Emitir evento
      this.emit('playlist-ready', {
        playlist: processedPlaylist,
        status: this.playerState
      });

    } catch (error) {
      log.error('Erro ao processar playlist:', error);
    }
  }

  /**
   * Iniciar reprodução
   */
  async startPlayback() {
    try {
      log.info('▶️ Iniciando reprodução...');
      
      this.updateStatus('starting-playback', 'Iniciando reprodução...');
      
      await this.playlist.startPlayback();
      
      this.playerState.isPlaying = true;
      this.updateStatus('playing', 'Reproduzindo playlist');
      
    } catch (error) {
      log.error('❌ Erro ao iniciar reprodução:', error);
      this.updateStatus('playback-error', `Erro na reprodução: ${error.message}`);
    }
  }

  /**
   * Parar reprodução
   */
  async stopPlayback() {
    try {
      log.info('⏹️ Parando reprodução...');
      
      await this.playlist.stopPlayback();
      
      this.playerState.isPlaying = false;
      this.playerState.currentMedia = null;
      
      this.updateStatus('stopped', 'Reprodução parada');
      
    } catch (error) {
      log.error('Erro ao parar reprodução:', error);
    }
  }

  /**
   * Item iniciado
   */
  handleItemStarted(data) {
    this.playerState.currentMedia = {
      id: data.item.id,
      name: data.item.name,
      type: data.item.type,
      url: data.item.url || data.item.file_path,
      duration: data.item.duration,
      sizeMode: data.item.sizeMode || 'contain'
    };
    
    log.info(`🎵 Reproduzindo: ${data.item.name || data.item.id}`);
    log.info(`🔍 DEBUG: Emitindo media-changed com dados:`, this.playerState.currentMedia);
    
    // Atualizar heartbeat
    this.heartbeat.updatePlayerStatus('playing', {
      currentMedia: this.playerState.currentMedia,
      playlistId: this.playlist.getCurrentPlaylist()?.id
    });
    
    // Emitir evento
    this.emit('media-changed', {
      media: this.playerState.currentMedia,
      progress: data
    });
  }

  /**
   * Tratar eventos diversos
   */
  handleAuthenticated(playerData) {
    log.info('✅ Autenticação bem-sucedida');
    this.onPlayerActivated(playerData);
  }

  handleAuthenticationFailed(error) {
    log.error('❌ Falha na autenticação:', error);
    this.updateStatus('auth-failed', 'Falha na autenticação');
    this.waitForActivation();
  }

  handleOnline() {
    log.info('🟢 Player online');
    if (this.playerState.isAuthenticated) {
      this.sync.forcSync();
    }
  }

  handleOffline(data) {
    log.warn('🔴 Player offline:', data.reason);
    this.updateStatus('offline', 'Player offline');
  }

  handleSyncError(error) {
    log.error('❌ Erro de sincronização:', error);
    this.updateStatus('sync-error', 'Erro na sincronização');
  }

  handlePlaybackError(error) {
    log.error('❌ Erro na reprodução:', error);
    this.heartbeat.addError(error);
  }

  /**
   * Atualizar status do player
   */
  updateStatus(status, message) {
    const oldStatus = this.playerState.status;
    
    this.playerState.status = status;
    this.playerState.lastUpdate = new Date();
    
    if (oldStatus !== status) {
      log.info(`🔄 Status: ${oldStatus} → ${status}`);
      
      // Atualizar heartbeat
      this.heartbeat?.updatePlayerStatus(status, {
        message,
        timestamp: this.playerState.lastUpdate
      });
      
      // Emitir evento
      this.emit('status-changed', {
        oldStatus,
        newStatus: status,
        message,
        playerState: this.playerState
      });
    }
  }

  /**
   * Obter status completo do player
   */
  getPlayerStatus() {
    const playlistStatus = this.playlist?.getPlaybackStatus();
    const heartbeatStatus = this.heartbeat?.getFullStatus();
    const syncStatus = this.sync?.getSyncStatus();

    return {
      core: this.playerState,
      playlist: playlistStatus,
      heartbeat: heartbeatStatus,
      sync: syncStatus,
      timestamp: new Date()
    };
  }

  /**
   * Métodos de controle público
   */
  async play() {
    if (!this.playerState.isPlaying && this.playerState.hasPlaylist) {
      await this.startPlayback();
    }
  }

  async pause() {
    if (this.playerState.isPlaying) {
      await this.playlist.pausePlayback();
    }
  }

  async stop() {
    if (this.playerState.isPlaying) {
      await this.stopPlayback();
    }
  }

  async next() {
    if (this.playlist) {
      await this.playlist.nextItem();
    }
  }

  async previous() {
    if (this.playlist) {
      await this.playlist.previousItem();
    }
  }

  async forceSync() {
    if (this.sync && this.playerState.isAuthenticated) {
      await this.sync.forcSync();
    }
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
      log.info('🧹 Limpando Player Core...');
      
      this.shutdownInProgress = true;

      // Parar reprodução
      if (this.playerState.isPlaying) {
        this.stopPlayback();
      }

      // Limpar managers
      if (this.playlist) this.playlist.cleanup();
      if (this.scheduler) this.scheduler.cleanup();
      if (this.heartbeat) this.heartbeat.cleanup();
      if (this.sync) this.sync.cleanup();
      if (this.auth) this.auth.cleanup();

      // Limpar eventos
      this.eventHandlers.clear();

      // Reset estado
      this.playerState = {
        status: 'stopped',
        isAuthenticated: false,
        hasPlaylist: false,
        isPlaying: false,
        currentMedia: null
      };

      this.isInitialized = false;
      
      log.info('✅ Player Core limpo');

    } catch (error) {
      log.error('Erro ao limpar Player Core:', error);
    }
  }
}

module.exports = PlayerCore;