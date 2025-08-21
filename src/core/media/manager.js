/**
 * Media Manager - Gerenciador principal de mídias
 * Sistema otimizado para reprodução de imagens, vídeos, HTML e RSS
 */

const Logger = require('../../utils/logger');
const Config = require('../config');

// Handlers específicos por tipo de mídia
const ImageHandler = require('./image');
const VideoHandler = require('./video');
const HtmlHandler = require('./html');
const NewsHandler = require('./news');

const log = Logger.create('media');

class MediaManager {
  constructor() {
    this.isInitialized = false;
    this.config = null;
    
    // Handlers de mídia
    this.handlers = new Map();
    
    // Estado atual
    this.currentMedia = null;
    this.isLoading = false;
    this.isPlaying = false;
    this.loadStartTime = null;
    
    // Container DOM
    this.mediaContainer = null;
    this.activeElement = null;
    this.previousElement = null;
    
    // Cache de elementos
    this.elementCache = new Map();
    this.maxCacheSize = 5;
    
    // Configurações de transição
    this.transitionDuration = 500;
    this.fadeTransitions = true;
    
    // Estatísticas
    this.mediaStats = {
      totalMediaLoaded: 0,
      totalLoadTime: 0,
      averageLoadTime: 0,
      errors: 0,
      cacheHits: 0,
      cacheMisses: 0
    };
    
    // Event handlers
    this.eventHandlers = new Map();
    
    // Cleanup tasks
    this.cleanupTasks = [];
  }

  /**
   * Inicializar media manager
   */
  async initialize(mediaContainer) {
    try {
      if (this.isInitialized) {
        return;
      }

      log.info('🎬 Inicializando gerenciador de mídia...');

      // Configurar container DOM
      this.mediaContainer = mediaContainer;
      if (!this.mediaContainer) {
        throw new Error('Container de mídia não fornecido');
      }

      // Obter configurações
      this.config = Config.getInstance();
      this.loadMediaConfig();

      // Inicializar handlers de mídia
      await this.initializeMediaHandlers();

      // Configurar limpeza automática
      this.setupAutoCleanup();

      this.isInitialized = true;
      log.info('✅ Gerenciador de mídia inicializado');

    } catch (error) {
      log.error('❌ Erro ao inicializar media manager:', error);
      throw error;
    }
  }

  /**
   * Carregar configurações de mídia
   */
  loadMediaConfig() {
    const uiConfig = this.config.get('ui');
    const cacheConfig = this.config.get('cache');
    
    this.transitionDuration = uiConfig.transitionDuration || 500;
    this.fadeTransitions = uiConfig.fadeTransitions !== false;
    this.maxCacheSize = Math.min(cacheConfig.maxSize / 100, 10) || 5; // Ajustar baseado no cache total

    log.debug('Configurações de mídia carregadas:', {
      transitionDuration: this.transitionDuration,
      fadeTransitions: this.fadeTransitions,
      maxCacheSize: this.maxCacheSize
    });
  }

  /**
   * Inicializar handlers de mídia
   */
  async initializeMediaHandlers() {
    try {
      // Inicializar handler de imagens
      const imageHandler = new ImageHandler();
      await imageHandler.initialize();
      this.handlers.set('image', imageHandler);
      
      // Inicializar handler de vídeos
      const videoHandler = new VideoHandler();
      await videoHandler.initialize();
      this.handlers.set('video', videoHandler);
      
      // Inicializar handler de HTML
      const htmlHandler = new HtmlHandler();
      await htmlHandler.initialize();
      this.handlers.set('html', htmlHandler);
      
      // Inicializar handler de notícias/RSS
      const newsHandler = new NewsHandler();
      await newsHandler.initialize();
      this.handlers.set('rss', newsHandler);
      this.handlers.set('news', newsHandler);

      log.info(`📁 ${this.handlers.size} handlers de mídia inicializados`);

    } catch (error) {
      log.error('Erro ao inicializar handlers de mídia:', error);
      throw error;
    }
  }

  /**
   * Carregar e reproduzir mídia
   */
  async loadMedia(mediaData) {
    try {
      if (!mediaData || !mediaData.type) {
        throw new Error('Dados de mídia inválidos');
      }

      if (this.isLoading) {
        log.debug('Carregamento já em andamento, aguardando...');
        await this.waitForLoadingComplete();
      }

      log.info(`🎬 Carregando mídia: ${mediaData.name || mediaData.id} (${mediaData.type})`);

      this.isLoading = true;
      this.loadStartTime = Date.now();

      // Emitir evento de início de carregamento
      this.emit('media-loading', mediaData);

      // Obter handler apropriado
      const handler = this.getMediaHandler(mediaData.type);
      if (!handler) {
        throw new Error(`Handler não encontrado para tipo: ${mediaData.type}`);
      }

      // Verificar cache primeiro
      const cacheKey = this.generateCacheKey(mediaData);
      let mediaElement = this.elementCache.get(cacheKey);
      
      if (mediaElement) {
        log.debug('🎯 Mídia encontrada no cache');
        this.mediaStats.cacheHits++;
      } else {
        log.debug('📥 Carregando mídia do handler');
        this.mediaStats.cacheMisses++;
        
        // Criar novo elemento
        mediaElement = await handler.createElement(mediaData);
        
        // Adicionar ao cache se possível
        this.addToCache(cacheKey, mediaElement, mediaData);
      }

      // Preparar elemento para exibição
      await this.prepareMediaElement(mediaElement, mediaData);

      // Fazer transição para nova mídia
      await this.transitionToMedia(mediaElement, mediaData);

      // Atualizar estado
      this.currentMedia = mediaData;
      this.isPlaying = true;

      // Atualizar estatísticas
      this.updateLoadingStats();

      // Emitir evento de mídia carregada
      this.emit('media-loaded', {
        media: mediaData,
        element: mediaElement,
        loadTime: Date.now() - this.loadStartTime
      });

      log.info(`✅ Mídia carregada: ${mediaData.name || mediaData.id}`);

    } catch (error) {
      log.error('❌ Erro ao carregar mídia:', error);
      this.mediaStats.errors++;
      
      // Mostrar mídia de erro
      await this.showErrorMedia(error, mediaData);
      
      this.emit('media-error', { error, media: mediaData });
      throw error;
      
    } finally {
      this.isLoading = false;
    }
  }

  /**
   * Obter handler apropriado para tipo de mídia
   */
  getMediaHandler(mediaType) {
    // Inferir tipo de handler baseado no tipo de mídia
    if (mediaType.startsWith('image/')) {
      return this.handlers.get('image');
    } else if (mediaType.startsWith('video/')) {
      return this.handlers.get('video');
    } else if (mediaType === 'text/html' || mediaType === 'html') {
      return this.handlers.get('html');
    } else if (mediaType === 'rss' || mediaType === 'news') {
      return this.handlers.get('rss');
    }
    
    // Fallback baseado no tipo do item
    return this.handlers.get(mediaType) || this.handlers.get('html');
  }

  /**
   * Gerar chave de cache para mídia
   */
  generateCacheKey(mediaData) {
    return `${mediaData.type}-${mediaData.id || mediaData.url}`;
  }

  /**
   * Adicionar elemento ao cache
   */
  addToCache(cacheKey, element, mediaData) {
    // Verificar limite do cache
    if (this.elementCache.size >= this.maxCacheSize) {
      // Remover o item mais antigo (FIFO)
      const firstKey = this.elementCache.keys().next().value;
      const oldElement = this.elementCache.get(firstKey);
      
      if (oldElement && oldElement.destroy) {
        oldElement.destroy();
      }
      
      this.elementCache.delete(firstKey);
      log.debug('🗑️ Item removido do cache:', firstKey);
    }

    // Adicionar ao cache
    this.elementCache.set(cacheKey, element);
    
    // Adicionar dados extras para controle
    element._cacheData = {
      key: cacheKey,
      type: mediaData.type,
      createdAt: Date.now()
    };

    log.debug('💾 Item adicionado ao cache:', cacheKey);
  }

  /**
   * Preparar elemento de mídia para exibição
   */
  async prepareMediaElement(element, mediaData) {
    try {
      // Configurar classes CSS
      element.className = `media-element media-${mediaData.type}`;
      
      // Aplicar modo de tamanho se aplicável
      if (mediaData.sizeMode && (mediaData.type.startsWith('image/') || mediaData.type.startsWith('video/'))) {
        element.classList.add(mediaData.sizeMode);
      }

      // Configurar opacidade inicial para transição
      if (this.fadeTransitions) {
        element.style.opacity = '0';
        element.style.transition = `opacity ${this.transitionDuration}ms ease-in-out`;
      }

      // Preparar elemento específico se handler suportar
      const handler = this.getMediaHandler(mediaData.type);
      if (handler && handler.prepareElement) {
        await handler.prepareElement(element, mediaData);
      }

      // Adicionar ao container se ainda não estiver
      if (!element.parentNode) {
        this.mediaContainer.appendChild(element);
      }

    } catch (error) {
      log.error('Erro ao preparar elemento de mídia:', error);
      throw error;
    }
  }

  /**
   * Fazer transição para nova mídia
   */
  async transitionToMedia(newElement, mediaData) {
    try {
      // Remover classe ativa do elemento anterior
      if (this.activeElement) {
        this.activeElement.classList.remove('active');
        
        if (this.fadeTransitions) {
          this.activeElement.classList.add('fade-out');
        }
      }

      // Aguardar um frame para garantir que CSS foi aplicado
      await new Promise(resolve => requestAnimationFrame(resolve));

      // Mostrar novo elemento
      newElement.classList.add('active');
      
      if (this.fadeTransitions) {
        newElement.style.opacity = '1';
      }

      // Aguardar transição se estiver habilitada
      if (this.fadeTransitions && this.transitionDuration > 0) {
        await new Promise(resolve => setTimeout(resolve, this.transitionDuration));
      }

      // Limpar elemento anterior
      if (this.activeElement && this.activeElement !== newElement) {
        await this.cleanupElement(this.activeElement, false); // Não destruir se estiver em cache
      }

      // Atualizar referências
      this.previousElement = this.activeElement;
      this.activeElement = newElement;

      log.debug('🎬 Transição de mídia concluída');

    } catch (error) {
      log.error('Erro na transição de mídia:', error);
      throw error;
    }
  }

  /**
   * Mostrar mídia de erro
   */
  async showErrorMedia(error, mediaData) {
    try {
      log.info('❌ Mostrando mídia de erro');

      const errorElement = document.createElement('div');
      errorElement.className = 'media-element media-error';
      errorElement.innerHTML = `
        <div class="error-content">
          <div class="error-icon">⚠️</div>
          <div class="error-message">Erro ao carregar mídia</div>
          <div class="error-details">${error.message}</div>
          <div class="error-media">${mediaData?.name || 'Mídia desconhecida'}</div>
        </div>
      `;

      // Fazer transição para erro
      await this.transitionToMedia(errorElement, { type: 'error', name: 'Erro' });

      // Agendar limpeza do elemento de erro
      setTimeout(() => {
        this.cleanupElement(errorElement, true);
      }, 5000);

    } catch (errorDisplayError) {
      log.error('Erro ao mostrar mídia de erro:', errorDisplayError);
    }
  }

  /**
   * Limpar mídia atual
   */
  async clearCurrentMedia() {
    try {
      if (this.activeElement) {
        log.debug('🧹 Limpando mídia atual');
        
        this.activeElement.classList.remove('active');
        
        if (this.fadeTransitions) {
          this.activeElement.style.opacity = '0';
          await new Promise(resolve => setTimeout(resolve, this.transitionDuration));
        }

        await this.cleanupElement(this.activeElement, false);
        this.activeElement = null;
      }

      this.currentMedia = null;
      this.isPlaying = false;

      this.emit('media-cleared');

    } catch (error) {
      log.error('Erro ao limpar mídia atual:', error);
    }
  }

  /**
   * Limpar elemento de mídia
   */
  async cleanupElement(element, forceDestroy = false) {
    try {
      if (!element) return;

      // Verificar se elemento está em cache
      const cacheData = element._cacheData;
      const isInCache = cacheData && this.elementCache.has(cacheData.key);

      if (isInCache && !forceDestroy) {
        // Apenas ocultar elemento se estiver em cache
        element.style.display = 'none';
        element.classList.remove('active', 'fade-out');
        log.debug('💾 Elemento mantido em cache:', cacheData.key);
        return;
      }

      // Remover do DOM
      if (element.parentNode) {
        element.parentNode.removeChild(element);
      }

      // Chamar método de limpeza específico se existir
      if (element.destroy && typeof element.destroy === 'function') {
        await element.destroy();
      }

      // Remover do cache se estiver lá
      if (cacheData) {
        this.elementCache.delete(cacheData.key);
      }

      // Limpar referências
      element._cacheData = null;

      log.debug('🗑️ Elemento de mídia limpo');

    } catch (error) {
      log.error('Erro ao limpar elemento:', error);
    }
  }

  /**
   * Aguardar carregamento completar
   */
  async waitForLoadingComplete() {
    return new Promise((resolve) => {
      if (!this.isLoading) {
        resolve();
        return;
      }

      const checkLoading = () => {
        if (!this.isLoading) {
          resolve();
        } else {
          setTimeout(checkLoading, 50);
        }
      };
      
      checkLoading();
    });
  }

  /**
   * Atualizar estatísticas de carregamento
   */
  updateLoadingStats() {
    if (this.loadStartTime) {
      const loadTime = Date.now() - this.loadStartTime;
      
      this.mediaStats.totalMediaLoaded++;
      this.mediaStats.totalLoadTime += loadTime;
      this.mediaStats.averageLoadTime = this.mediaStats.totalLoadTime / this.mediaStats.totalMediaLoaded;
      
      log.debug(`📊 Mídia carregada em ${loadTime}ms (média: ${Math.round(this.mediaStats.averageLoadTime)}ms)`);
    }
  }

  /**
   * Configurar limpeza automática
   */
  setupAutoCleanup() {
    // Limpeza de cache a cada 5 minutos
    const cacheCleanupInterval = setInterval(() => {
      this.performCacheCleanup();
    }, 5 * 60 * 1000);

    this.cleanupTasks.push(() => clearInterval(cacheCleanupInterval));

    // Forçar garbage collection se disponível
    const gcInterval = setInterval(() => {
      if (global.gc) {
        global.gc();
        log.debug('🧹 Garbage collection forçado');
      }
    }, this.config.get('memory.gcInterval', 300000));

    this.cleanupTasks.push(() => clearInterval(gcInterval));
  }

  /**
   * Realizar limpeza do cache
   */
  performCacheCleanup() {
    try {
      const maxAge = this.config.get('cache.maxAge', 30 * 60 * 1000); // 30 minutos padrão
      const now = Date.now();
      const keysToRemove = [];

      // Encontrar itens expirados
      for (const [key, element] of this.elementCache) {
        const cacheData = element._cacheData;
        if (cacheData && now - cacheData.createdAt > maxAge) {
          keysToRemove.push(key);
        }
      }

      // Remover itens expirados
      for (const key of keysToRemove) {
        const element = this.elementCache.get(key);
        this.cleanupElement(element, true);
        log.debug('⏰ Item expirado removido do cache:', key);
      }

      if (keysToRemove.length > 0) {
        log.info(`🧹 ${keysToRemove.length} itens expirados removidos do cache`);
      }

    } catch (error) {
      log.error('Erro na limpeza do cache:', error);
    }
  }

  /**
   * Obter estatísticas do media manager
   */
  getMediaStats() {
    return {
      ...this.mediaStats,
      cacheSize: this.elementCache.size,
      maxCacheSize: this.maxCacheSize,
      isLoading: this.isLoading,
      isPlaying: this.isPlaying,
      currentMedia: this.currentMedia ? {
        id: this.currentMedia.id,
        type: this.currentMedia.type,
        name: this.currentMedia.name
      } : null
    };
  }

  /**
   * Limpar cache manualmente
   */
  async clearCache() {
    try {
      log.info('🧹 Limpando cache de mídia...');

      for (const [key, element] of this.elementCache) {
        await this.cleanupElement(element, true);
      }

      this.elementCache.clear();
      
      log.info('✅ Cache de mídia limpo');
      this.emit('cache-cleared');

    } catch (error) {
      log.error('Erro ao limpar cache:', error);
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
      log.info('🧹 Limpando MediaManager...');

      // Parar reprodução atual
      if (this.isPlaying) {
        this.clearCurrentMedia();
      }

      // Limpar cache
      this.clearCache();

      // Executar tarefas de limpeza
      this.cleanupTasks.forEach(task => task());
      this.cleanupTasks = [];

      // Limpar handlers
      for (const handler of this.handlers.values()) {
        if (handler.cleanup) {
          handler.cleanup();
        }
      }
      this.handlers.clear();

      // Limpar eventos
      this.eventHandlers.clear();

      // Reset estado
      this.currentMedia = null;
      this.activeElement = null;
      this.previousElement = null;
      this.isPlaying = false;
      this.isLoading = false;
      this.isInitialized = false;

      log.info('✅ MediaManager limpo');

    } catch (error) {
      log.error('Erro ao limpar MediaManager:', error);
    }
  }
}

module.exports = MediaManager;